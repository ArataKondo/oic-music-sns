import { useEffect, useState } from 'react';
import { Text, TextInput, View } from 'react-native';
import { Button } from './ui';
import { ItunesLink } from './itunes-link';
import { RegisteredTrack } from './registered-track';
import { FeedbackPressable } from './feedback-pressable';
import type { PostTrack } from '../services/posts-service';
import { styles } from '../theme';
export function RegisteredSongPicker({ tracks, selected, busy, error, reply, onSelect, onSearch, onConfirm, onCancel }: {
  tracks: PostTrack[]; selected: string | null; busy: boolean; error: boolean;
  reply?: { name: string; question: string } | null;
  onSearch: (term: string) => void;
  onSelect: (id: string) => void; onConfirm: () => void; onCancel: () => void;
}) {
  const [term,setTerm]=useState('');
  const [othersExpanded,setOthersExpanded]=useState(false);
  useEffect(() => { setOthersExpanded(false); }, [selected]);
  const selectedTrack = tracks.find(t => t.id === selected);
  const selectedUrl = selectedTrack?.external_url;
  const renderTrack = (t: PostTrack) => <View key={t.id} style={{gap:8}}><FeedbackPressable accessibilityRole="radio" accessibilityLabel={`${t.title}・${t.artist}`}
      accessibilityState={{ checked: selected === t.id, disabled: busy }} disabled={busy} onPress={() => onSelect(t.id)}
      style={[styles.option, selected === t.id && styles.optionSelected]}><RegisteredTrack track={t} hideLink /></FeedbackPressable></View>;
  return <View style={styles.panel}>
    <Text style={styles.heading}>{reply ? '曲で回答' : '今日の1曲を選ぶ'}</Text>
    {reply && <><Text style={styles.text}>{reply.name}への回答</Text><Text style={styles.heading}>{reply.question}</Text><Text style={styles.muted}>今日の投稿・いいね回数は変わりません。</Text></>}
    <TextInput accessibilityLabel="曲名・アーティスト名を検索" placeholder="曲名・アーティスト名" value={term} maxLength={100}
      editable={!busy} onChangeText={setTerm} onSubmitEditing={() => { if(!busy) onSearch(term); }} returnKeyType="search" style={styles.text} />
    <Button label="iTunesで検索" disabled={busy || [...term.trim()].length < 2} onPress={() => onSearch(term)} />
    {!busy && !tracks.length && !error && <Text style={styles.muted}>曲名・アーティスト名で検索してください。結果がない場合は検索語を変えてください。</Text>}
    {tracks.length > 0 && <View style={[styles.between, {flexWrap:'wrap',gap:8}]}>
      <Text style={styles.muted}>検索結果</Text>
      {selectedUrl && <ItunesLink key={selectedUrl} url={selectedUrl} />}
    </View>}
    {selectedTrack && tracks.length > 1 && <>
      <FeedbackPressable accessibilityRole="button" accessibilityLabel="ほかの曲を選ぶ"
        accessibilityState={{ expanded: othersExpanded, disabled: busy }} disabled={busy} onPress={() => setOthersExpanded(value => !value)}
        style={[styles.option, {justifyContent:'space-between',gap:12}]}>
        <Text style={styles.muted}>ほかの曲を選ぶ（{tracks.length - 1}曲）</Text>
        <Text style={styles.muted}>{othersExpanded ? '閉じる' : '表示'}</Text>
      </FeedbackPressable>
      {othersExpanded && tracks.filter(t => t.id !== selectedTrack.id).map(renderTrack)}
    </>}
    {selectedTrack ? renderTrack(selectedTrack) : tracks.map(renderTrack)}
    {(reply || selectedTrack) && <Button label={reply ? 'この曲で回答' : 'この曲を投稿'} disabled={busy || !selectedTrack} onPress={onConfirm} />}
    {!reply && <Button label="キャンセル" secondary disabled={busy} onPress={onCancel} />}
  </View>;
}
