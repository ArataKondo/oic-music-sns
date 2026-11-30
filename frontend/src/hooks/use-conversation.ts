import { useCallback, useEffect, useRef, useState } from 'react';
import type { Conversation, ConversationService } from '../services/conversation-service';
type Command = { type: 'send'; questionId: string } | { type: 'answer'; exchangeId: string; trackId: string };
export function useConversation(service: ConversationService, matchId: string | null) {
  const [data, setData] = useState<Conversation | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState<Command | null>(null);
  const generation = useRef(0), locked = useRef(false);
  const run = useCallback(async (command: Command): Promise<boolean> => {
    if (!matchId || locked.current) return false;
    const version = generation.current;
    locked.current = true; setBusy(true); setError('');
    try {
      const next = await (command.type === 'send' ? service.send(matchId, command.questionId) : service.answer(command.exchangeId, command.trackId));
      if (version !== generation.current) return false;
      if (next.match_id !== matchId) throw new Error('交流データを読み込めませんでした。');
      setData(next); setRetry(null); return true;
    } catch (e) {
      if (version === generation.current) { setError(e instanceof Error ? e.message : '交流を読み込めませんでした。'); setRetry(command); }
      return false;
    } finally { if (version === generation.current) { locked.current = false; setBusy(false); } }
  }, [service, matchId]);
  useEffect(() => {
    generation.current++; locked.current = false; setBusy(false); setData(null); setError(''); setRetry(null);
    return () => { generation.current++; };
  }, [matchId, service]);
  async function refresh(current: () => boolean) {
    if (!matchId || locked.current) return;
    const next = await service.load(matchId);
    if (next.match_id !== matchId) throw new Error('交流データを読み込めませんでした。');
    if (current()) setData(next);
  }
  return { data, busy, error, retryType: retry?.type ?? null, refresh,
    send: (questionId: string) => run({ type: 'send', questionId }),
    answer: (exchangeId: string, trackId: string) => run({ type: 'answer', exchangeId, trackId }),
    retry: retry ? () => run(retry) : null };
}
