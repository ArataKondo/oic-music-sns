import type { SupabaseClient } from '@supabase/supabase-js';
import { isStudentEmail, studentEmail } from './student-email';

export function validatePassword(password: string) {
  if (password.length < 8) throw new Error('パスワードは8文字以上で入力してください。');
  return password;
}
export function createStudentAuth(client: SupabaseClient) {
  async function authenticate(localPart: string, password: string, signup: boolean) {
    const email = studentEmail(localPart);
    if (signup) validatePassword(password);
    else if (!password) throw new Error('パスワードを入力してください。');
    const credentials = { email, password };
    const { data, error } = signup
      ? await client.auth.signUp(credentials)
      : await client.auth.signInWithPassword(credentials);
    if (error) {
      if (error.status === 429 || error.code?.includes('rate_limit')) throw new Error('操作回数が上限に達しました。しばらく待ってからお試しください。');
      if (error.code === 'user_already_exists') throw new Error('登録済みのメールアドレスです。ログインしてください。');
      if (error.code === 'weak_password') throw new Error('別のパスワードを設定してください。');
      if (error.code === 'email_not_confirmed') throw new Error('メールアドレスの確認が必要です。現在は送信設定を準備中です。');
      throw new Error(signup ? '登録できませんでした。入力内容と接続を確認して再試行してください。' : 'ログインできませんでした。メールアドレスとパスワードを確認してください。');
    }
    if (!data.session) {
      if (signup && data.user) return { status: 'confirmation_required' as const };
      throw new Error('ログインできませんでした。もう一度お試しください。');
    }
    if (!data.user || !isStudentEmail(data.user.email)) {
      await client.auth.signOut({ scope: 'local' });
      throw new Error('立命館大学の学生用メールアドレスを確認してください。');
    }
    return { status: 'authenticated' as const, session: data.session };
  }
  return {
    signUp: (localPart: string, password: string) => authenticate(localPart, password, true),
    signIn: (localPart: string, password: string) => authenticate(localPart, password, false),
  };
}
