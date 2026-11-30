import { useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button } from '../components/ui';
import { colors, styles } from '../theme';
import { STUDENT_EMAIL_DOMAIN } from '../auth/student-email';
import type { createStudentAuth } from '../auth/auth-service';

type Auth = ReturnType<typeof createStudentAuth>;
export function RegistrationScreen({ auth, onVerified }: { auth: Auth; onVerified: () => void }) {
  const [local, setLocal] = useState('');
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [signup, setSignup] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const pending = useRef(false);
  async function submit() {
    if (pending.current) return;
    pending.current = true; setBusy(true); setError(''); setNotice('');
    try {
      if (signup && password !== confirmation) throw new Error('確認用パスワードが一致していません。');
      const result = await (signup ? auth.signUp(local, password) : auth.signIn(local, password));
      setPassword(''); setConfirmation('');
      if (result.status === 'authenticated') onVerified();
      else setNotice('登録手続きを受け付けました。メール確認が必要な設定のため、まだログインは完了していません。');
    } catch (cause) { setError(cause instanceof Error ? cause.message : '通信を確認して再試行してください。'); }
    finally { pending.current = false; setBusy(false); }
  }
  return <SafeAreaView style={styles.root}><KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.content, { flexGrow: 1, justifyContent: 'center' }]}>
      <Text style={styles.brand}>OIC music</Text>
      <Text style={styles.title}>{signup ? 'アカウント登録' : 'ログイン'}</Text>
      <Text style={styles.text}>立命館大学の学生用メールと、このアプリ専用のパスワードを入力してください。</Text>
      <View style={localStyles.emailRow}>
        <TextInput accessibilityLabel="大学メールの@より前" value={local} onChangeText={setLocal} editable={!busy}
          autoCapitalize="none" autoCorrect={false} keyboardType="email-address" textContentType="username"
          placeholder="ユーザーID" maxLength={64} style={localStyles.localInput} />
        <Text selectable style={localStyles.domain}>@{STUDENT_EMAIL_DOMAIN}</Text>
      </View>
      <TextInput accessibilityLabel="パスワード" value={password} onChangeText={setPassword} editable={!busy}
        secureTextEntry autoCapitalize="none" autoCorrect={false} textContentType={signup ? 'newPassword' : 'password'}
        autoComplete={signup ? 'new-password' : 'current-password'} placeholder={signup ? 'パスワード（8文字以上）' : 'パスワード'} style={localStyles.passwordInput} />
      {signup && <TextInput accessibilityLabel="確認用パスワード" value={confirmation} onChangeText={setConfirmation} editable={!busy}
        secureTextEntry autoCapitalize="none" autoCorrect={false} textContentType="newPassword" autoComplete="new-password"
        placeholder="パスワードをもう一度入力" style={localStyles.passwordInput} />}
      <Button label={signup ? '登録する' : 'ログインする'} disabled={busy || !local.trim() || !password || (signup && !confirmation)} onPress={() => { void submit(); }} />
      <Button secondary label={signup ? '登録済みの方はログイン' : '初めての方はアカウント登録'} disabled={busy} onPress={() => {
        setSignup(!signup); setPassword(''); setConfirmation(''); setError(''); setNotice('');
      }} />
      {busy && <ActivityIndicator accessibilityLabel="認証を処理中" color={colors.wine} />}
      {!!notice && <Text accessibilityRole="alert" style={styles.noticeText}>{notice}</Text>}
      {!!error && <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.noticeText}>{error}</Text>}
    </ScrollView>
  </KeyboardAvoidingView></SafeAreaView>;
}
const localStyles = StyleSheet.create({
  emailRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', borderColor: colors.line, borderWidth: 1, borderRadius: 16, padding: 12, gap: 4, backgroundColor: colors.paper },
  localInput: { flexGrow: 1, flexShrink: 1, minWidth: 100, minHeight: 44, fontSize: 17, color: colors.ink },
  domain: { fontSize: 15, color: colors.muted },
  passwordInput: { minHeight: 56, borderColor: colors.line, borderWidth: 1, borderRadius: 16, padding: 12, fontSize: 17, color: colors.ink, backgroundColor: colors.paper },
});
