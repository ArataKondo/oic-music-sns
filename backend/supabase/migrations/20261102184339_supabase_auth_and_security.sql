-- Supabase owns auth.users. Link only its primary key; do not copy passwords/tokens.
-- Existing populated databases must map accounts before making this column NOT NULL.
-- On such a database this migration deliberately fails rather than guessing identities.
ALTER TABLE app.users ADD COLUMN auth_user_id uuid NOT NULL UNIQUE
  REFERENCES auth.users(id) ON DELETE CASCADE;

-- Business data stays private and is accessed through the backend, not mobile SQL.
-- No client RLS policies are created until an authenticated API contract is implemented.
ALTER TABLE app.schools ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.tracks ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.daily_like_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.likes ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.question_templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE app.exchanges ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON SCHEMA app FROM anon, authenticated;
REVOKE ALL ON ALL TABLES IN SCHEMA app FROM anon, authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA app FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA app REVOKE ALL ON TABLES FROM anon, authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA app REVOKE ALL ON FUNCTIONS FROM anon, authenticated;

-- Trusted backend only: service_role bypasses RLS. Never put this key in the app.
GRANT USAGE ON SCHEMA app TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA app TO service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA app TO service_role;

COMMENT ON COLUMN app.users.auth_user_id IS
  'Supabase Auth identity. Provision from a verified backend, never from user metadata alone.';
COMMENT ON SCHEMA app IS
  'Private business data. Do not add to Supabase Data API exposed schemas.';
