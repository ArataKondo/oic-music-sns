-- Return only the caller's consumption, active outgoing likes and established friends.
CREATE FUNCTION app.social_state() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE person app.users; today date := app.japan_today();
BEGIN
  person := app.current_profile();
  RETURN jsonb_build_object(
    'remaining_likes', 3 - COALESCE((SELECT used_count FROM app.daily_like_usage WHERE sender_id = person.id AND used_on = today), 0),
    'likes', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', l.id, 'post_id', l.post_id) ORDER BY l.id), '[]'::jsonb)
      FROM app.likes l JOIN app.posts p ON p.id = l.post_id
      WHERE l.sender_id = person.id AND l.cancelled_at IS NULL AND p.posted_on = today),
    'friends', (SELECT COALESCE(jsonb_agg(jsonb_build_object('match_id', m.id, 'user_id', u.id,
      'display_name', u.display_name, 'study_year', u.study_year) ORDER BY m.created_at DESC, m.id), '[]'::jsonb)
      FROM app.matches m JOIN app.users u ON u.id = CASE WHEN m.user_a_id = person.id THEN m.user_b_id ELSE m.user_a_id END
      WHERE person.id IN (m.user_a_id, m.user_b_id) AND m.school_id = person.school_id));
END;
$$;
REVOKE ALL ON FUNCTION app.social_state() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_today_feed() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE person app.users; today date := app.japan_today(); result jsonb;
BEGIN
  person := app.current_profile();
  SELECT jsonb_build_object('day', today, 'remaining_posts', CASE WHEN EXISTS (
      SELECT 1 FROM app.posts WHERE author_id = person.id AND posted_on = today) THEN 0 ELSE 1 END,
    'posts', COALESCE(jsonb_agg(jsonb_build_object(
      'id', p.id, 'author_id', u.id, 'display_name', u.display_name, 'study_year', u.study_year,
      'created_at', p.created_at, 'track', jsonb_build_object('id', t.id, 'title', t.title,
        'artist', t.artist, 'artwork_url', t.artwork_url)) ORDER BY p.created_at DESC, p.id DESC)
      FILTER (WHERE p.id IS NOT NULL), '[]'::jsonb)) INTO result
  FROM app.posts p JOIN app.users u ON u.id = p.author_id JOIN app.tracks t ON t.id = p.track_id
  WHERE p.school_id = person.school_id AND p.posted_on = today;
  RETURN result || app.social_state();
END;
$$;

CREATE FUNCTION public.send_post_like(p_post_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE person app.users; target app.posts;
BEGIN
  person := app.current_profile();
  SELECT * INTO target FROM app.posts WHERE id = p_post_id;
  IF target.id IS NULL OR target.school_id <> person.school_id OR target.author_id = person.id
    OR target.posted_on <> app.japan_today() THEN
    RAISE EXCEPTION 'Post unavailable' USING ERRCODE = '22023';
  END IF;
  -- Match the trigger's pair order before testing duplicates or taking a like-row lock.
  PERFORM id FROM app.users WHERE id IN (person.id, target.author_id) ORDER BY id FOR UPDATE;
  IF NOT EXISTS (SELECT 1 FROM app.likes WHERE sender_id = person.id AND post_id = target.id AND cancelled_at IS NULL) THEN
    INSERT INTO app.likes(sender_id, post_id) VALUES (person.id, target.id);
  END IF;
  RETURN public.get_today_feed();
END;
$$;

CREATE FUNCTION public.cancel_post_like(p_like_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE person app.users; existing app.likes;
BEGIN
  person := app.current_profile();
  SELECT * INTO existing FROM app.likes WHERE id = p_like_id AND sender_id = person.id;
  IF existing.id IS NULL THEN RAISE EXCEPTION 'Like unavailable' USING ERRCODE = '22023'; END IF;
  PERFORM id FROM app.users WHERE id IN (person.id, existing.recipient_id) ORDER BY id FOR UPDATE;
  -- The ID addresses this send only: retrying a cancellation cannot cancel a later resend.
  UPDATE app.likes SET cancelled_at = statement_timestamp()
    WHERE id = existing.id AND sender_id = person.id AND cancelled_at IS NULL;
  RETURN public.get_today_feed();
END;
$$;
REVOKE ALL ON FUNCTION public.send_post_like(uuid), public.cancel_post_like(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_post_like(uuid), public.cancel_post_like(uuid) TO authenticated;
