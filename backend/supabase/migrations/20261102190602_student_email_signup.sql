-- Before User Created Auth Hook. Activation is an Auth setting, not a SQL migration.
CREATE FUNCTION app.restrict_student_signup(event jsonb) RETURNS jsonb
LANGUAGE plpgsql STABLE SET search_path = '' AS $$
DECLARE email text := lower(event->'user'->>'email');
BEGIN
  IF email IS NULL OR length(split_part(email, '@', 1)) > 64 OR
     email !~ '^[a-z0-9]([a-z0-9._-]*[a-z0-9])?@ed\.ritsumei\.ac\.jp$' OR
     email LIKE '%..%' OR coalesce((event->'user'->>'is_anonymous')::boolean, false) THEN
    RETURN jsonb_build_object('error', jsonb_build_object(
      'http_code', 403, 'message', '立命館大学の学生用メールアドレスで登録してください。'));
  END IF;
  RETURN '{}'::jsonb;
END
$$;
GRANT USAGE ON SCHEMA app TO supabase_auth_admin;
GRANT EXECUTE ON FUNCTION app.restrict_student_signup(jsonb) TO supabase_auth_admin;
REVOKE ALL ON FUNCTION app.restrict_student_signup(jsonb) FROM PUBLIC, anon, authenticated, service_role;
