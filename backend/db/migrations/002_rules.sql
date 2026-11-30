CREATE FUNCTION app.japan_today() RETURNS date LANGUAGE sql STABLE AS $$
  SELECT (statement_timestamp() AT TIME ZONE 'Asia/Tokyo')::date
$$;

CREATE FUNCTION app.is_recent_post(post_day date, today date) RETURNS boolean
LANGUAGE sql IMMUTABLE STRICT AS $$ SELECT post_day BETWEEN today - 6 AND today $$;

CREATE FUNCTION app.prepare_post() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    RAISE EXCEPTION 'posts are immutable' USING ERRCODE = '23514';
  END IF;
  NEW.created_at := statement_timestamp();
  NEW.posted_on := app.japan_today();
  RETURN NEW;
END
$$;
CREATE TRIGGER prepare_post BEFORE INSERT OR UPDATE ON app.posts
FOR EACH ROW EXECUTE FUNCTION app.prepare_post();

CREATE FUNCTION app.prepare_like() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  target app.posts;
  used_slots integer;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (to_jsonb(NEW) - 'cancelled_at') IS DISTINCT FROM (to_jsonb(OLD) - 'cancelled_at')
       OR OLD.cancelled_at IS NOT NULL OR NEW.cancelled_at IS NULL THEN
      RAISE EXCEPTION 'only cancellation of an active like is allowed' USING ERRCODE = '23514';
    END IF;
    -- Serialize cancellation and matching for this pair as well.
    PERFORM id FROM app.users WHERE id IN (OLD.sender_id, OLD.recipient_id) ORDER BY id FOR UPDATE;
    NEW.cancelled_at := greatest(statement_timestamp(), OLD.sent_at);
    RETURN NEW;
  END IF;

  SELECT * INTO target FROM app.posts WHERE id = NEW.post_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'post does not exist' USING ERRCODE = '23503';
  END IF;
  IF NEW.sender_id = target.author_id THEN
    RAISE EXCEPTION 'cannot like your own post' USING ERRCODE = '23514';
  END IF;
  -- Deterministic row locks serialize quotas and reciprocal sends across connections.
  PERFORM id FROM app.users WHERE id IN (NEW.sender_id, target.author_id) ORDER BY id FOR UPDATE;
  IF NOT app.is_recent_post(target.posted_on, app.japan_today()) THEN
    RAISE EXCEPTION 'post is outside the seven-day window' USING ERRCODE = '23514';
  END IF;
  INSERT INTO app.daily_like_usage(sender_id, used_on, used_count)
  VALUES (NEW.sender_id, app.japan_today(), 1)
  ON CONFLICT (sender_id, used_on) DO UPDATE
    SET used_count = app.daily_like_usage.used_count + 1
    WHERE app.daily_like_usage.used_count < 3
  RETURNING used_count INTO used_slots;
  IF used_slots IS NULL THEN
    RAISE EXCEPTION 'daily like limit reached' USING ERRCODE = '23514';
  END IF;
  NEW.recipient_id := target.author_id;
  NEW.school_id := target.school_id;
  NEW.sent_at := statement_timestamp();
  NEW.sent_on := app.japan_today();
  NEW.daily_slot := used_slots;
  NEW.cancelled_at := NULL;
  RETURN NEW;
END
$$;
CREATE TRIGGER prepare_like BEFORE INSERT OR UPDATE ON app.likes
FOR EACH ROW EXECUTE FUNCTION app.prepare_like();

CREATE FUNCTION app.create_mutual_match() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM app.likes l JOIN app.posts p ON p.id = l.post_id
    WHERE l.sender_id = NEW.recipient_id AND l.recipient_id = NEW.sender_id
      AND l.cancelled_at IS NULL AND app.is_recent_post(p.posted_on, app.japan_today())
  ) THEN
    INSERT INTO app.matches(user_a_id, user_b_id, school_id)
    VALUES (least(NEW.sender_id, NEW.recipient_id), greatest(NEW.sender_id, NEW.recipient_id), NEW.school_id)
    ON CONFLICT (user_a_id, user_b_id) DO NOTHING;
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER create_mutual_match AFTER INSERT ON app.likes
FOR EACH ROW EXECUTE FUNCTION app.create_mutual_match();

CREATE FUNCTION app.prepare_exchange() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  relationship app.matches;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF (to_jsonb(NEW) - ARRAY['answer_track_id', 'answered_at'])
       IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['answer_track_id', 'answered_at'])
       OR OLD.answer_track_id IS NOT NULL OR NEW.answer_track_id IS NULL THEN
      RAISE EXCEPTION 'only the first song answer is allowed' USING ERRCODE = '23514';
    END IF;
    NEW.answered_at := greatest(statement_timestamp(), OLD.sent_at);
    RETURN NEW;
  END IF;
  SELECT * INTO relationship FROM app.matches WHERE id = NEW.match_id;
  IF NOT FOUND OR NOT (
    (NEW.sender_id = relationship.user_a_id AND NEW.recipient_id = relationship.user_b_id) OR
    (NEW.sender_id = relationship.user_b_id AND NEW.recipient_id = relationship.user_a_id)
  ) THEN
    RAISE EXCEPTION 'question participants must belong to the match' USING ERRCODE = '23514';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM app.question_templates WHERE id = NEW.question_id AND enabled) THEN
    RAISE EXCEPTION 'question is unavailable' USING ERRCODE = '23514';
  END IF;
  IF NEW.answer_track_id IS NOT NULL OR NEW.answered_at IS NOT NULL THEN
    RAISE EXCEPTION 'send the question before answering it' USING ERRCODE = '23514';
  END IF;
  NEW.sent_at := statement_timestamp();
  RETURN NEW;
END
$$;
CREATE TRIGGER prepare_exchange BEFORE INSERT OR UPDATE ON app.exchanges
FOR EACH ROW EXECUTE FUNCTION app.prepare_exchange();

-- Connections are backend-only. No anonymous/mobile client SQL access is granted.
REVOKE ALL ON ALL TABLES IN SCHEMA app FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA app REVOKE ALL ON TABLES FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA app REVOKE ALL ON FUNCTIONS FROM PUBLIC;
