import 'react-native-url-polyfill/auto';
import { createClient } from '@supabase/supabase-js';
import { sessionStorage } from './session-storage';
import { AppState } from 'react-native';

// Business tables stay private; profile operations use narrow authenticated RPCs.
let instance: ReturnType<typeof createClient> | null = null;
export function getAuthClient() {
  if (instance) return instance;
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error('認証の接続設定がまだ準備されていません。');
  instance = createClient(url, key, { auth: {
    storage: sessionStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false,
  } });
  AppState.addEventListener('change', state => {
    if (state === 'active') instance?.auth.startAutoRefresh();
    else instance?.auth.stopAutoRefresh();
  });
  return instance;
}
