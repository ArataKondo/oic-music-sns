import {fireEvent,render,waitFor} from '@testing-library/react-native';
import {ProfileSetup} from '../src/screens/profile-setup';
import {createProfileService} from '../src/auth/profile-service';
import type {SupabaseClient} from '@supabase/supabase-js';
const fixture={id:'fixture',display_name:'Aoi',faculty:null,study_year:2};
test('profile save failure stays in form and retry succeeds',async()=>{
 const save=jest.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(fixture),done=jest.fn();
 const s=await render(<ProfileSetup initial={null} save={save} onSaved={done}/>);
 await fireEvent.changeText(s.getByLabelText('名前'),'Aoi');await fireEvent.press(s.getByText('2回生'));await fireEvent.press(s.getByText('プロフィールを保存'));
 await waitFor(()=>expect(s.getByText(/保存できませんでした/)).toBeTruthy());expect(done).not.toHaveBeenCalled();
 await fireEvent.press(s.getByText('プロフィールを保存'));await waitFor(()=>expect(done).toHaveBeenCalledWith(fixture));expect(save).toHaveBeenLastCalledWith('Aoi',2);
});
test('profile editing retains saved selections',async()=>{
 const save=jest.fn().mockResolvedValue(fixture), done=jest.fn();
 const s=await render(<ProfileSetup initial={fixture} save={save} onSaved={done}/>);
 expect(s.getByLabelText('名前').props.value).toBe('Aoi');expect(s.getByText('2回生 ✓')).toBeTruthy();
 await fireEvent.press(s.getByText('プロフィールを保存'));await waitFor(()=>expect(done).toHaveBeenCalled());
});
test('profile API handles absent profile, validation and server failure',async()=>{
 const rpc=jest.fn().mockResolvedValue({data:null,error:null});const service=createProfileService({rpc} as unknown as SupabaseClient);
 await expect(service.load()).resolves.toBeNull();
 await expect(service.save('　 ',2)).rejects.toThrow();await expect(service.save('名前',null)).rejects.toThrow();await expect(service.save('名前',5)).rejects.toThrow();await expect(service.save('名'.repeat(41),1)).rejects.toThrow();await expect(service.save('Aoi',9)).rejects.toThrow();expect(rpc).toHaveBeenCalledTimes(1);
 rpc.mockResolvedValueOnce({data:fixture,error:null});await expect(service.save('Aoi',2)).resolves.toEqual(fixture);
 expect(rpc).toHaveBeenLastCalledWith('save_my_profile',{p_display_name:'Aoi',p_study_year:2});
 rpc.mockResolvedValueOnce({data:null,error:{message:'private details'}});await expect(service.load()).rejects.toThrow('接続');
});

test('requires a name and 1–4 year selection, with no unset option',async()=>{
 const save=jest.fn().mockResolvedValue(fixture);
 const s=await render(<ProfileSetup initial={null} save={save} onSaved={jest.fn()}/>);
 expect(s.queryByText('未設定')).toBeNull();expect(s.queryByText('5回生')).toBeNull();expect(s.queryByText('6回生')).toBeNull();
 await fireEvent.changeText(s.getByLabelText('名前'),'好きな名前');await fireEvent.press(s.getByText('プロフィールを保存'));expect(save).not.toHaveBeenCalled();
 await fireEvent.press(s.getByText('4回生'));await fireEvent.press(s.getByText('プロフィールを保存'));
 await waitFor(()=>expect(save).toHaveBeenCalledWith('好きな名前',4));
});
test('accepts a trimmed Japanese name with emoji, rejects blank and multiline names',async()=>{
 const result={...fixture,display_name:'音楽🎵',study_year:4};const rpc=jest.fn().mockResolvedValue({data:result,error:null});const service=createProfileService({rpc} as unknown as SupabaseClient);
 await expect(service.save('  音楽🎵  ',4)).resolves.toEqual(result);expect(rpc).toHaveBeenCalledWith('save_my_profile',{p_display_name:'音楽🎵',p_study_year:4});
 await expect(service.save('名\n前',1)).rejects.toThrow('改行');
});
