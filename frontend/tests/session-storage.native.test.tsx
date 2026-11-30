import * as SecureStore from 'expo-secure-store';
import {sessionStorage} from '../src/auth/session-storage';
const values=new Map<string,string>();
beforeEach(()=>{
 values.clear();jest.mocked(SecureStore.getItemAsync).mockImplementation(async key=>values.get(key)??null);
 jest.mocked(SecureStore.setItemAsync).mockImplementation(async(key,value)=>{values.set(key,value)});
 jest.mocked(SecureStore.deleteItemAsync).mockImplementation(async key=>{values.delete(key)});
});
test('large unicode sessions survive reload, replacement and logout',async()=>{
 const value=JSON.stringify({token:'fixture',name:'音楽'.repeat(3000)});
 await sessionStorage.setItem('session',value);expect(await sessionStorage.getItem('session')).toBe(value);
 expect([...values.values()].every(v=>Buffer.byteLength(v,'utf8')<2048)).toBe(true);
 await sessionStorage.setItem('session','replacement');expect(await sessionStorage.getItem('session')).toBe('replacement');expect(values.size).toBe(2);
 await sessionStorage.removeItem('session');expect(await sessionStorage.getItem('session')).toBeNull();expect(values.size).toBe(0);
});
test('failed replacement preserves previous login',async()=>{
 await sessionStorage.setItem('session','previous');
 jest.mocked(SecureStore.setItemAsync).mockRejectedValueOnce(new Error('storage unavailable'));
 await expect(sessionStorage.setItem('session','replacement')).rejects.toThrow();expect(await sessionStorage.getItem('session')).toBe('previous');
});
