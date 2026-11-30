-- Narrow RPCs only. Private tables and internal helpers remain inaccessible.
CREATE FUNCTION app.current_profile() RETURNS app.users
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE person app.users;
BEGIN
  SELECT u.* INTO person FROM app.users u JOIN auth.users a ON a.id = u.auth_user_id
    WHERE a.id = auth.uid() AND a.is_anonymous IS NOT TRUE
      AND lower(split_part(a.email, '@', 2)) = 'ed.ritsumei.ac.jp';
  IF person.id IS NULL THEN RAISE EXCEPTION 'Profile required' USING ERRCODE = '42501'; END IF;
  RETURN person;
END;
$$;
REVOKE ALL ON FUNCTION app.current_profile() FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.get_today_feed() RETURNS jsonb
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
  RETURN result;
END;
$$;

CREATE FUNCTION public.get_post_tracks() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM app.current_profile();
  RETURN (SELECT COALESCE(jsonb_agg(row_to_json(t) ORDER BY t.title, t.id), '[]'::jsonb)
    FROM (SELECT id, title, artist, artwork_url FROM app.tracks ORDER BY title, id LIMIT 100) t);
END;
$$;

CREATE FUNCTION public.post_today_track(p_track_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE person app.users; existing app.posts; today date := app.japan_today();
BEGIN
  person := app.current_profile();
  -- Serialize submissions from this account, including different devices.
  PERFORM 1 FROM app.users WHERE id = person.id FOR UPDATE;
  SELECT * INTO existing FROM app.posts WHERE author_id = person.id AND posted_on = today;
  IF existing.id IS NOT NULL THEN
    -- A lost response may be retried safely; changing today's selection is forbidden.
    IF existing.track_id IS DISTINCT FROM p_track_id THEN
      RAISE EXCEPTION 'Already posted today' USING ERRCODE = '23505';
    END IF;
  ELSE
    IF p_track_id IS NULL OR NOT EXISTS (SELECT 1 FROM app.tracks WHERE id = p_track_id) THEN
      RAISE EXCEPTION 'Track unavailable' USING ERRCODE = '22023';
    END IF;
    INSERT INTO app.posts(author_id, school_id, track_id) VALUES (person.id, person.school_id, p_track_id);
  END IF;
  RETURN public.get_today_feed();
END;
$$;
REVOKE ALL ON FUNCTION public.get_today_feed() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.get_post_tracks() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.post_today_track(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_today_feed(), public.get_post_tracks(), public.post_today_track(uuid) TO authenticated;
