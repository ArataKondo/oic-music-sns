CREATE FUNCTION app.read_conversation(p_match_id uuid) RETURNS jsonb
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
        jsonb_build_object('id', t.id, 'title', t.title, 'artist', t.artist, 'artwork_url', t.artwork_url) END)
      ORDER BY e.sent_at, e.id), '[]'::jsonb)
      FROM app.exchanges e JOIN app.question_templates q ON q.id = e.question_id
      LEFT JOIN app.tracks t ON t.id = e.answer_track_id WHERE e.match_id = relationship.id));
END;
$$;
REVOKE ALL ON FUNCTION app.read_conversation(uuid) FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.get_conversation(p_match_id uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT app.read_conversation(p_match_id)
$$;

CREATE FUNCTION public.send_question(p_match_id uuid, p_question_id text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE person app.users; relationship app.matches; recipient uuid;
BEGIN
  person := app.current_profile();
  SELECT * INTO relationship FROM app.matches WHERE id = p_match_id
    AND person.id IN (user_a_id, user_b_id) AND school_id = person.school_id FOR UPDATE;
  IF relationship.id IS NULL THEN RAISE EXCEPTION 'Conversation unavailable' USING ERRCODE = '42501'; END IF;
  recipient := CASE WHEN relationship.user_a_id = person.id THEN relationship.user_b_id ELSE relationship.user_a_id END;
  IF NOT EXISTS (SELECT 1 FROM app.exchanges WHERE match_id = relationship.id AND sender_id = person.id AND question_id = p_question_id) THEN
    IF NOT EXISTS (SELECT 1 FROM app.question_templates WHERE id = p_question_id AND enabled) THEN
      RAISE EXCEPTION 'Question unavailable' USING ERRCODE = '22023';
    END IF;
    INSERT INTO app.exchanges(match_id, sender_id, recipient_id, question_id)
      VALUES (relationship.id, person.id, recipient, p_question_id);
  END IF;
  RETURN app.read_conversation(relationship.id);
END;
$$;

CREATE FUNCTION public.answer_question(p_exchange_id uuid, p_track_id uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE person app.users; existing app.exchanges; relationship app.matches;
BEGIN
  person := app.current_profile();
  SELECT * INTO existing FROM app.exchanges WHERE id = p_exchange_id AND recipient_id = person.id;
  IF existing.id IS NULL THEN RAISE EXCEPTION 'Question unavailable' USING ERRCODE = '42501'; END IF;
  SELECT * INTO relationship FROM app.matches WHERE id = existing.match_id
    AND person.id IN (user_a_id, user_b_id) AND school_id = person.school_id FOR UPDATE;
  IF relationship.id IS NULL THEN RAISE EXCEPTION 'Conversation unavailable' USING ERRCODE = '42501'; END IF;
  -- Match lock serializes answers across this pair, then re-read the committed answer.
  SELECT * INTO STRICT existing FROM app.exchanges WHERE id = p_exchange_id AND recipient_id = person.id FOR UPDATE;
  IF existing.answer_track_id IS NOT NULL THEN
    IF existing.answer_track_id IS DISTINCT FROM p_track_id THEN
      RAISE EXCEPTION 'Already answered' USING ERRCODE = '23505';
    END IF;
  ELSE
    IF p_track_id IS NULL OR NOT EXISTS (SELECT 1 FROM app.tracks WHERE id = p_track_id) THEN
      RAISE EXCEPTION 'Track unavailable' USING ERRCODE = '22023';
    END IF;
    UPDATE app.exchanges SET answer_track_id = p_track_id WHERE id = existing.id;
  END IF;
  RETURN app.read_conversation(relationship.id);
END;
$$;
REVOKE ALL ON FUNCTION public.get_conversation(uuid), public.send_question(uuid,text), public.answer_question(uuid,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_conversation(uuid), public.send_question(uuid,text), public.answer_question(uuid,uuid) TO authenticated;
