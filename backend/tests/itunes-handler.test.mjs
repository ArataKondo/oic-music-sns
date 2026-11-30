import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createItunesHandler, normalizeSong } from '../supabase/functions/itunes-catalog/handler.ts';
const song={kind:'song',country:'JPN',trackId:123,trackName:'検索曲',artistName:'Artist',artworkUrl100:'https://is1-ssl.mzstatic.com/image/thumb/test.jpg',trackViewUrl:'https://music.apple.com/jp/album/test/1?i=123',previewUrl:'https://audio.example/test'};
const saved={id:'00000000-0000-0000-0000-000000000123',title:'検索曲',artist:'Artist',artwork_url:song.artworkUrl100,external_url:song.trackViewUrl};
function fixture(options={}) {
 const calls=[];
 const cache=options.cache??new Map();
 const fetcher=async(url,init={})=>{
  calls.push({url,init,body:init.body?JSON.parse(init.body):null});
  if(url.endsWith('/auth/v1/user')) return Response.json(options.user??{email:'test@ed.ritsumei.ac.jp',is_anonymous:false},{status:options.authStatus??200});
  if(url.endsWith('/get_my_profile')) return Response.json(options.noProfile?null:{id:'user'});
  if(url.endsWith('/get_itunes_search_cache')) return Response.json(cache.get(JSON.parse(init.body).p_cache_key)??null,{status:options.cacheReadError?500:200});
  if(url.endsWith('/save_itunes_search_cache')) {
   if(options.cacheWriteError)return Response.json({}, {status:500});
   const body=JSON.parse(init.body);cache.set(body.p_cache_key,body.p_tracks);return Response.json(null);
  }
  if(url.endsWith('/reserve_itunes_request')) return Response.json(!options.limited);
  if(url.endsWith('/get_cached_itunes_track')) return Response.json(options.cached?saved:null);
  if(url.endsWith('/register_itunes_track')) return Response.json(saved);
  if(url.startsWith('https://itunes.apple.com/')) {
   if(options.offline) throw new Error('offline');
   return Response.json({results:options.results??[song]},{status:options.upstreamStatus??200});
  }
  throw Error('unexpected request');
 };
 const handler=createItunesHandler({url:'https://project.test',anonKey:'publishable',serviceKey:'server-only',fetcher});
 const call=(body,token='valid')=>handler(new Request('https://edge.test',{method:'POST',headers:token?{Authorization:`Bearer ${token}`}:{},body:JSON.stringify(body)}));
 return {calls,call,handler,cache};
}
test('iTunes handler rejects missing, invalid and nonstudent sessions before Apple or service-role access',async()=>{
 for(const opt of [{authStatus:401},{user:{email:'test@gmail.com'}},{noProfile:true}]){
  const f=fixture(opt);assert.ok([401,403].includes((await f.call({action:'search',term:'音楽'})).status));
  assert.equal(f.calls.some(c=>c.url.startsWith('https://itunes.apple.com/') || c.init.headers?.apikey==='server-only'),false);
 }
 const f=fixture();assert.equal((await f.call({},'')).status,401);assert.equal(f.calls.length,0);
});
test('iTunes search validates queries, uses Japan songs and returns metadata without audio or DB insertion',async()=>{
 const f=fixture();assert.equal((await f.call({action:'search',term:'a'})).status,400);
 const r=await f.call({action:'search',term:'  検索曲  '});assert.equal(r.status,200);
 const body=await r.json();assert.equal(body.tracks[0].id,'itunes:123');assert.equal(body.tracks[0].previewUrl,undefined);
 const apple=new URL(f.calls.find(c=>c.url.startsWith('https://itunes.apple.com/')).url);
 assert.equal(apple.searchParams.get('country'),'jp');assert.equal(apple.searchParams.get('entity'),'song');assert.equal(apple.searchParams.get('term'),'検索曲');
 assert.equal(f.calls.some(c=>c.url.endsWith('/register_itunes_track')),false);
});
test('shared rate gate and provider failure produce retryable errors without importing',async()=>{
 for(const opt of [{limited:true},{upstreamStatus:429},{offline:true}]){
  const f=fixture(opt);const r=await f.call({action:'search',term:'検索曲'});assert.ok([429,503].includes(r.status));
  assert.equal(f.calls.some(c=>c.url.endsWith('/register_itunes_track')),false);
  if(opt.limited)assert.equal(f.calls.some(c=>c.url.startsWith('https://itunes.apple.com/')),false);
 }
});
test('resolve looks up exact Apple ID and never trusts submitted metadata',async()=>{
 const f=fixture();const r=await f.call({action:'resolve',track_id:'123',title:'forged',external_url:'https://evil.test'});
 assert.equal(r.status,200);assert.equal((await r.json()).track.id,saved.id);
 const imported=f.calls.find(c=>c.url.endsWith('/register_itunes_track'));
 assert.equal(imported.body.p_title,'検索曲');assert.equal(imported.body.p_external_url,song.trackViewUrl);
 assert.equal(imported.init.headers.apikey,'server-only');
 const cached=fixture({cached:true});assert.equal((await cached.call({action:'resolve',track_id:'123'})).status,200);
 assert.equal(cached.calls.some(c=>c.url.startsWith('https://itunes.apple.com/')||c.url.endsWith('/reserve_itunes_request')),false);
});
test('malformed IDs, non-songs, missing matching IDs and unsafe artwork/links cannot import arbitrary content',async()=>{
 const f=fixture();assert.equal((await f.call({action:'resolve',track_id:'https://evil.test'})).status,400);
 const missing=fixture({results:[{...song,trackId:124}]});assert.equal((await missing.call({action:'resolve',track_id:'123'})).status,404);
 for(const s of [{...song,kind:'podcast'},{...song,country:'USA'},{...song,trackViewUrl:'https://music.apple.com.evil.test/song'},{...song,trackId:NaN}]) assert.equal(normalizeSong(s),null);
 assert.equal(normalizeSong({...song,artworkUrl100:'https://evil.test/image'}).artwork_url,null);
});

