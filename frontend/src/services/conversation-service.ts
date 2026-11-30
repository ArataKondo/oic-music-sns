import type { SupabaseClient } from '@supabase/supabase-js';
import type { PostTrack } from './posts-service';
export type Exchange = { id: string; sender_id: string; recipient_id: string; question_id: string; question: string; sent_at: string; answered_at: string | null; answer: PostTrack | null };
export type Conversation = { match_id: string; my_id: string; peer: { user_id: string; display_name: string; study_year: number | null }; questions: { id: string; body: string }[]; exchanges: Exchange[] };
function conversation(value: unknown): Conversation {
  const c = value as Conversation | null;
  if (!c || typeof c.match_id !== 'string' || typeof c.my_id !== 'string' || !c.peer || typeof c.peer.user_id !== 'string' || typeof c.peer.display_name !== 'string' ||
    !(c.peer.study_year === null || Number.isInteger(c.peer.study_year)) || !Array.isArray(c.questions) ||
    !c.questions.every(q => q && typeof q.id === 'string' && typeof q.body === 'string') || !Array.isArray(c.exchanges) ||
    !c.exchanges.every(e => e && ['id','sender_id','recipient_id','question_id','question','sent_at'].every(k => typeof e[k as keyof Exchange] === 'string') &&
      ((e.sender_id === c.my_id && e.recipient_id === c.peer.user_id) || (e.sender_id === c.peer.user_id && e.recipient_id === c.my_id)) &&
      (e.answered_at === null || typeof e.answered_at === 'string') &&
      ((e.answer === null && e.answered_at === null) || (e.answer && typeof e.answered_at === 'string' && typeof e.answer.id === 'string' && typeof e.answer.title === 'string' &&
        typeof e.answer.artist === 'string' && (e.answer.artwork_url === null || (typeof e.answer.artwork_url === 'string' && e.answer.artwork_url.startsWith('https://'))))))) {
    throw new Error('交流データを読み込めませんでした。更新して確認してください。');
  }
  return c;
}
export function createConversationService(client: SupabaseClient, resolveTrack: (id: string) => Promise<string> = async id => id) {
  async function request(name: string, params: Record<string,string>) {
    const { data, error } = await client.rpc(name, params);
    if (error) {
      if (error.code === '42501') throw new Error('この交流は操作できません。ログインと友達一覧を確認してください。');
      if (error.code === '23505') throw new Error('この質問には回答済みです。更新して確認してください。');
      if (error.code === '22023') throw new Error('この質問や曲は選択できません。更新して確認してください。');
      throw new Error('交流の処理を確認できませんでした。再試行するか、更新して確認してください。');
    }
    const result = conversation(data);
    if (params.p_match_id && result.match_id !== params.p_match_id) throw new Error('交流データを読み込めませんでした。');
    return result;
  }
  return {
    load: (matchId: string) => request('get_conversation', { p_match_id: matchId }),
    send: (matchId: string, questionId: string) => request('send_question', { p_match_id: matchId, p_question_id: questionId }),
    answer: async (exchangeId: string, trackId: string) => request('answer_question', { p_exchange_id: exchangeId, p_track_id: await resolveTrack(trackId) }),
  };
}
export type ConversationService = ReturnType<typeof createConversationService>;
