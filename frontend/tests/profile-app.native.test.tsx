import {fireEvent,render,waitFor} from '@testing-library/react-native';
import {SafeAreaProvider} from 'react-native-safe-area-context';
import {RegistrationApp} from '../src/auth/registration-app';
import {getAuthClient} from '../src/auth/supabase';
jest.mock('../src/auth/supabase',()=>({getAuthClient:jest.fn()}));
jest.mock('../src/components/glass-footer',()=>({GlassFooter:({onNavigate}:{onNavigate:(s:string)=>void})=>{
 const {Text}=require('react-native');return <Text onPress={()=>onNavigate('profile')}>プロフィールへ</Text>;
}}));
const saved={id:'profile-fixture',display_name:'Ren',faculty:null,study_year:3};
function setup(initial: typeof saved | null) {
 let callback: (event:string,session:unknown)=>void=()=>{};
 const session={user:{id:'auth-fixture',email:'fixture@ed.ritsumei.ac.jp'}};
 const client={auth:{getSession:jest.fn().mockResolvedValue({data:{session},error:null}),
  onAuthStateChange:jest.fn(fn=>{callback=fn;return {data:{subscription:{unsubscribe:jest.fn()}}}}),
  signOut:jest.fn(async()=>{callback('SIGNED_OUT',null);return {error:null}})},rpc:jest.fn().mockResolvedValue({data:initial,error:null})};
 jest.mocked(getAuthClient).mockReturnValue(client as unknown as ReturnType<typeof getAuthClient>);return client;
}
test('restored session loads saved profile and logout returns to signup',async()=>{
 const client=setup(saved);const s=await render(<SafeAreaProvider><RegistrationApp/></SafeAreaProvider>);
 await waitFor(()=>expect(s.getByText('プロフィールへ')).toBeTruthy());await fireEvent.press(s.getByText('プロフィールへ'));expect(s.getByText('Ren')).toBeTruthy();expect(s.getByText('3回生')).toBeTruthy();expect(client.rpc).toHaveBeenCalledWith('get_my_profile');
 expect(s.queryByText('プロフィールを編集')).toBeNull();expect(s.queryByText('ログアウト')).toBeNull();
 await fireEvent.press(s.getByLabelText('プロフィールメニューを開く'));
 expect(s.getByText('プロフィールを編集')).toBeTruthy();expect(s.getByText('ログアウト')).toBeTruthy();
 await fireEvent.press(s.getByText('閉じる'));expect(s.queryByText('ログアウト')).toBeNull();
 await fireEvent.press(s.getByLabelText('プロフィールメニューを開く'));
 await fireEvent.press(s.getByText('ログアウト'));await waitFor(()=>expect(s.getByText('アカウント登録')).toBeTruthy());
});
test('first login shows setup, saves to API, and displays returned profile',async()=>{
 const client=setup(null);const s=await render(<SafeAreaProvider><RegistrationApp/></SafeAreaProvider>);
 await waitFor(()=>expect(s.getByText('プロフィールを登録')).toBeTruthy());
 client.rpc.mockResolvedValue({data:saved,error:null});await fireEvent.changeText(s.getByLabelText('名前'),'Ren');await fireEvent.press(s.getByText('3回生'));await fireEvent.press(s.getByText('プロフィールを保存'));
 await waitFor(()=>expect(s.getByText('プロフィールへ')).toBeTruthy());await fireEvent.press(s.getByText('プロフィールへ'));expect(s.queryByText('プロフィールを編集')).toBeNull();await fireEvent.press(s.getByLabelText('プロフィールメニューを開く'));expect(s.getByText('プロフィールを編集')).toBeTruthy();expect(client.rpc).toHaveBeenCalledWith('save_my_profile',{p_display_name:'Ren',p_study_year:3});
 await fireEvent.press(s.getByText('プロフィールを編集'));await waitFor(()=>expect(s.getByText('プロフィールを保存')).toBeTruthy());expect(s.queryByText('プロフィールメニュー')).toBeNull();
});
test('load failure requires retry instead of overwriting existing profile',async()=>{
 const client=setup(saved);client.rpc.mockResolvedValueOnce({data:null,error:{message:'offline'}});
 const s=await render(<SafeAreaProvider><RegistrationApp/></SafeAreaProvider>);
 await waitFor(()=>expect(s.getByText('再試行')).toBeTruthy());expect(s.queryByText('プロフィールを登録')).toBeNull();
 await fireEvent.press(s.getByText('再試行'));await waitFor(()=>expect(s.getByText('プロフィールへ')).toBeTruthy());await fireEvent.press(s.getByText('プロフィールへ'));expect(s.getByText('Ren')).toBeTruthy();
});

test('legacy profile with no year must select a valid year before continuing',async()=>{
 const old={...saved,study_year:null};setup(old as unknown as typeof saved);
 const s=await render(<SafeAreaProvider><RegistrationApp/></SafeAreaProvider>);
 await waitFor(()=>expect(s.getByText('回生（必須）')).toBeTruthy());expect(s.getByLabelText('名前').props.value).toBe('Ren');
 expect(s.queryByText('プロフィールを登録しました。投稿やマッチングは接続準備中です。')).toBeNull();
});
