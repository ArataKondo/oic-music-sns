export type Settings = { url: string; anonKey: string; serviceKey: string; fetcher?: typeof fetch };
type CatalogTrack = { id: string; title: string; artist: string; artwork_url: string | null; external_url: string };
class Failure extends Error { status: number; constructor(status: number, message: string) { super(message); this.status = status; } }
function safeURL(value: unknown, artwork = false): string | null {
  if (typeof value !== 'string') return null;
  try {
    const u = new URL(value);
    if (u.protocol !== 'https:' || u.username || u.password || u.port) return null;
    if (artwork ? !u.hostname.endsWith('.mzstatic.com') : !['music.apple.com','itunes.apple.com'].includes(u.hostname)) return null;
    return u.toString();
  } catch { return null; }
}
export function normalizeSong(raw: unknown): CatalogTrack | null {
  const s = raw as Record<string, unknown> | null;
  if (!s || s.kind !== 'song' || s.country !== 'JPN' || !Number.isSafeInteger(s.trackId) || Number(s.trackId) <= 0 ||
    typeof s.trackName !== 'string' || !s.trackName.trim() || s.trackName.length > 500 ||
    typeof s.artistName !== 'string' || !s.artistName.trim() || s.artistName.length > 500) return null;
  const external = safeURL(s.trackViewUrl);
  if (!external) return null;
  return { id: `itunes:${s.trackId}`, title: s.trackName, artist: s.artistName,
    artwork_url: safeURL(s.artworkUrl100, true), external_url: external };
}
export function createItunesHandler(settings: Settings) {
  const fetcher = settings.fetcher ?? fetch;
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
  const response = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type':'application/json', 'Cache-Control':'no-store', ...(status === 429 ? {'Retry-After':'4'} : {}) } });
  async function remote(url: string, init: RequestInit) {
    try { return await fetcher(url, { ...init, signal: AbortSignal.timeout(8_000), redirect: 'error' }); }
    catch { throw new Failure(503, '音楽サービスに接続できませんでした。もう一度お試しください。'); }
  }
  async function rpc(name: string, body: unknown, token: string, key: string) {
    const r = await remote(`${settings.url}/rest/v1/rpc/${name}`, { method:'POST', headers:{apikey:key,Authorization:`Bearer ${token}`,'Content-Type':'application/json'},body:JSON.stringify(body) });
    if (!r.ok) throw new Failure(503,'曲を確認できませんでした。もう一度お試しください。');
    return r.json();
  }
  return async (req: Request): Promise<Response> => {
    if (req.method === 'OPTIONS') return new Response(null,{status:204,headers:cors});
    if (req.method !== 'POST') return response(405,{error:'この操作は利用できません。'});
    try {
      const token = req.headers.get('Authorization')?.match(/^Bearer (.+)$/i)?.[1];
      if (!token) throw new Failure(401,'ログインしてください。');
      const auth = await remote(`${settings.url}/auth/v1/user`,{headers:{apikey:settings.anonKey,Authorization:`Bearer ${token}`}});
      if (!auth.ok) throw new Failure(401,'ログインし直してください。');
      const user = await auth.json();
      if (user.is_anonymous || typeof user.email !== 'string' || !/^[^@]+@ed\.ritsumei\.ac\.jp$/i.test(user.email)) throw new Failure(403,'学生用アカウントを確認してください。');
      const profile = await rpc('get_my_profile',{},token,settings.anonKey);
      if (!profile?.id) throw new Failure(403,'先にプロフィールを登録してください。');
      const text = await req.text();
      if (text.length > 2048) throw new Failure(400,'検索内容が長すぎます。');
      let input;
      try { input = JSON.parse(text); } catch { throw new Failure(400,'検索内容を確認してください。'); }
      if (!input || !['search','resolve'].includes(input.action)) throw new Failure(400,'操作を確認してください。');
      const apple = new URL(`https://itunes.apple.com/${input.action === 'search' ? 'search' : 'lookup'}`);
      apple.searchParams.set('country','jp'); apple.searchParams.set('entity','song'); apple.searchParams.set('lang','ja_jp');
      let songId = '';
      let cacheKey = '';
      if (input.action === 'search') {
        const term = typeof input.term === 'string' ? input.term.normalize('NFC').trim().replace(/\s+/g,' ').toLowerCase() : '';
        if ([...term].length < 2 || [...term].length > 100 || /[\u0000-\u001f\u007f]/.test(term)) throw new Failure(400,'曲名・アーティスト名を2〜100文字で入力してください。');
        const digest = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(['v1','jp','song','ja_jp',20,term])));
        cacheKey = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2,'0')).join('');
        try {
          const cached = await rpc('get_itunes_search_cache',{p_cache_key:cacheKey},settings.serviceKey,settings.serviceKey);
          if (Array.isArray(cached)) return response(200,{tracks:cached});
        } catch { /* A cache outage must not prevent a fresh search. */ }
        apple.searchParams.set('term',term); apple.searchParams.set('media','music'); apple.searchParams.set('limit','20');
      } else {
        if (typeof input.track_id !== 'string' || !/^[1-9][0-9]{0,17}$/.test(input.track_id)) throw new Failure(400,'曲を選び直してください。');
        songId = input.track_id;
        const cached = await rpc('get_cached_itunes_track',{p_itunes_id:songId},settings.serviceKey,settings.serviceKey);
        if (cached) return response(200,{track:cached});
        apple.searchParams.set('id',songId);
      }
      const allowed = await rpc('reserve_itunes_request',{},settings.serviceKey,settings.serviceKey);
      if (!allowed) throw new Failure(429,'検索が混み合っています。少し待ってからもう一度お試しください。');
      const upstream = await remote(apple.toString(),{});
      if (!upstream.ok) throw new Failure(upstream.status === 429 ? 429 : 503,'音楽サービスが混み合っています。少し待ってからお試しください。');
      const payload = await upstream.json();
      if (!Array.isArray(payload.results)) throw new Failure(503,'検索結果を読み込めませんでした。');
      const tracks = payload.results.map(normalizeSong).filter((t: CatalogTrack | null): t is CatalogTrack => !!t);
      if (input.action === 'search') {
        try { await rpc('save_itunes_search_cache',{p_cache_key:cacheKey,p_tracks:tracks},settings.serviceKey,settings.serviceKey); }
        catch { /* Return successful upstream results even if the cache write fails. */ }
        return response(200,{tracks});
      }
      const found = tracks.find((t:CatalogTrack) => t.id === `itunes:${songId}`);
      if (!found) throw new Failure(404,'この曲は現在選択できません。検索し直してください。');
      const saved = await rpc('register_itunes_track',{p_itunes_id:songId,p_title:found.title,p_artist:found.artist,p_artwork_url:found.artwork_url,p_external_url:found.external_url},settings.serviceKey,settings.serviceKey);
      return response(200,{track:saved});
    } catch(e) { return response(e instanceof Failure ? e.status : 503,{error:e instanceof Failure ? e.message : '曲を読み込めませんでした。もう一度お試しください。'}); }
  };
}
