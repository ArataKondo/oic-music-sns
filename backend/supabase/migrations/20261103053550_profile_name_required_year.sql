CREATE OR REPLACE FUNCTION public.save_my_profile(p_display_name text, p_study_year integer DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE identity_id uuid := auth.uid(); school uuid; result jsonb; clean_name text;
BEGIN
  IF identity_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM auth.users u WHERE u.id = identity_id AND lower(split_part(u.email, '@', 2)) = 'ed.ritsumei.ac.jp'
      AND u.is_anonymous IS NOT TRUE
  ) THEN RAISE EXCEPTION 'Student account required' USING ERRCODE = '42501'; END IF;
  clean_name := regexp_replace(p_display_name, '^[[:space:]　]+|[[:space:]　]+$', '', 'g');
  IF clean_name IS NULL OR char_length(clean_name) NOT BETWEEN 1 AND 40 OR clean_name ~ '[[:cntrl:]]' THEN
    RAISE EXCEPTION 'Invalid display name' USING ERRCODE = '22023';
  END IF;
  IF p_study_year IS NULL OR p_study_year NOT BETWEEN 1 AND 4 THEN
    RAISE EXCEPTION 'Invalid study year' USING ERRCODE = '22023';
  END IF;
  SELECT id INTO STRICT school FROM app.schools WHERE code = 'ritsumeikan';
  INSERT INTO app.users(school_id, auth_user_id, display_name, study_year)
    VALUES (school, identity_id, clean_name, p_study_year)
    ON CONFLICT (auth_user_id) DO UPDATE SET display_name = EXCLUDED.display_name, study_year = EXCLUDED.study_year;
  SELECT public.get_my_profile() INTO result;
  RETURN result;
END;
$$;

-- Preserve older incomplete profiles; require valid years for all new writes.
ALTER TABLE app.users ADD CONSTRAINT users_required_undergraduate_year
  CHECK (study_year IS NOT NULL AND study_year BETWEEN 1 AND 4) NOT VALID;
REVOKE ALL ON FUNCTION public.save_my_profile(text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_my_profile(text, integer) TO authenticated;
