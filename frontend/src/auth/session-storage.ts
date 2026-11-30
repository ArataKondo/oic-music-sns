import * as SecureStore from 'expo-secure-store';
// Keep each native value below historical iOS item size limits (UTF-16 <= 500 chars).
const options = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
type Manifest = { version: string; count: number };
async function manifest(key: string): Promise<Manifest | null> {
  const raw = await SecureStore.getItemAsync(key, options);
  if (!raw) return null;
  const value = JSON.parse(raw) as Manifest;
  if (!/^[a-z0-9-]+$/.test(value.version) || !Number.isInteger(value.count) || value.count < 1 || value.count > 128) throw new Error('Invalid session storage');
  return value;
}
async function clean(key: string, m: Manifest | null) {
  if (m) await Promise.all(Array.from({ length: m.count }, (_, i) => SecureStore.deleteItemAsync(`${key}.${m.version}.${i}`, options)));
}
export const sessionStorage = {
  async getItem(key: string) {
    const m = await manifest(key); if (!m) return null;
    const chunks = await Promise.all(Array.from({ length: m.count }, (_, i) => SecureStore.getItemAsync(`${key}.${m.version}.${i}`, options)));
    if (chunks.some(c => c === null)) throw new Error('Incomplete session storage');
    return chunks.join('');
  },
  async setItem(key: string, value: string) {
    const previous = await manifest(key);
    const parts = value.match(/[\s\S]{1,500}/g) ?? [''];
    if (parts.length > 128) throw new Error('Session too large');
    const m = { version: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`, count: parts.length };
    try {
      await Promise.all(parts.map((part, i) => SecureStore.setItemAsync(`${key}.${m.version}.${i}`, part, options)));
      await SecureStore.setItemAsync(key, JSON.stringify(m), options);
    } catch (error) { await clean(key, m).catch(() => {}); throw error; }
    await clean(key, previous).catch(() => {});
  },
  async removeItem(key: string) {
    const m = await manifest(key);
    await SecureStore.deleteItemAsync(key, options);
    await clean(key, m);
  },
};
