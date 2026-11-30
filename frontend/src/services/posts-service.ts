import { createItunesService } from './itunes-service';
import { createConversationService } from './conversation-service';
import type { SupabaseClient } from '@supabase/supabase-js';

export type PostTrack = { id: string; title: string; artist: string; artwork_url: string | null; external_url?: string | null };
export type FeedPost = { id: string; author_id: string; display_name: string; study_year: number | null; created_at: string; track: PostTrack };
export type SentLike = { id: string; post_id: string };
export type Friend = { match_id: string; user_id: string; display_name: string; study_year: number | null };
export type TodayFeed = { day: string; remaining_posts: number; posts: FeedPost[]; remaining_likes: number; likes: SentLike[]; friends: Friend[] };
function track(value: unknown): value is PostTrack {
  const t = value as PostTrack | null;
  return !!t && typeof t.id === 'string' && typeof t.title === 'string' && typeof t.artist === 'string' &&
    (t.external_url === undefined || t.external_url === null || (typeof t.external_url === 'string' && /^https:\/\/(?:music|itunes)\.apple\.com\//.test(t.external_url))) &&
    (t.artwork_url === null || (typeof t.artwork_url === 'string' && t.artwork_url.startsWith('https://')));
}
function feed(value: unknown): TodayFeed {
  const f = value as TodayFeed | null;
  if (!f || typeof f.day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(f.day) ||
    ![0, 1].includes(f.remaining_posts) || !Number.isInteger(f.remaining_likes) || f.remaining_likes < 0 || f.remaining_likes > 3 ||
    !Array.isArray(f.likes) || !f.likes.every(l => l && typeof l.id === 'string' && typeof l.post_id === 'string') ||
    !Array.isArray(f.friends) || !f.friends.every(p => p && typeof p.match_id === 'string' && typeof p.user_id === 'string' &&
      typeof p.display_name === 'string' && (p.study_year === null || Number.isInteger(p.study_year))) || !Array.isArray(f.posts) || !f.posts.every(p => p &&
      typeof p.id === 'string' && typeof p.author_id === 'string' && typeof p.display_name === 'string' &&
      typeof p.created_at === 'string' && (p.study_year === null || Number.isInteger(p.study_year)) && track(p.track))) {
    throw new Error('投稿データを読み込めませんでした。もう一度お試しください。');
  }
  return f;
}
export function createPostsService(client: SupabaseClient) {
  const catalog = createItunesService(client);
  async function likeRequest(name: 'send_post_like' | 'cancel_post_like', params: { p_post_id: string } | { p_like_id: string }) {
    const { data, error } = await client.rpc(name, params);
    if (error) {
      if (error.code === '23514') throw new Error('今日のいいねは使い切りました。更新して残り回数を確認してください。');
      if (error.code === '22023') throw new Error('この投稿やいいねは操作できません。更新して確認してください。');
      if (error.code === '42501') throw new Error('ログインとプロフィールを確認してください。');
      throw new Error('いいねの処理を確認できませんでした。再試行するか、更新して確認してください。');
    }
    return feed(data);
  }
  return {
    conversation: createConversationService(client, catalog.resolve),
    searchTracks: catalog.search,
    like: (postId: string) => likeRequest('send_post_like', { p_post_id: postId }),
    unlike: (likeId: string) => likeRequest('cancel_post_like', { p_like_id: likeId }),
    async load() {
      const { data, error } = await client.rpc('get_today_feed');
      if (error) throw new Error('投稿を読み込めませんでした。接続を確認して再試行してください。');
      return feed(data);
    },
    async tracks(): Promise<PostTrack[]> {
      const { data, error } = await client.rpc('get_post_tracks');
      if (error || !Array.isArray(data) || !data.every(track)) throw new Error('曲を読み込めませんでした。もう一度お試しください。');
      return data;
    },
    async post(trackId: string) {
      const resolvedId = await catalog.resolve(trackId);
      const { data, error } = await client.rpc('post_today_track', { p_track_id: resolvedId });
      if (error) {
        if (error.code === '23505') throw new Error('今日はすでに投稿済みです。更新して確認してください。');
        if (error.code === '22023') throw new Error('この曲は選択できません。曲を読み直してください。');
        if (error.code === '42501') throw new Error('ログインとプロフィールを確認してください。');
        throw new Error('投稿を確認できませんでした。同じ曲で再試行するか、更新して確認してください。');
      }
      return feed(data);
    },
  };
}
export type PostsService = ReturnType<typeof createPostsService>;
