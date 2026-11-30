import { Alert, AppState } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { PostsApp } from '../src/screens/posts-app';
import { createPostsService } from '../src/services/posts-service';
import type { PostsService, TodayFeed } from '../src/services/posts-service';
import type { SupabaseClient } from '@supabase/supabase-js';
const profile = { id: 'me', display_name: 'Ren', faculty: null, study_year: 3 };
const track = { id: 'track-1', title: '選曲テスト', artist: 'Artist', artwork_url: null };
const empty: TodayFeed = { day: '2026-11-04', remaining_posts: 1, posts: [], remaining_likes: 3, likes: [], friends: [] };
const posted: TodayFeed = { ...empty, remaining_posts: 0, posts: [{ id: 'post-1', author_id: 'me', display_name: 'Ren', study_year: 3, created_at: '2026-11-04T00:00:00Z', track }] };
const service = (): jest.Mocked<PostsService> => ({ load: jest.fn().mockResolvedValue(empty), searchTracks: jest.fn().mockResolvedValue([track]), tracks: jest.fn().mockResolvedValue([track]), post: jest.fn().mockResolvedValue(posted), like: jest.fn(), unlike: jest.fn(), conversation: { load: jest.fn(), send: jest.fn(), answer: jest.fn() } });
async function open(svc: PostsService) { return render(<PostsApp profile={profile} service={svc} onEdit={jest.fn()} logout={null} />); }
afterEach(() => jest.restoreAllMocks());
test('selects registered track, confirms, and renders server returned post and quota', async () => {
 const svc = service(); svc.load.mockResolvedValueOnce(empty).mockResolvedValue(posted); const ui = await open(svc);
 await waitFor(() => expect(ui.getByText('今日の投稿 あと1回')).toBeTruthy());
 await fireEvent.press(ui.getByText('曲を選ぶ'));
 expect(ui.queryByLabelText('選曲テスト・Artist')).toBeNull();
 expect(svc.tracks).not.toHaveBeenCalled();
 await fireEvent.changeText(ui.getByLabelText('曲名・アーティスト名を検索'),'選曲テスト');
 await fireEvent.press(ui.getByText('iTunesで検索'));
 await ui.findByLabelText('選曲テスト・Artist');
 expect(ui.queryByText('曲を選ぶ')).toBeNull();expect(ui.queryByText('あなたの今日の1曲')).toBeNull();
 expect(ui.queryByText('この曲を投稿')).toBeNull();
 await fireEvent.press(ui.getByLabelText('選曲テスト・Artist'));
 expect(ui.getByText('この曲を投稿')).toBeTruthy();
 jest.spyOn(Alert, 'alert').mockImplementation((_title, _body, buttons) => buttons?.find(b => b.text === '投稿する')?.onPress?.());
 await fireEvent.press(ui.getByText('この曲を投稿'));
 await waitFor(() => expect(ui.getByText('投稿済み')).toBeTruthy());
 await fireEvent.press(ui.getByLabelText('自分の曲の詳細'));
 expect(ui.getByLabelText('詳細を閉じる')).toBeTruthy();
 expect(ui.queryByLabelText('Renの曲にいいね')).toBeNull();
 await fireEvent.press(ui.getByLabelText('詳細を閉じる'));
 expect(ui.queryByLabelText('詳細を閉じる')).toBeNull();
 expect(svc.post).toHaveBeenCalledWith('track-1'); expect(ui.queryByText('曲を選ぶ')).toBeNull();
});
test('failed submission retains selection for safe retry and does not pretend success', async () => {
 const svc=service();svc.load.mockResolvedValueOnce(empty).mockResolvedValue(posted);svc.post.mockRejectedValueOnce(new Error('通信失敗'));
 const ui=await open(svc);await waitFor(()=>expect(ui.getByText('曲を選ぶ')).toBeTruthy());
 await fireEvent.press(ui.getByText('曲を選ぶ'));expect(ui.queryByLabelText('選曲テスト・Artist')).toBeNull();
 expect(svc.tracks).not.toHaveBeenCalled();
 await fireEvent.changeText(ui.getByLabelText('曲名・アーティスト名を検索'),'選曲テスト');
 await fireEvent.press(ui.getByText('iTunesで検索'));
 await ui.findByLabelText('選曲テスト・Artist');
 await fireEvent.press(ui.getByLabelText('選曲テスト・Artist'));
 jest.spyOn(Alert,'alert').mockImplementation((_t,_b,buttons)=>buttons?.find(b=>b.text==='投稿する')?.onPress?.());
 await fireEvent.press(ui.getByText('この曲を投稿'));await waitFor(()=>expect(ui.getByText('通信失敗')).toBeTruthy());
 expect(ui.queryByText('投稿済み')).toBeNull();
 await fireEvent.press(ui.getByText('この曲を投稿'));await waitFor(()=>expect(ui.getByText('投稿済み')).toBeTruthy());
 expect(svc.post.mock.calls).toEqual([['track-1'],['track-1']]);
});
test('empty catalog shows preparation message without demo songs', async () => {
 const svc=service();svc.tracks.mockResolvedValue([]);const ui=await open(svc);
 await waitFor(()=>expect(ui.getByText('曲を選ぶ')).toBeTruthy());await fireEvent.press(ui.getByText('曲を選ぶ'));
 await waitFor(()=>expect(ui.getByText('曲名・アーティスト名で検索してください。結果がない場合は検索語を変えてください。')).toBeTruthy());
 expect(svc.post).not.toHaveBeenCalled();
 expect(ui.queryByText('曲を選ぶ')).toBeNull();await fireEvent.press(ui.getByText('キャンセル'));
 expect(ui.getByText('曲を選ぶ')).toBeTruthy();expect(ui.getByText('あなたの今日の1曲')).toBeTruthy();
});
test('load failure can refresh and displays actual peer data', async () => {
 const svc=service();svc.load.mockRejectedValueOnce(new Error('読込失敗')).mockResolvedValue({ ...empty, posts: [{...posted.posts[0]!,author_id:'peer',display_name:'相手'}] });
 const ui=await open(svc);await waitFor(()=>expect(ui.getByText('読込失敗')).toBeTruthy());
 await fireEvent.press(await ui.findByRole('tab',{name:'投稿'}));await waitFor(()=>expect(ui.getByText('相手 · 3回生')).toBeTruthy());
 await fireEvent.press(ui.getByRole('tab',{name:'ホーム'}));
 expect(ui.getByText('今日の投稿 あと1回')).toBeTruthy();
});
test('RPC adapter sends only track ID and handles malformed data and conflicts', async () => {
 const rpc=jest.fn().mockResolvedValue({data:posted,error:null});const svc=createPostsService({rpc} as unknown as SupabaseClient);
 expect(await svc.post('track-1')).toEqual(posted);expect(rpc).toHaveBeenCalledWith('post_today_track',{p_track_id:'track-1'});
 rpc.mockResolvedValueOnce({data:null,error:{code:'23505'}});await expect(svc.post('other')).rejects.toThrow('今日はすでに投稿済み');
 rpc.mockResolvedValueOnce({data:{},error:null});await expect(svc.load()).rejects.toThrow('投稿データ');
 rpc.mockResolvedValueOnce({data:[{id:'bad'}],error:null});await expect(svc.tracks()).rejects.toThrow('曲を読み込めません');
});

