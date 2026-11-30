import { Alert } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { PostsApp } from '../src/screens/posts-app';
import { createConversationService } from '../src/services/conversation-service';
import type { Conversation } from '../src/services/conversation-service';
import type { PostsService, TodayFeed } from '../src/services/posts-service';
import type { SupabaseClient } from '@supabase/supabase-js';
const profile={id:'me',display_name:'自分',faculty:null,study_year:2};
const track={id:'track-1',title:'回答テスト曲',artist:'Artist',artwork_url:null};
const own={id:'post-1',author_id:'me',display_name:'自分',study_year:2,created_at:'2026-11-04T00:00:00Z',track:{...track,title:'今日の投稿曲'}};
const feed:TodayFeed={day:'2026-11-04',remaining_posts:0,posts:[own],remaining_likes:0,likes:[],friends:[{match_id:'match',user_id:'peer',display_name:'友達',study_year:3}]};
const empty:Conversation={match_id:'match',my_id:'me',peer:{user_id:'peer',display_name:'友達',study_year:3},questions:[{id:'morning',body:'朝に聴きたい曲は？'}],exchanges:[]};
const incoming:Conversation={...empty,exchanges:[{id:'question-1',sender_id:'peer',recipient_id:'me',question_id:'morning',question:'朝に聴きたい曲は？',sent_at:'2026-11-04T00:00:00Z',answered_at:null,answer:null}]};
const answered:Conversation={...incoming,exchanges:[{...incoming.exchanges[0]!,answer:track,answered_at:'2026-11-04T01:00:00Z'}]};
function service(data=empty) {
 const load = jest.fn().mockResolvedValue(data);
 return {load:jest.fn().mockResolvedValue(feed),searchTracks:jest.fn().mockResolvedValue([track]),tracks:jest.fn().mockResolvedValue([track]),post:jest.fn(),like:jest.fn(),unlike:jest.fn(),
 conversation:{load,send:jest.fn(),answer:jest.fn().mockImplementation(async () => { load.mockResolvedValue(answered); return answered; })}};
}
async function open(svc:PostsService){
 const ui=await render(<PostsApp profile={profile} service={svc} onEdit={jest.fn()} logout={null}/>);
 await waitFor(()=>expect(ui.getByText('投稿済み')).toBeTruthy());await fireEvent.press(ui.getByRole('tab',{name:'プロフィール'}));
 await fireEvent.press(ui.getByText('友達との交流を開く'));return ui;
}
async function swipeBack(ui: Awaited<ReturnType<typeof open>>, dx = 65, dy = 2) {
 const area = ui.getByTestId('exchange-gesture-area');
 const event = (x: number, y: number) => ({nativeEvent:{pageX:x, pageY:y, touches:[{}]}});
 await act(async () => {
   area.props.onStartShouldSetResponderCapture(event(50, 200));
   if (area.props.onMoveShouldSetResponderCapture(event(50 + dx, 200 + dy))) {
     area.props.onResponderRelease(event(50 + dx, 200 + dy));
   }
 });
}
afterEach(()=>jest.restoreAllMocks());
test('opens real conversation and sends a template once, showing returned outgoing question',async()=>{
 const svc=service();const sent = {...empty,exchanges:[{...incoming.exchanges[0]!,sender_id:'me',recipient_id:'peer'}]};
 svc.conversation.send.mockImplementation(async () => { svc.conversation.load.mockResolvedValue(sent); return sent; });
 const ui=await open(svc);await waitFor(()=>expect(ui.getByText('定型質問を送る')).toBeTruthy());
 expect(svc.conversation.load).toHaveBeenCalledWith('match');
 expect(ui.queryByText('朝に聴きたい曲は？')).toBeNull();
 expect(ui.queryByText('友達一覧に戻る')).toBeNull();
 await fireEvent.press(ui.getByText('定型質問を送る'));
 await fireEvent.press(ui.getByText('朝に聴きたい曲は？'));await waitFor(()=>expect(ui.getByText('回答待ち')).toBeTruthy());
 expect(svc.conversation.send).toHaveBeenCalledWith('match','morning');expect(ui.queryByText('曲で回答する')).toBeNull();
 await swipeBack(ui);await swipeBack(ui);expect(ui.getByText('友達（1人）')).toBeTruthy();
});
test('answer selection cancels back to conversation and confirms without spending daily slots',async()=>{
 const svc=service(incoming);const ui=await open(svc);await fireEvent.press(await ui.findByRole('button',{name:'質問と回答'}));await waitFor(()=>expect(ui.getByText('曲で回答する')).toBeTruthy());
 await fireEvent.press(ui.getByText('曲で回答する'));expect(ui.queryByLabelText('回答テスト曲・Artist')).toBeNull();
 expect(svc.tracks).not.toHaveBeenCalled();
 await fireEvent.changeText(ui.getByLabelText('曲名・アーティスト名を検索'),'回答テスト曲');
 await fireEvent.press(ui.getByText('iTunesで検索'));
 await ui.findByLabelText('回答テスト曲・Artist');
 expect(ui.getByText('友達への回答')).toBeTruthy();expect(ui.queryByText('今日の曲')).toBeNull();
 await fireEvent.press(ui.getByRole('button',{name:'前の画面に戻る'}));expect(ui.getByText('友達との交流')).toBeTruthy();expect(svc.conversation.answer).not.toHaveBeenCalled();
 await fireEvent.press(ui.getByText('曲で回答する'));expect(ui.queryByLabelText('回答テスト曲・Artist')).toBeNull();
 expect(svc.tracks).not.toHaveBeenCalled();
 await fireEvent.changeText(ui.getByLabelText('曲名・アーティスト名を検索'),'回答テスト曲');
 await fireEvent.press(ui.getByText('iTunesで検索'));
 await ui.findByLabelText('回答テスト曲・Artist');
 await fireEvent.press(ui.getByLabelText('回答テスト曲・Artist'));
 jest.spyOn(Alert,'alert').mockImplementation((_t,_b,buttons)=>buttons?.find(b=>b.text==='回答する')?.onPress?.());
 await fireEvent.press(ui.getByText('この曲で回答'));await waitFor(()=>expect(ui.getByText('回答曲')).toBeTruthy());
 expect(ui.getByText('回答テスト曲')).toBeTruthy();expect(svc.conversation.answer).toHaveBeenCalledWith('question-1','track-1');
 expect(svc.post).not.toHaveBeenCalled();expect(svc.like).not.toHaveBeenCalled();
 await swipeBack(ui);await swipeBack(ui);
 expect(ui.getByText('友達との交流を開く')).toBeTruthy();
 await fireEvent.press(ui.getByRole('tab',{name:'ホーム'}));expect(ui.getByText('今日の投稿曲')).toBeTruthy();
});
test('failed answer keeps the selection and retry returns to conversation only after save',async()=>{
 const svc=service(incoming);svc.conversation.answer.mockRejectedValueOnce(new Error('回答の通信失敗'));
 const ui=await open(svc);await fireEvent.press(await ui.findByRole('button',{name:'質問と回答'}));await waitFor(()=>expect(ui.getByText('曲で回答する')).toBeTruthy());
 await fireEvent.press(ui.getByText('曲で回答する'));expect(ui.queryByLabelText('回答テスト曲・Artist')).toBeNull();
 expect(svc.tracks).not.toHaveBeenCalled();
 await fireEvent.changeText(ui.getByLabelText('曲名・アーティスト名を検索'),'回答テスト曲');
 await fireEvent.press(ui.getByText('iTunesで検索'));
 await ui.findByLabelText('回答テスト曲・Artist');
 await fireEvent.press(ui.getByLabelText('回答テスト曲・Artist'));
 jest.spyOn(Alert,'alert').mockImplementation((_t,_b,buttons)=>buttons?.find(b=>b.text==='回答する')?.onPress?.());
 await fireEvent.press(ui.getByText('この曲で回答'));await waitFor(()=>expect(ui.getByText('回答の通信失敗')).toBeTruthy());
 expect(ui.getByText('この曲で回答')).toBeTruthy();
 await fireEvent.press(ui.getByText('交流の処理を再試行'));await waitFor(()=>expect(ui.getByText('回答曲')).toBeTruthy());
 expect(svc.conversation.answer.mock.calls).toEqual([['question-1','track-1'],['question-1','track-1']]);
});
test('load error does not fabricate empty conversation and refresh displays received answer',async()=>{
 const svc=service();svc.conversation.load.mockRejectedValueOnce(new Error('読込失敗')).mockResolvedValue(answered);
 const ui=await open(svc);await waitFor(()=>expect(ui.getByText('読込失敗')).toBeTruthy());
 expect(ui.queryByText('定型質問を送る')).toBeNull();
 await act(async () => { ui.getByTestId('screen-scroll').props.refreshControl.props.onRefresh(); });await fireEvent.press(await ui.findByRole('button',{name:'質問と回答'}));await waitFor(()=>expect(ui.getByText('回答曲')).toBeTruthy());
 expect(ui.getByText('回答テスト曲')).toBeTruthy();
});
test('empty catalog during answer shows preparation state and can return without saving',async()=>{
 const svc=service(incoming);svc.tracks.mockResolvedValue([]);const ui=await open(svc);
 await fireEvent.press(await ui.findByRole('button',{name:'質問と回答'}));await waitFor(()=>expect(ui.getByText('曲で回答する')).toBeTruthy());await fireEvent.press(ui.getByText('曲で回答する'));
 await waitFor(()=>expect(ui.getByText('曲名・アーティスト名で検索してください。結果がない場合は検索語を変えてください。')).toBeTruthy());
 await fireEvent.press(ui.getByRole('button',{name:'前の画面に戻る'}));expect(ui.getByText('友達との交流')).toBeTruthy();expect(svc.conversation.answer).not.toHaveBeenCalled();
});
test('service sends only IDs and rejects malformed, unrelated and conflicting responses',async()=>{
 const rpc=jest.fn().mockResolvedValue({data:empty,error:null});const svc=createConversationService({rpc} as unknown as SupabaseClient);
 await svc.load('match');expect(rpc).toHaveBeenLastCalledWith('get_conversation',{p_match_id:'match'});
 await svc.send('match','morning');expect(rpc).toHaveBeenLastCalledWith('send_question',{p_match_id:'match',p_question_id:'morning'});
 rpc.mockResolvedValueOnce({data:answered,error:null});await svc.answer('question-1','track-1');expect(rpc).toHaveBeenLastCalledWith('answer_question',{p_exchange_id:'question-1',p_track_id:'track-1'});
 rpc.mockResolvedValueOnce({data:null,error:{code:'23505'}});await expect(svc.answer('question-1','other')).rejects.toThrow('回答済み');
 rpc.mockResolvedValueOnce({data:{...empty,match_id:'other'},error:null});await expect(svc.load('match')).rejects.toThrow('交流データ');
 rpc.mockResolvedValueOnce({data:{...answered,exchanges:[{...answered.exchanges[0],recipient_id:'outsider'}]},error:null});await expect(svc.load('match')).rejects.toThrow('交流データ');
});

test('short and downward gestures keep the question list open', async () => {
 const ui = await open(service());
 await fireEvent.press(await ui.findByRole('button',{name:'定型質問を送る'}));
 await swipeBack(ui,18); await swipeBack(ui,-65); await swipeBack(ui,2,-65);
 expect(ui.getByText('定型質問の一覧')).toBeTruthy();
 await swipeBack(ui);
 expect(ui.getByRole('button',{name:'質問と回答'})).toBeTruthy();
});
