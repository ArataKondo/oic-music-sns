import type { SupabaseClient } from '@supabase/supabase-js';
import { createStudentAuth } from '../src/auth/auth-service';
function setup() {
 const response = {error:null,data:{session:{access_token:'fixture'},user:{email:'ab123456@ed.ritsumei.ac.jp'}}};
 const signUp=jest.fn().mockResolvedValue(response), signInWithPassword=jest.fn().mockResolvedValue(response), signOut=jest.fn();
 return {auth:createStudentAuth({auth:{signUp,signInWithPassword,signOut}} as unknown as SupabaseClient),signUp,signInWithPassword,signOut};
}
test('signup restricts domain and password before sending, then registers',async()=>{
 const s=setup();
 await expect(s.auth.signUp('x@gmail.com','fixture-pass')).rejects.toThrow();
 await expect(s.auth.signUp('ab123456','short')).rejects.toThrow('8文字');
 expect(s.signUp).not.toHaveBeenCalled();
 await expect(s.auth.signUp('AB123456','fixture-pass')).resolves.toMatchObject({status:'authenticated'});
 expect(s.signUp).toHaveBeenCalledWith({email:'ab123456@ed.ritsumei.ac.jp',password:'fixture-pass'});
});
test('pending confirmation never reports login success',async()=>{
 const s=setup();s.signUp.mockResolvedValue({error:null,data:{session:null,user:{id:'fixture'}}});
 await expect(s.auth.signUp('ab123456','fixture-pass')).resolves.toEqual({status:'confirmation_required'});
});
test('login uses password and handles incorrect credentials',async()=>{
 const s=setup();await expect(s.auth.signIn('ab123456','oldpass')).resolves.toMatchObject({status:'authenticated'});
 expect(s.signInWithPassword).toHaveBeenCalledWith({email:'ab123456@ed.ritsumei.ac.jp',password:'oldpass'});
 s.signInWithPassword.mockResolvedValue({error:{code:'invalid_credentials',message:'internal'},data:{}});
 await expect(s.auth.signIn('ab123456','wrong')).rejects.toThrow('メールアドレスとパスワード');
});
test('rejects nonstudent sessions',async()=>{
 const s=setup();s.signUp.mockResolvedValue({error:null,data:{session:{access_token:'fixture'},user:{email:'x@gmail.com'}}});
 await expect(s.auth.signUp('ab123456','fixture-pass')).rejects.toThrow('学生用');
 expect(s.signOut).toHaveBeenCalledWith({scope:'local'});
});