const peerPost = { ...posted.posts[0]!, author_id: 'peer', display_name: '相手' };
const peers: TodayFeed = { ...empty, posts: [peerPost] };
const social: TodayFeed = { ...peers, remaining_likes: 2, likes: [{ id: 'like-1', post_id: peerPost.id }], friends: [{match_id:'match-1',user_id:'peer',display_name:'相手',study_year:3}] };
test('like confirmation can cancel, confirms once, and updates heart, quota and friends from server', async () => {
 const svc=service();svc.load.mockResolvedValue(peers);svc.like.mockImplementation(async () => { svc.load.mockResolvedValue(social); return social; });
 const ui=await open(svc);await fireEvent.press(await ui.findByRole('tab',{name:'投稿'}));await fireEvent.press(await ui.findByLabelText('相手の曲の詳細'));await waitFor(()=>expect(ui.getByLabelText('相手の曲にいいね')).toBeTruthy());
 const alert=jest.spyOn(Alert,'alert').mockImplementation(()=>{});
 await fireEvent.press(ui.getByLabelText('相手の曲にいいね'));
 await fireEvent.press(ui.getByLabelText('相手の曲にいいね'));
 expect(alert).toHaveBeenCalledTimes(1);expect(svc.like).not.toHaveBeenCalled();
 alert.mock.calls[0]![2]!.find(b=>b.text==='キャンセル')!.onPress!();
 expect(ui.getAllByText('いいね あと3回')).toBeTruthy();
 await fireEvent.press(ui.getByLabelText('相手の曲にいいね'));
 alert.mock.calls[1]![2]!.find(b=>b.text==='送信する')!.onPress!();
 await waitFor(()=>expect(ui.getByLabelText('相手の曲にいいねを取り消す')).toBeTruthy());
 expect(svc.like).toHaveBeenCalledWith(peerPost.id);expect(ui.getAllByText('いいね あと2回')).toBeTruthy();
 await fireEvent.press(ui.getByLabelText('詳細を閉じる')); await fireEvent.press(ui.getByRole('tab',{name:'プロフィール'}));
 expect(ui.getByText('友達（1人）')).toBeTruthy();expect(ui.getByText('相手')).toBeTruthy();
});
test('cancels at zero quota, keeps quota spent and preserves friends', async () => {
 const svc=service();svc.load.mockResolvedValue({...social,remaining_likes:0});
 svc.unlike.mockResolvedValue({...social,remaining_likes:0,likes:[]});
 const ui=await open(svc);await fireEvent.press(await ui.findByRole('tab',{name:'投稿'}));await fireEvent.press(await ui.findByLabelText('相手の曲の詳細'));await waitFor(()=>expect(ui.getByLabelText('相手の曲にいいねを取り消す')).toBeTruthy());
 await fireEvent.press(ui.getByLabelText('相手の曲にいいねを取り消す'));
 await waitFor(()=>expect(ui.getByLabelText('相手の曲にいいね')).toBeTruthy());
 expect(svc.unlike).toHaveBeenCalledWith('like-1');expect(ui.getAllByText('いいね あと0回')).toBeTruthy();
 const alert=jest.spyOn(Alert,'alert');await fireEvent.press(ui.getByLabelText('相手の曲にいいね'));
 expect(alert).not.toHaveBeenCalled();expect(svc.like).not.toHaveBeenCalled();
 await fireEvent.press(ui.getByLabelText('詳細を閉じる')); await fireEvent.press(ui.getByRole('tab',{name:'プロフィール'}));expect(ui.getByText('友達（1人）')).toBeTruthy();
});
test('failed cancellation keeps heart selected and retries the exact like ID', async () => {
 const svc=service();svc.load.mockResolvedValue(social);
 svc.unlike.mockRejectedValueOnce(new Error('取消の通信失敗')).mockResolvedValue({...social,likes:[]});
 const ui=await open(svc);await fireEvent.press(await ui.findByRole('tab',{name:'投稿'}));await fireEvent.press(await ui.findByLabelText('相手の曲の詳細'));await waitFor(()=>expect(ui.getByLabelText('相手の曲にいいねを取り消す')).toBeTruthy());
 await fireEvent.press(ui.getByLabelText('相手の曲にいいねを取り消す'));
 await waitFor(()=>expect(ui.getAllByText('取消の通信失敗')).toBeTruthy());expect(ui.getByLabelText('相手の曲にいいねを取り消す')).toBeTruthy();
 await fireEvent.press(ui.getAllByText('いいねの処理を再試行').at(-1)!);
 await waitFor(()=>expect(ui.getByLabelText('相手の曲にいいね')).toBeTruthy());
 expect(svc.unlike.mock.calls).toEqual([['like-1'],['like-1']]);expect(ui.getAllByText('いいね あと2回')).toBeTruthy();
});
test('empty friends list is explicit, and refresh brings in a match from the other user', async () => {
 const svc=service();svc.load.mockResolvedValue(peers);
 const ui=await open(svc);await fireEvent.press(await ui.findByRole('tab',{name:'投稿'}));await waitFor(()=>expect(ui.getByText('いいね あと3回')).toBeTruthy());
 await fireEvent.press(ui.getByRole('tab',{name:'プロフィール'}));expect(ui.getByText('まだ友達はいません。相互にいいねすると友達になります。')).toBeTruthy();
 svc.load.mockResolvedValue(social);
 await act(async () => { ui.getByTestId('screen-scroll').props.refreshControl.props.onRefresh(); });
 await waitFor(()=>expect(ui.getByText('友達（1人）')).toBeTruthy());expect(ui.getByText('相手')).toBeTruthy();
});
test('social RPC uses post and like IDs only and refuses invalid social responses', async () => {
 const rpc=jest.fn().mockResolvedValue({data:social,error:null});const svc=createPostsService({rpc} as unknown as SupabaseClient);
 expect(await svc.like('post-id')).toEqual(social);expect(rpc).toHaveBeenLastCalledWith('send_post_like',{p_post_id:'post-id'});
 await svc.unlike('like-id');expect(rpc).toHaveBeenLastCalledWith('cancel_post_like',{p_like_id:'like-id'});
 rpc.mockResolvedValueOnce({data:null,error:{code:'23514'}});await expect(svc.like('post-id')).rejects.toThrow('今日のいいねは使い切りました');
 rpc.mockResolvedValueOnce({data:{...social,remaining_likes:4},error:null});await expect(svc.load()).rejects.toThrow('投稿データ');
 rpc.mockResolvedValueOnce({data:{...social,friends:[{user_id:'unknown'}]},error:null});await expect(svc.load()).rejects.toThrow('投稿データ');
});

