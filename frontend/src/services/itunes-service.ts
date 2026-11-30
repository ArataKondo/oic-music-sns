import type { SupabaseClient } from '@supabase/supabase-js';
import type { PostTrack } from './posts-service';
export function createItunesService(client: SupabaseClient) {
  async function invoke(body: Record<string,string>) {
    const {data,error} = await client.functions.invoke('itunes-catalog',{body});
    if(error) {
      let detail='曲を取得できませんでした。接続を確認して再試行してください。';
      try { const json=await error.context?.json(); if(typeof json?.error==='string') detail=json.error; } catch { /* Keep the safe fallback. */ }
      throw new Error(detail);
    }
    return data;
  }
  function track(t: unknown): t is PostTrack {
    const v=t as PostTrack|null;
    return !!v && typeof v.id==='string' && typeof v.title==='string' && typeof v.artist==='string' &&
      (v.artwork_url===null || (typeof v.artwork_url==='string' && v.artwork_url.startsWith('https://'))) &&
      typeof v.external_url==='string' && /^https:\/\/(?:music|itunes)\.apple\.com\//.test(v.external_url);
  }
  return {
    async search(term: string): Promise<PostTrack[]> {
      const query=term.trim();
      if([...query].length<2 || [...query].length>100) throw new Error('曲名・アーティスト名を2〜100文字で入力してください。');
      const data=await invoke({action:'search',term:query});
      if(!Array.isArray(data?.tracks) || !data.tracks.every((t:unknown)=>track(t) && /^itunes:[1-9][0-9]*$/.test(t.id))) throw new Error('検索結果を読み込めませんでした。');
      return data.tracks;
    },
    async resolve(id: string): Promise<string> {
      if(!id.startsWith('itunes:')) return id;
      if(!/^itunes:[1-9][0-9]{0,17}$/.test(id)) throw new Error('曲を選び直してください。');
      const data=await invoke({action:'resolve',track_id:id.slice(7)});
      if(!track(data?.track) || !/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(data.track.id)) throw new Error('曲を確認できませんでした。');
      return data.track.id;
    },
  };
}
