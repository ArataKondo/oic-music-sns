CREATE TABLE integrations.itunes_search_cache (
  cache_key text PRIMARY KEY CHECK (cache_key ~ '^[0-9a-f]{64}$'),
  tracks jsonb NOT NULL CHECK (jsonb_typeof(tracks) = 'array' AND jsonb_array_length(tracks) <= 20),
  expires_at timestamptz NOT NULL
);
CREATE INDEX itunes_search_cache_expiry_idx ON integrations.itunes_search_cache(expires_at);
ALTER TABLE integrations.itunes_search_cache ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON integrations.itunes_search_cache FROM PUBLIC, anon, authenticated;
CREATE FUNCTION public.get_itunes_search_cache(p_cache_key text) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT tracks FROM integrations.itunes_search_cache
  WHERE cache_key = p_cache_key AND expires_at > statement_timestamp()
$$;
CREATE FUNCTION public.save_itunes_search_cache(p_cache_key text, p_tracks jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_tracks IS NULL OR octet_length(p_tracks::text) > 100000 THEN
    RAISE EXCEPTION 'Invalid search cache' USING ERRCODE='22023';
  END IF;
  DELETE FROM integrations.itunes_search_cache WHERE expires_at <= statement_timestamp();
  INSERT INTO integrations.itunes_search_cache(cache_key,tracks,expires_at)
    VALUES (p_cache_key,p_tracks,statement_timestamp()+interval '15 minutes')
    ON CONFLICT (cache_key) DO UPDATE SET tracks=EXCLUDED.tracks,expires_at=EXCLUDED.expires_at;
END;
$$;
REVOKE ALL ON FUNCTION public.get_itunes_search_cache(text),public.save_itunes_search_cache(text,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_itunes_search_cache(text),public.save_itunes_search_cache(text,jsonb) TO service_role;