test('main tabs separate the own record from the wall and profile', async () => {
  const svc = service();
  svc.load.mockResolvedValue({...peers, posts: [...posted.posts, {...peerPost, id: 'peer-post'}]});
  const ui = await open(svc);
  expect(await ui.findByLabelText('自分の曲の詳細')).toBeTruthy();
  expect(ui.queryByLabelText('相手の曲の詳細')).toBeNull();
  await fireEvent.press(ui.getByRole('tab', {name: '投稿'}));
  expect(ui.getByLabelText('相手の曲の詳細')).toBeTruthy();
  expect(ui.queryByLabelText('自分の曲の詳細')).toBeNull();
  await fireEvent.press(ui.getByRole('tab', {name: 'プロフィール'}));
  expect(ui.queryByText('今日の投稿')).toBeNull();
  expect(ui.getByLabelText('プロフィールメニューを開く')).toBeTruthy();
});

test('60-second refresh preserves content and navigation while waiting and discards an old page response', async () => {
 jest.useFakeTimers();
 const oldState = AppState.currentState;
 AppState.currentState = 'active';
 try {
   const svc = service();
   const ui = await open(svc);
   let finish!: (data: TodayFeed) => void;
   svc.load.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; })).mockResolvedValue(social);
   await act(async () => { jest.advanceTimersByTime(60000); });
   expect(svc.load).toHaveBeenCalledTimes(2);
   expect(ui.getByText('曲を選ぶ')).toBeTruthy();
   expect(ui.queryByLabelText('通信中')).toBeNull();
   await fireEvent.press(ui.getByRole('tab', {name: 'プロフィール'}));
   await waitFor(() => expect(ui.getByText('友達（1人）')).toBeTruthy());
   await act(async () => { finish(empty); });
   expect(ui.getByText('友達（1人）')).toBeTruthy();
 } finally { AppState.currentState = oldState; jest.useRealTimers(); }
});
