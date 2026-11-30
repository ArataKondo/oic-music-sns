CREATE SCHEMA app;
REVOKE ALL ON SCHEMA app FROM PUBLIC;

CREATE TABLE app.schools (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE CHECK (length(btrim(code)) BETWEEN 1 AND 64),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 120)
);

CREATE TABLE app.users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id uuid NOT NULL REFERENCES app.schools(id),
  auth_provider text,
  auth_subject text,
  display_name text NOT NULL CHECK (length(btrim(display_name)) BETWEEN 1 AND 40),
  faculty text CHECK (length(btrim(faculty)) BETWEEN 1 AND 80),
  study_year smallint CHECK (study_year BETWEEN 1 AND 6),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  UNIQUE (auth_provider, auth_subject),
  UNIQUE (id, school_id),
  CHECK ((auth_provider IS NULL AND auth_subject IS NULL) OR
    (length(btrim(auth_provider)) > 0 AND length(btrim(auth_subject)) > 0
     AND auth_provider IS NOT NULL AND auth_subject IS NOT NULL))
);
CREATE INDEX users_school_idx ON app.users(school_id);

-- Provider-neutral metadata cache. Store no audio, tokens or passwords here.
CREATE TABLE app.tracks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL CHECK (length(btrim(provider)) BETWEEN 1 AND 40),
  provider_track_id text NOT NULL CHECK (length(btrim(provider_track_id)) BETWEEN 1 AND 300),
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 500),
  artist text NOT NULL CHECK (length(btrim(artist)) BETWEEN 1 AND 500),
  artwork_url text CHECK (artwork_url LIKE 'https://%'),
  external_url text CHECK (external_url LIKE 'https://%'),
  fetched_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  UNIQUE (provider, provider_track_id)
);

CREATE TABLE app.posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL,
  school_id uuid NOT NULL,
  track_id uuid NOT NULL REFERENCES app.tracks(id),
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  posted_on date NOT NULL DEFAULT (statement_timestamp() AT TIME ZONE 'Asia/Tokyo')::date,
  FOREIGN KEY (author_id, school_id) REFERENCES app.users(id, school_id) ON DELETE CASCADE,
  UNIQUE (author_id, posted_on),
  UNIQUE (id, author_id, school_id)
);
CREATE INDEX posts_feed_idx ON app.posts(school_id, posted_on, created_at DESC);
CREATE INDEX posts_track_idx ON app.posts(track_id);

-- Keep consumption even if a liked post disappears with its author's account.
CREATE TABLE app.daily_like_usage (
  sender_id uuid NOT NULL REFERENCES app.users(id) ON DELETE CASCADE,
  used_on date NOT NULL,
  used_count smallint NOT NULL CHECK (used_count BETWEEN 1 AND 3),
  PRIMARY KEY (sender_id, used_on)
);

-- Every send consumes one slot, including a resend after cancellation.
CREATE TABLE app.likes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id uuid NOT NULL,
  recipient_id uuid NOT NULL,
  school_id uuid NOT NULL,
  post_id uuid NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  sent_on date NOT NULL DEFAULT (statement_timestamp() AT TIME ZONE 'Asia/Tokyo')::date,
  daily_slot smallint NOT NULL CHECK (daily_slot BETWEEN 1 AND 3),
  cancelled_at timestamptz,
  FOREIGN KEY (sender_id, school_id) REFERENCES app.users(id, school_id) ON DELETE CASCADE,
  FOREIGN KEY (post_id, recipient_id, school_id) REFERENCES app.posts(id, author_id, school_id) ON DELETE CASCADE,
  CHECK (sender_id <> recipient_id),
  CHECK (cancelled_at IS NULL OR cancelled_at >= sent_at),
  UNIQUE (sender_id, sent_on, daily_slot)
);
CREATE UNIQUE INDEX likes_active_post_idx ON app.likes(sender_id, post_id) WHERE cancelled_at IS NULL;
CREATE INDEX likes_pair_idx ON app.likes(sender_id, recipient_id) WHERE cancelled_at IS NULL;
CREATE INDEX likes_post_idx ON app.likes(post_id);

-- Canonical ordering prevents A/B and B/A from becoming separate matches.
CREATE TABLE app.matches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_a_id uuid NOT NULL,
  user_b_id uuid NOT NULL,
  school_id uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  FOREIGN KEY (user_a_id, school_id) REFERENCES app.users(id, school_id) ON DELETE CASCADE,
  FOREIGN KEY (user_b_id, school_id) REFERENCES app.users(id, school_id) ON DELETE CASCADE,
  CHECK (user_a_id < user_b_id),
  UNIQUE (user_a_id, user_b_id)
);
CREATE INDEX matches_b_idx ON app.matches(user_b_id);
CREATE INDEX matches_school_idx ON app.matches(school_id);

CREATE TABLE app.question_templates (
  id text PRIMARY KEY,
  body text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 120),
  enabled boolean NOT NULL DEFAULT true
);

CREATE TABLE app.exchanges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id uuid NOT NULL REFERENCES app.matches(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES app.users(id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL REFERENCES app.users(id) ON DELETE CASCADE,
  question_id text NOT NULL REFERENCES app.question_templates(id),
  sent_at timestamptz NOT NULL DEFAULT statement_timestamp(),
  answer_track_id uuid REFERENCES app.tracks(id),
  answered_at timestamptz,
  CHECK (sender_id <> recipient_id),
  CHECK ((answer_track_id IS NULL) = (answered_at IS NULL)),
  CHECK (answered_at IS NULL OR answered_at >= sent_at),
  UNIQUE (match_id, sender_id, question_id)
);
CREATE INDEX exchanges_recipient_idx ON app.exchanges(recipient_id, sent_at DESC);
CREATE INDEX exchanges_question_idx ON app.exchanges(question_id);
CREATE INDEX exchanges_sender_idx ON app.exchanges(sender_id);
CREATE INDEX exchanges_track_idx ON app.exchanges(answer_track_id);

-- Operator-owned templates, copied from the current prototype; not user input.
INSERT INTO app.question_templates(id, body) VALUES
  ('morning', '朝に聴きたい曲は？'),
  ('repeat', '何度も聴いてしまう曲は？'),
  ('homeward', '帰り道に聴きたい曲は？');
