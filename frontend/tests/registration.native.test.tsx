import {fireEvent,render,waitFor} from '@testing-library/react-native';
import {SafeAreaProvider} from 'react-native-safe-area-context';
import {RegistrationScreen} from '../src/screens/registration';
async function setup(){
 const auth={signUp:jest.fn().mockResolvedValue({status:'authenticated'}),signIn:jest.fn().mockResolvedValue({status:'authenticated'})};const verified=jest.fn();
 const screen=await render(<SafeAreaProvider><RegistrationScreen auth={auth} onVerified={verified}/></SafeAreaProvider>);
 await fireEvent.changeText(screen.getByLabelText('大学メールの@より前'),'ab123456');return {...screen,auth,verified};
}
test('signup confirms password and succeeds',async()=>{
 const s=await setup();expect(s.getByText('@ed.ritsumei.ac.jp')).toBeTruthy();expect(s.getByLabelText('パスワード').props.secureTextEntry).toBe(true);
 await fireEvent.changeText(s.getByLabelText('パスワード'),'fixture-pass');await fireEvent.changeText(s.getByLabelText('確認用パスワード'),'different');await fireEvent.press(s.getByText('登録する'));
 await waitFor(()=>expect(s.getByText('確認用パスワードが一致していません。')).toBeTruthy());expect(s.auth.signUp).not.toHaveBeenCalled();
 await fireEvent.changeText(s.getByLabelText('確認用パスワード'),'fixture-pass');await fireEvent.press(s.getByText('登録する'));
 await waitFor(()=>expect(s.verified).toHaveBeenCalledTimes(1));expect(s.auth.signUp).toHaveBeenCalledWith('ab123456','fixture-pass');
});
test('login error allows retry',async()=>{
 const s=await setup();await fireEvent.press(s.getByText('登録済みの方はログイン'));expect(s.queryByLabelText('確認用パスワード')).toBeNull();
 s.auth.signIn.mockRejectedValueOnce(new Error('ログインできませんでした。'));await fireEvent.changeText(s.getByLabelText('パスワード'),'fixture-pass');await fireEvent.press(s.getByText('ログインする'));
 await waitFor(()=>expect(s.getByText('ログインできませんでした。')).toBeTruthy());expect(s.verified).not.toHaveBeenCalled();
 await fireEvent.press(s.getByText('ログインする'));await waitFor(()=>expect(s.verified).toHaveBeenCalledTimes(1));
});
test('pending email confirmation is not success',async()=>{
 const s=await setup();s.auth.signUp.mockResolvedValueOnce({status:'confirmation_required'});await fireEvent.changeText(s.getByLabelText('パスワード'),'fixture-pass');await fireEvent.changeText(s.getByLabelText('確認用パスワード'),'fixture-pass');await fireEvent.press(s.getByText('登録する'));
 await waitFor(()=>expect(s.getByText(/登録手続きを受け付けました/)).toBeTruthy());expect(s.verified).not.toHaveBeenCalled();
});
