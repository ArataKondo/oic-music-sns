import { ProfileMenu } from '../src/components/profile-menu';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { Linking } from 'react-native';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createPostsService } from '../src/services/posts-service';
import { createItunesService } from '../src/services/itunes-service';
import { RegisteredSongPicker } from '../src/components/registered-song-picker';
import { RegisteredTrack } from '../src/components/registered-track';
const track={id:'itunes:123',title:'検索曲',artist:'Artist',artwork_url:null,external_url:'https://music.apple.com/jp/song/123'};
const uuid='00000000-0000-0000-0000-000000000123';
beforeEach(()=>jest.clearAllMocks());
afterEach(()=>jest.restoreAllMocks());
test('search only submits on explicit search, preserves provider ID and guards short queries',async()=>{
 const search=jest.fn();const ui=await render(<RegisteredSongPicker tracks={[]} selected={null} busy={false} error={false} onSelect={jest.fn()} onSearch={search} onConfirm={jest.fn()} onCancel={jest.fn()}/>);
 await fireEvent.changeText(ui.getByLabelText('曲名・アーティスト名を検索'),'検索曲');expect(search).not.toHaveBeenCalled();
 await fireEvent.press(ui.getByText('iTunesで検索'));expect(search).toHaveBeenCalledWith('検索曲');
});
test('results link to the selected song without a badge',async()=>{
 const select=jest.fn();const open=jest.spyOn(Linking,'openURL').mockResolvedValue(undefined);
 const ui=await render(<RegisteredSongPicker tracks={[track,{...track,id:'itunes:456',title:'別の曲'}]} selected={track.id} busy={false} error={false} onSelect={select} onSearch={jest.fn()} onConfirm={jest.fn()} onCancel={jest.fn()}/>);
 expect(ui.queryByTestId('itunes-badge')).toBeNull();
 expect(ui.queryByLabelText('別の曲・Artist')).toBeNull();
 expect(ui.queryByText('曲を読み直す')).toBeNull();expect(ui.getByText('この曲を投稿')).toBeTruthy();expect(ui.getByText('キャンセル')).toBeTruthy();
 await fireEvent.press(ui.getByLabelText('ほかの曲を選ぶ'));expect(ui.getByLabelText('別の曲・Artist')).toBeTruthy();
 await fireEvent.press(ui.getByLabelText('別の曲・Artist'));expect(select).toHaveBeenCalledWith('itunes:456');
 await fireEvent.press(ui.getByLabelText('ほかの曲を選ぶ'));expect(ui.queryByLabelText('別の曲・Artist')).toBeNull();
 select.mockClear();
 await fireEvent.press(ui.getByLabelText('検索曲・Artist'));expect(select).toHaveBeenCalledWith('itunes:123');
 await fireEvent.press(ui.getByLabelText('iTunes Storeで曲を見る'));expect(open).toHaveBeenCalledWith(track.external_url);expect(select).toHaveBeenCalledTimes(1);
});
test('catalog adapter validates results, reports server throttling and resolves only Apple IDs',async()=>{
 const invoke=jest.fn().mockResolvedValueOnce({data:{tracks:[track]},error:null}).mockResolvedValueOnce({data:{track:{...track,id:uuid}},error:null});
 const catalog=createItunesService({functions:{invoke}} as unknown as SupabaseClient);
 expect(await catalog.search('検索曲')).toEqual([track]);expect(invoke).toHaveBeenCalledWith('itunes-catalog',{body:{action:'search',term:'検索曲'}});
 expect(await catalog.resolve('itunes:123')).toBe(uuid);expect(invoke).toHaveBeenLastCalledWith('itunes-catalog',{body:{action:'resolve',track_id:'123'}});
 await expect(catalog.search('a')).rejects.toThrow('2〜100');await expect(catalog.resolve('itunes:bad')).rejects.toThrow('選び直し');
 invoke.mockResolvedValueOnce({data:null,error:{context:{json:async()=>({error:'検索が混み合っています。'})}}});await expect(catalog.search('検索曲')).rejects.toThrow('混み合って');
 invoke.mockResolvedValueOnce({data:{tracks:[{...track,external_url:'https://evil.test/'}]},error:null});await expect(catalog.search('検索曲')).rejects.toThrow('検索結果');
});
test('post and answer resolve verified catalog ID before their existing authenticated RPCs',async()=>{
 const invoke=jest.fn().mockResolvedValue({data:{track:{...track,id:uuid}},error:null});
 const feed={day:'2026-11-04',remaining_posts:0,posts:[],remaining_likes:3,likes:[],friends:[]};
 const conversation={match_id:'match',my_id:'me',peer:{user_id:'peer',display_name:'友達',study_year:2},questions:[],exchanges:[]};
 const rpc=jest.fn().mockResolvedValueOnce({data:feed,error:null}).mockResolvedValueOnce({data:conversation,error:null});
 const service=createPostsService({functions:{invoke},rpc} as unknown as SupabaseClient);
 await service.post('itunes:123');expect(rpc).toHaveBeenLastCalledWith('post_today_track',{p_track_id:uuid});
 await service.conversation.answer('question','itunes:123');expect(rpc).toHaveBeenLastCalledWith('answer_question',{p_exchange_id:'question',p_track_id:uuid});
});
test('store link failure is visible and unsafe external URLs are not opened',async()=>{
 const open=jest.spyOn(Linking,'openURL').mockRejectedValue(new Error('unavailable'));
 const ui=await render(<RegisteredTrack track={track}/>);await fireEvent.press(ui.getByLabelText('iTunes Storeで曲を見る'));
 await waitFor(()=>expect(ui.getByText('iTunesを開けませんでした。もう一度お試しください。')).toBeTruthy());
 await ui.rerender(<RegisteredTrack track={{...track,external_url:'https://evil.test'}}/>);
 expect(ui.queryByLabelText('iTunes Storeで曲を見る')).toBeNull();expect(open).toHaveBeenCalledTimes(1);
});

test('profile menu opens help with the only store badge and returns to the menu', async () => {
  const ui = await render(<ProfileMenu disabled={false} onEdit={jest.fn()} logout={null}/>);
  await fireEvent.press(ui.getByLabelText('プロフィールメニューを開く'));
  expect(ui.queryByTestId('itunes-badge')).toBeNull();
  await fireEvent.press(ui.getByText('アプリのヘルプ'));
  expect(ui.getByTestId('itunes-badge')).toBeTruthy();
  const open = jest.spyOn(Linking,'openURL').mockResolvedValue(undefined);
  await fireEvent.press(ui.getByLabelText('iTunes Storeを開く'));
  expect(open).toHaveBeenCalledWith('https://itunes.apple.com/jp/music/');
  await fireEvent.press(ui.getByText('戻る'));
  expect(ui.queryByTestId('itunes-badge')).toBeNull();
  expect(ui.getByText('プロフィールを編集')).toBeTruthy();
});
