-- A narrow authenticated API; business tables stay private.
INSERT INTO app.schools(code, name) VALUES ('ritsumeikan', '立命館大学') ON CONFLICT (code) DO NOTHING;

CREATE FUNCTION public.get_my_profile() RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE result jsonb;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501'; END IF;
  SELECT jsonb_build_object('id', u.id, 'display_name', u.display_name, 'faculty', u.faculty, 'study_year', u.study_year)
  INTO result FROM app.users u WHERE u.auth_user_id = auth.uid();
  RETURN result;
END;
$$;

CREATE FUNCTION public.save_my_profile(p_display_name text, p_study_year integer DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE identity_id uuid := auth.uid(); school uuid; result jsonb;
BEGIN
  IF identity_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM auth.users u WHERE u.id = identity_id AND lower(split_part(u.email, '@', 2)) = 'ed.ritsumei.ac.jp'
      AND u.is_anonymous IS NOT TRUE
  ) THEN RAISE EXCEPTION 'Student account required' USING ERRCODE = '42501'; END IF;
  IF p_display_name IS NULL OR p_display_name <> ALL(ARRAY['Aoi','Sora','Yui','Ren','Kei','Haru','Nagi','Rin']) THEN
    RAISE EXCEPTION 'Invalid display name' USING ERRCODE = '22023';
  END IF;
  IF p_study_year IS NOT NULL AND p_study_year NOT BETWEEN 1 AND 6 THEN
    RAISE EXCEPTION 'Invalid study year' USING ERRCODE = '22023';
  END IF;
  SELECT id INTO STRICT school FROM app.schools WHERE code = 'ritsumeikan';
  INSERT INTO app.users(school_id, auth_user_id, display_name, study_year)
    VALUES (school, identity_id, p_display_name, p_study_year)
    ON CONFLICT (auth_user_id) DO UPDATE SET display_name = EXCLUDED.display_name, study_year = EXCLUDED.study_year;
  SELECT public.get_my_profile() INTO result;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.get_my_profile() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.save_my_profile(text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_profile() TO authenticated;
GRANT EXECUTE ON FUNCTION public.save_my_profile(text, integer) TO authenticated;
