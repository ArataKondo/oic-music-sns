import { useRef, useState } from 'react';
import { ScrollView, Text, TextInput, View } from 'react-native';
import { Button } from '../components/ui';
import { colors, styles } from '../theme';
import { displayName, validStudyYear, type Profile } from '../auth/profile-service';
export function ProfileSetup({ initial, save, onSaved, onCancel }: {
  initial: Profile | null; save: (name: string, year: number | null) => Promise<Profile>;
  onSaved: (p: Profile) => void; onCancel?: () => void;
}) {
  const [name, setName] = useState(initial?.display_name ?? '');
  const [year, setYear] = useState<number | null>(initial && validStudyYear(initial.study_year) ? initial.study_year : null);
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const pending = useRef(false);
  return <ScrollView contentContainerStyle={[styles.content, { flexGrow: 1, justifyContent: 'center' }]}>
    <Text style={styles.brand}>OIC music</Text><Text style={styles.title}>{initial ? 'プロフィールを編集' : 'プロフィールを登録'}</Text>
    <Text style={styles.text}>好きな名前を入力してください。同じ名前の人がいても登録できます。</Text>
    <TextInput accessibilityLabel="名前" value={name} onChangeText={setName} editable={!busy}
      placeholder="名前（1〜40文字）" maxLength={80} autoCorrect={false}
      style={{ minHeight: 56, borderColor: colors.line, borderWidth: 1, borderRadius: 16, padding: 12, fontSize: 17, color: colors.ink, backgroundColor: colors.paper }} />

    <Text style={styles.heading}>回生（必須）</Text>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {[1, 2, 3, 4].map(value => <Button key={value} label={`${value}回生${year === value ? ' ✓' : ''}`} secondary={year !== value} disabled={busy} onPress={() => setYear(value)} />)}
    </View>
    {!!error && <Text accessibilityRole="alert" style={styles.noticeText}>{error}</Text>}
    <Button label={busy ? '保存中…' : 'プロフィールを保存'} disabled={busy || !name.trim() || !validStudyYear(year)} onPress={() => {
      if (pending.current) return;
      try { displayName(name); } catch (cause) { setError((cause as Error).message); return; }
      pending.current = true; setBusy(true); setError('');
      void save(name, year).then(onSaved).catch(() => setError('保存できませんでした。接続を確認して再試行してください。')).finally(() => { pending.current = false; setBusy(false); });
    }} />
    {onCancel && <Button secondary label="戻る" disabled={busy} onPress={onCancel} />}
  </ScrollView>;
}