test('search cache is shared across instances and normalizes case and whitespace without consuming provider quota',async()=>{
 const first=fixture();const r=await first.call({action:'search',term:'  YOASOBI   SONG  '});assert.equal(r.status,200);
 const read=first.calls.find(c=>c.url.endsWith('/get_itunes_search_cache'));assert.match(read.body.p_cache_key,/^[a-f0-9]{64}$/);
 assert.equal(first.cache.size,1);assert.equal(JSON.stringify(read.body).includes('YOASOBI'),false);
 const second=fixture({cache:first.cache,limited:true,offline:true});
 const hit=await second.call({action:'search',term:'yoasobi song'});assert.equal(hit.status,200);assert.equal((await hit.json()).tracks.length,1);
 assert.equal(second.calls.some(c=>c.url.startsWith('https://itunes.apple.com/')||c.url.endsWith('/reserve_itunes_request')),false);
 const other=await second.call({action:'search',term:'different query'});assert.equal(other.status,429);
});
test('empty results are cached, while upstream failures are not',async()=>{
 const empty=fixture({results:[]});assert.deepEqual(await (await empty.call({action:'search',term:'検索曲'})).json(),{tracks:[]});
 const again=fixture({cache:empty.cache,limited:true});assert.deepEqual(await (await again.call({action:'search',term:'検索曲'})).json(),{tracks:[]});
 assert.equal(again.calls.some(c=>c.url.startsWith('https://itunes.apple.com/')),false);
 const failed=fixture({offline:true});assert.equal((await failed.call({action:'search',term:'検索曲'})).status,503);assert.equal(failed.cache.size,0);
});
test('cache read/write failure falls back to successful live results and authorization still precedes cached reads',async()=>{
 const broken=fixture({cacheReadError:true,cacheWriteError:true});assert.equal((await broken.call({action:'search',term:'検索曲'})).status,200);
 const denied=fixture({cache:broken.cache,authStatus:401});assert.equal((await denied.call({action:'search',term:'検索曲'})).status,401);
 assert.equal(denied.calls.some(c=>c.url.endsWith('/get_itunes_search_cache')),false);
});
