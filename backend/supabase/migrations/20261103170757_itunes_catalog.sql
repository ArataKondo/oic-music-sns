CREATE SCHEMA integrations;
REVOKE ALL ON SCHEMA integrations FROM PUBLIC, anon, authenticated;
CREATE TABLE integrations.itunes_rate_limit (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  last_request timestamptz NOT NULL
);
ALTER TABLE integrations.itunes_rate_limit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON integrations.itunes_rate_limit FROM PUBLIC, anon, authenticated;

-- Shared across Edge instances. At most one upstream request per 3.2 seconds.
CREATE FUNCTION public.reserve_itunes_request() RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE reserved boolean;
BEGIN
  INSERT INTO integrations.itunes_rate_limit(singleton,last_request) VALUES (true,clock_timestamp())
  ON CONFLICT (singleton) DO UPDATE SET last_request=clock_timestamp()
    WHERE integrations.itunes_rate_limit.last_request <= clock_timestamp()-interval '3.2 seconds'
  RETURNING true INTO reserved;
  RETURN COALESCE(reserved,false);
END;
$$;
CREATE FUNCTION public.get_cached_itunes_track(p_itunes_id text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT jsonb_build_object('id',id,'title',title,'artist',artist,'artwork_url',artwork_url,'external_url',external_url)
  FROM app.tracks WHERE provider='itunes' AND provider_track_id=p_itunes_id
    AND fetched_at > statement_timestamp()-interval '24 hours'
$$;
CREATE FUNCTION public.register_itunes_track(p_itunes_id text,p_title text,p_artist text,p_artwork_url text,p_external_url text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE result jsonb;
BEGIN
  IF p_itunes_id IS NULL OR p_itunes_id !~ '^[1-9][0-9]{0,17}$' OR
    p_external_url IS NULL OR p_external_url !~ '^https://(music|itunes)\.apple\.com/' OR
    (p_artwork_url IS NOT NULL AND p_artwork_url !~ '^https://[a-zA-Z0-9.-]+\.mzstatic\.com/') THEN
    RAISE EXCEPTION 'Invalid iTunes metadata' USING ERRCODE='22023';
  END IF;
  INSERT INTO app.tracks(provider,provider_track_id,title,artist,artwork_url,external_url)
    VALUES ('itunes',p_itunes_id,p_title,p_artist,p_artwork_url,p_external_url)
    ON CONFLICT (provider,provider_track_id) DO UPDATE SET title=EXCLUDED.title,artist=EXCLUDED.artist,
      artwork_url=EXCLUDED.artwork_url,external_url=EXCLUDED.external_url,fetched_at=statement_timestamp();
  SELECT public.get_cached_itunes_track(p_itunes_id) INTO result;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.reserve_itunes_request(), public.get_cached_itunes_track(text), public.register_itunes_track(text,text,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_itunes_request(), public.get_cached_itunes_track(text), public.register_itunes_track(text,text,text,text,text) TO service_role;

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
        'artist', t.artist, 'artwork_url', t.artwork_url, 'external_url', t.external_url)) ORDER BY p.created_at DESC, p.id DESC)
      FILTER (WHERE p.id IS NOT NULL), '[]'::jsonb)) INTO result
  FROM app.posts p JOIN app.users u ON u.id = p.author_id JOIN app.tracks t ON t.id = p.track_id
  WHERE p.school_id = person.school_id AND p.posted_on = today;
  RETURN result || app.social_state();
END;
$$;


CREATE OR REPLACE FUNCTION app.read_conversation(p_match_id uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE person app.users; relationship app.matches; peer app.users;
BEGIN
  person := app.current_profile();
  SELECT * INTO relationship FROM app.matches WHERE id = p_match_id
    AND person.id IN (user_a_id, user_b_id) AND school_id = person.school_id;
  IF relationship.id IS NULL THEN RAISE EXCEPTION 'Conversation unavailable' USING ERRCODE = '42501'; END IF;
  SELECT * INTO STRICT peer FROM app.users WHERE id = CASE WHEN relationship.user_a_id = person.id
    THEN relationship.user_b_id ELSE relationship.user_a_id END;
  RETURN jsonb_build_object('match_id', relationship.id, 'my_id', person.id,
    'peer', jsonb_build_object('user_id', peer.id, 'display_name', peer.display_name, 'study_year', peer.study_year),
    'questions', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', id, 'body', body) ORDER BY id), '[]'::jsonb)
      FROM app.question_templates WHERE enabled),
    'exchanges', (SELECT COALESCE(jsonb_agg(jsonb_build_object('id', e.id, 'sender_id', e.sender_id,
      'recipient_id', e.recipient_id, 'question_id', e.question_id, 'question', q.body,
      'sent_at', e.sent_at, 'answered_at', e.answered_at, 'answer', CASE WHEN t.id IS NULL THEN NULL ELSE
        jsonb_build_object('id', t.id, 'title', t.title, 'artist', t.artist, 'artwork_url', t.artwork_url, 'external_url', t.external_url) END)
      ORDER BY e.sent_at, e.id), '[]'::jsonb)
      FROM app.exchanges e JOIN app.question_templates q ON q.id = e.question_id
      LEFT JOIN app.tracks t ON t.id = e.answer_track_id WHERE e.match_id = relationship.id));
END;
$$;
REVOKE ALL ON FUNCTION app.read_conversation(uuid) FROM PUBLIC, anon, authenticated;


CREATE OR REPLACE FUNCTION public.get_post_tracks() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  PERFORM app.current_profile();
  RETURN (SELECT COALESCE(jsonb_agg(row_to_json(t) ORDER BY t.title, t.id), '[]'::jsonb)
    FROM (SELECT id, title, artist, artwork_url, external_url FROM app.tracks ORDER BY title, id LIMIT 100) t);
END;
$$;

