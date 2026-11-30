import type { ViewProps } from 'react-native';
import { useRef } from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { Button } from '../components/ui';
import { RegisteredTrack } from '../components/registered-track';
import type { Conversation, Exchange } from '../services/conversation-service';
import { styles } from '../theme';
export type ConversationPage = 'overview' | 'questions' | 'history';

export function useRightSwipeBack(enabled: boolean, back: () => void): ViewProps {
  const origin = useRef<{x: number; y: number} | null>(null);
  if (!enabled) return {};
  return {
    onStartShouldSetResponderCapture: ({nativeEvent: e}) => {
      origin.current = e.touches.length === 1 ? {x: e.pageX, y: e.pageY} : null;
      return false;
    },
    onMoveShouldSetResponderCapture: ({nativeEvent: e}) => {
      const start = origin.current;
      if (!start || e.touches.length !== 1) { origin.current = null; return false; }
      const dx = e.pageX - start.x;
      const dy = Math.abs(e.pageY - start.y);
      if (dy > 12 && dy > Math.abs(dx)) origin.current = null;
      return dx > 12 && dx > dy * 1.5;
    },
    onResponderRelease: ({nativeEvent: e}) => {
      const start = origin.current;
      origin.current = null;
      if (start && e.pageX - start.x >= 48 && e.pageX - start.x > Math.abs(e.pageY - start.y) * 1.5) back();
    },
    onResponderTerminate: () => { origin.current = null; },
  };
}

export function ConversationScreen({ name, data, busy, page, onPage, onSend, onAnswer }: {
  name: string; data: Conversation | null; busy: boolean; page: ConversationPage; onPage: (page: ConversationPage) => void;
  onSend: (questionId: string) => void; onAnswer: (exchange: Exchange) => void;
}) {
  return <View style={{ gap: 20 }}>
    <Text style={styles.title}>{data?.peer.display_name ?? name}との交流</Text>
    {busy && <ActivityIndicator accessibilityLabel="交流の通信中" />}
    {!data ? <Text style={styles.muted}>交流を読み込んでいます。画面を下に引くと再読み込みできます。</Text> : page === 'overview' ? <>
      <Button label="定型質問を送る" onPress={() => onPage('questions')} />
      <Button label="質問と回答" onPress={() => onPage('history')} />
    </> : page === 'questions' ? <>
      <Text accessibilityRole="header" style={styles.heading}>定型質問の一覧</Text>
      {data.questions.filter(q => !data.exchanges.some(e => e.sender_id === data.my_id && e.question_id === q.id)).map(q =>
        <Button key={q.id} label={q.body} disabled={busy} onPress={() => onSend(q.id)} />)}
      {data.questions.every(q => data.exchanges.some(e => e.sender_id === data.my_id && e.question_id === q.id)) && <Text style={styles.muted}>今送れる質問はありません。</Text>}
    </> : <>
      <Text accessibilityRole="header" style={styles.heading}>質問と回答</Text>
      {!data.exchanges.length && <Text style={styles.muted}>まだ質問はありません。定型質問から交流を始めましょう。</Text>}
      {data.exchanges.map(e => <View key={e.id} style={styles.panel}>
        <Text style={styles.muted}>{e.sender_id === data.my_id ? 'あなたからの質問' : `${data.peer.display_name}からの質問`}</Text>
        <Text style={styles.heading}>{e.question}</Text>
        {e.answer ? <><Text style={styles.muted}>回答曲</Text><RegisteredTrack track={e.answer} /></>
          : e.recipient_id === data.my_id ? <Button label="曲で回答する" disabled={busy} onPress={() => onAnswer(e)} />
            : <Text style={styles.muted}>回答待ち</Text>}
      </View>)}
    </>}
  </View>;
}
