import type { SupabaseClient } from '@supabase/supabase-js';
export function validStudyYear(year: number | null): year is number {
  return year !== null && Number.isInteger(year) && year >= 1 && year <= 4;
}
export function displayName(value: string) {
  const name = value.trim();
  if ([...name].length < 1 || [...name].length > 40 || /[\u0000-\u001f\u007f-\u009f]/.test(name)) throw new Error('名前は改行を含めず、1〜40文字で入力してください。');
  return name;
}
export type Profile = { id: string; display_name: string; faculty: string | null; study_year: number | null };
function profile(value: unknown): Profile {
  const p = value as Profile;
  if (!p || typeof p.id !== 'string' || typeof p.display_name !== 'string' ||
    !(p.study_year === null || (Number.isInteger(p.study_year) && p.study_year >= 1 && p.study_year <= 6))) throw new Error('プロフィールを読み込めませんでした。もう一度お試しください。');
  return p;
}
export function createProfileService(client: SupabaseClient) {
  return {
    async load() {
      const { data, error } = await client.rpc('get_my_profile');
      if (error) throw new Error('プロフィールを読み込めませんでした。接続を確認して再試行してください。');
      return data === null ? null : profile(data);
    },
    async save(name: string, year: number | null) {
      const normalized = displayName(name);
      if (!validStudyYear(year)) throw new Error('1〜4回生から選んでください。');
      const { data, error } = await client.rpc('save_my_profile', { p_display_name: normalized, p_study_year: year });
      if (error) throw new Error('保存できませんでした。接続を確認して再試行してください。');
      return profile(data);
    },
  };
}
