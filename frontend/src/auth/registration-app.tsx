import { ScreenTransition } from '../components/screen-transition';
import { useEffect, useMemo, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { ActivityIndicator, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button } from '../components/ui';
import { styles } from '../theme';
import { getAuthClient } from './supabase';
import { createStudentAuth } from './auth-service';
import { createProfileService, validStudyYear, type Profile } from './profile-service';
import { RegistrationScreen } from '../screens/registration';
import { ProfileSetup } from '../screens/profile-setup';
import { PostsApp } from '../screens/posts-app';
import { createPostsService } from '../services/posts-service';

export function RegistrationApp() {
  const setup = useMemo(() => {
    try { const client = getAuthClient(); return { client, auth: createStudentAuth(client), profiles: createProfileService(client), posts: createPostsService(client) }; }
    catch { return null; }
  }, []);
  const [session, setSession] = useState<Session | null>(null);
  const [restoring, setRestoring] = useState(true);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!setup) return;
    let active = true;
    const { data: { subscription } } = setup.client.auth.onAuthStateChange((_event, next) => {
      if (active) { setSession(next); setRestoring(false); }
    });
    void setup.client.auth.getSession().then(({ data, error: failure }) => {
      if (active) { if (failure) setError('ログイン状態を確認できませんでした。'); setSession(data.session); setRestoring(false); }
    }).catch(() => { if (active) { setError('ログイン状態を確認できませんでした。'); setRestoring(false); } });
    return () => { active = false; subscription.unsubscribe(); };
  }, [setup]);
  const userId = session?.user.id;
  useEffect(() => {
    setProfile(null); setEditing(false); setError(''); setLoading(true);
    if (!setup || !userId) return;
    let active = true;
    void setup.profiles.load().then(p => { if (active) setProfile(p); })
      .catch(() => { if (active) setError('プロフィールを読み込めませんでした。接続を確認して再試行してください。'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [setup, userId, retry]);
  if (!setup) return <SafeAreaView style={styles.root}><View style={styles.centered}><Text style={styles.text}>認証の接続設定がまだ準備されていません。</Text></View></SafeAreaView>;
  if (restoring) return <SafeAreaView style={styles.root}><View style={styles.centered}><ActivityIndicator /><Text style={styles.text}>ログイン状態を確認中…</Text></View></SafeAreaView>;
  if (!session) return <ScreenTransition route="registration"><RegistrationScreen auth={setup.auth} onVerified={() => {}} /></ScreenTransition>;
  const logout = <Button secondary label="ログアウト" onPress={() => {
    void setup.client.auth.signOut({ scope: 'local' }).then(({ error: failure }) => {
      if (failure) setError('ログアウトできませんでした。もう一度お試しください。');
    }).catch(() => setError('ログアウトできませんでした。もう一度お試しください。'));
  }} />;
  if (loading) return <SafeAreaView style={styles.root}><View style={styles.centered}><ActivityIndicator /><Text style={styles.text}>プロフィールを確認中…</Text></View></SafeAreaView>;
  if (error) return <SafeAreaView style={styles.root}><View style={styles.centered}>
    <Text accessibilityRole="alert" style={styles.noticeText}>{error}</Text><Button label="再試行" onPress={() => setRetry(n => n + 1)} />{logout}
  </View></SafeAreaView>;
  if (!profile || !validStudyYear(profile.study_year) || editing) return <ScreenTransition route="profile-setup"><SafeAreaView style={styles.root}>
    <ProfileSetup key={userId} initial={profile} save={setup.profiles.save} onSaved={p => { setProfile(p); setEditing(false); }} onCancel={profile ? () => setEditing(false) : undefined} />
    {!profile && logout}
  </SafeAreaView></ScreenTransition>;
  return <PostsApp key={userId} profile={profile} service={setup.posts} onEdit={() => setEditing(true)} logout={logout} />;
}
