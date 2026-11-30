import { Alert } from '../components/app-alert';
import { useScreenRefresh } from '../hooks/use-screen-refresh';
import { ScreenTransition } from '../components/screen-transition';
import { FeedbackPressable } from '../components/feedback-pressable';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode, ComponentRef } from 'react';
import { ActivityIndicator, RefreshControl, BackHandler, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BlurTargetView } from 'expo-blur';
import { Button, Icon } from '../components/ui';
import { OwnRecordShelf, RecordWall } from '../components/record-shelf';
import { ProfileMenu } from '../components/profile-menu';
import { GlassFooter } from '../components/glass-footer';
import type { Profile } from '../auth/profile-service';
import type { FeedPost, PostsService, PostTrack, TodayFeed } from '../services/posts-service';
import { styles } from '../theme';
import { feedback } from '../services/feedback';
import { RegisteredSongPicker } from '../components/registered-song-picker';
import { ConversationScreen, useRightSwipeBack, type ConversationPage } from './conversation';
import { useConversation } from '../hooks/use-conversation';
import type { Friend } from '../services/posts-service';
import type { Exchange } from '../services/conversation-service';

const message = (e: unknown) => e instanceof Error ? e.message : '通信に失敗しました。もう一度お試しください。';
export function PostsApp({ profile, service, onEdit, logout }: {
  profile: Profile; service: PostsService; onEdit: () => void; logout: ReactNode;
}) {
  const [screen, setScreen] = useState<'home' | 'posts' | 'profile' | 'exchange'>('home');
  const [feed, setFeed] = useState<TodayFeed | null>(null);
  const [tracks, setTracks] = useState<PostTrack[]>([]);
  const [picking, setPicking] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [working, setBusy] = useState(false);
  const [conversationPage, setConversationPage] = useState<ConversationPage>('overview');
  const [peer, setPeer] = useState<Friend | null>(null);
  const [replyTo, setReplyTo] = useState<Exchange | null>(null);
  const conversation = useConversation(service.conversation, peer?.match_id ?? null);
  const busy = working || conversation.busy;
  const [error, setError] = useState('');
  const [bottom, setBottom] = useState(100);
  const lock = useRef(false);
  const confirmingLike = useRef(false);
  const [retryLike, setRetryLike] = useState<{ type: 'like' | 'unlike'; id: string } | null>(null);
  const mounted = useRef(true);
  const target = useRef<ComponentRef<typeof View>>(null);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const route = screen === 'exchange' ? 'exchange/' + conversationPage : picking ? 'pick/' + (replyTo?.id ?? 'today') : screen;
  const searchTerm = useRef('');
  const [readFailure, setReadFailure] = useState<{route: string; text: string} | null>(null);
  const updates = useScreenRefresh(route, async (current, pulled) => {
    if (lock.current || conversation.busy) return;
    try {
      if (screen === 'exchange') {
        await conversation.refresh(current);
      } else if (picking) {
        if (!searchTerm.current) return;
        const next = await service.searchTracks(searchTerm.current);
        if (current()) {
          setTracks(next);
          setSelected(id => next.some(t => t.id === id) ? id : null);
        }
      } else {
        const next = await service.load();
        if (current()) setFeed(next);
      }
      if (current()) setReadFailure(null);
    } catch (cause) {
      const hasData = screen === 'exchange' ? !!conversation.data : picking ? tracks.length > 0 : !!feed;
      if (current() && (pulled || !hasData)) setReadFailure({route, text: message(cause)});
    }
  });
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (lock.current || busy) return true;
      if (picking) { cancelPick(); return true; }
      if (screen === 'exchange') { backFromConversation(); return true; }
      if (screen !== 'home') { setScreen('home'); return true; }
      return false;
    });
    return () => sub.remove();
  }, [picking, screen, replyTo, busy, conversationPage]);
  const own = feed?.posts.find(p => p.author_id === profile.id);
  function choose(reply: Exchange | null = replyTo) {
    if (lock.current || conversation.busy) return;
    setReplyTo(reply); setScreen('home'); scroll.current?.scrollTo({ y: 0, animated: false });
    searchTerm.current = '';
    setReadFailure(null);
    setError(''); setPicking(true); setSelected(null); setTracks([]);
  }
  async function searchTracks(term: string) {
    if (lock.current || conversation.busy) return;
    searchTerm.current = term; setReadFailure(null);
    updates.invalidate();
    lock.current = true; setBusy(true); setError(''); setTracks([]); setSelected(null);
    try { const next = await service.searchTracks(term); if (mounted.current) setTracks(next); }
    catch(e) { if(mounted.current) setReadFailure({route, text: message(e)}); }
    finally { lock.current=false; if(mounted.current) setBusy(false); }
  }
  function cancelPick() {
    if (lock.current || conversation.busy) return;
    if (replyTo) setScreen('exchange');
    setReplyTo(null); setPicking(false); setSelected(null); setError('');
  }
  function showConversationPage(page: ConversationPage) {
    setConversationPage(page);
    scroll.current?.scrollTo({y: 0, animated: false});
  }
  function backFromConversation() {
    if (lock.current || conversation.busy) return;
    if (conversationPage !== 'overview') { showConversationPage('overview'); return; }
    setPeer(null); setReplyTo(null); setScreen('profile'); setError('');
  }
  async function post(trackId: string) {
    if (lock.current || conversation.busy) return;
    if (replyTo) {
      updates.invalidate();
      if (await conversation.answer(replyTo.id, trackId)) {
        setReplyTo(null); setPicking(false); setSelected(null); setScreen('exchange'); setError('');
      }
      return;
    }
    updates.invalidate();
    lock.current = true; setBusy(true); setError('');
    try {
      const next = await service.post(trackId);
      if (mounted.current) { setFeed(next); setPicking(false); setSelected(null); }
    } catch (e) { if (mounted.current) setError(message(e)); }
    finally { lock.current = false; if (mounted.current) setBusy(false); }
  }
  async function changeLike(command: { type: 'like' | 'unlike'; id: string }) {
    if (lock.current) return;
    updates.invalidate();
    lock.current = true; setBusy(true); setError('');
    try {
      const next = await (command.type === 'like' ? service.like(command.id) : service.unlike(command.id));
      if (mounted.current) { setFeed(next); setRetryLike(null); }
    } catch (e) {
      if (mounted.current) { setError(message(e)); setRetryLike(command); }
    } finally { lock.current = false; if (mounted.current) setBusy(false); }
  }
  function toggleLike(post: FeedPost) {
    if (lock.current || confirmingLike.current || !feed) return;
    const sent = feed.likes.find(l => l.post_id === post.id);
    if (sent) { void changeLike({ type: 'unlike', id: sent.id }); return; }
    if (feed.remaining_likes === 0) { feedback('error'); return; }
    confirmingLike.current = true;
    Alert.alert('いいねを送信', `${post.display_name}にいいねを送信しますか？`, [
      { text: 'キャンセル', style: 'cancel', onPress: () => { confirmingLike.current = false; } },
      { text: '送信する', onPress: () => { confirmingLike.current = false; if (mounted.current) void changeLike({ type: 'like', id: post.id }); } },
    ], { onDismiss: () => { confirmingLike.current = false; } });
  }
  function confirm() {
    const t = tracks.find(t => t.id === selected);
    if (!t || lock.current) return;
    Alert.alert(replyTo ? '曲で回答' : '今日の1曲を投稿', `${t.title} / ${t.artist}\n${replyTo ? '回答後は曲を変更できません。' : '投稿後は今日の曲を変更できません。'}`, [
      { text: 'キャンセル', style: 'cancel' }, { text: replyTo ? '回答する' : '投稿する', onPress: () => { void post(t.id); } },
    ]);
  }
  const picker = <RegisteredSongPicker key={replyTo?.id ?? 'post'} onSearch={term => { void searchTracks(term); }} tracks={tracks} selected={selected} busy={busy} error={!!error || readFailure?.route === route}
    reply={replyTo && peer ? { name: peer.display_name, question: replyTo.question } : null}
    onSelect={setSelected} onConfirm={confirm} onCancel={cancelPick} />;
  const exchangeActive = screen === 'exchange' || !!replyTo;
  const goBack = replyTo ? cancelPick : backFromConversation;
  const swipe = useRightSwipeBack(exchangeActive && !busy, goBack);
  return <SafeAreaView style={styles.root} edges={['top', 'left', 'right', 'bottom']}>
    <View style={styles.scroll} testID={exchangeActive ? 'exchange-gesture-area' : undefined} {...swipe}>
      {exchangeActive && <View style={styles.exchangeHeader}>
        <Text style={styles.brand}>OIC music</Text>
        <FeedbackPressable accessibilityRole="button" accessibilityLabel="前の画面に戻る" disabled={busy}
          accessibilityState={{disabled: busy}} onPress={goBack}
          style={({pressed}) => [styles.roundBackButton, pressed && styles.pressed, busy && styles.disabled]}>
          <Icon name="left" strokeWidth={2.2}/>
        </FeedbackPressable>
      </View>}
      <BlurTargetView ref={target} style={styles.scroll}>
        <ScreenTransition route={route}>
        <ScrollView testID="screen-scroll" alwaysBounceVertical refreshControl={<RefreshControl refreshing={updates.refreshing} onRefresh={updates.pull} />} directionalLockEnabled ref={scroll} style={styles.scroll} contentContainerStyle={[styles.content, { paddingBottom: bottom + 36 }]} accessibilityState={{ busy }}>
          {!exchangeActive && <Text style={styles.brand}>OIC music</Text>}
          {readFailure?.route === route && <Text accessibilityRole="alert" style={styles.noticeText}>{readFailure.text}</Text>}
          {!!error && <View style={styles.error} accessibilityRole="alert"><Text style={styles.noticeText}>{error}</Text>{retryLike && <Button secondary label="いいねの処理を再試行" disabled={busy} onPress={() => { void changeLike(retryLike); }} />}</View>}
          {!!conversation.error && peer && <View style={styles.error} accessibilityRole="alert"><Text style={styles.noticeText}>{conversation.error}</Text>
            {conversation.retry && <Button secondary label="交流の処理を再試行" disabled={busy} onPress={() => {
              updates.invalidate();
              void conversation.retry?.().then(ok => {
                if (ok && conversation.retryType === 'send') showConversationPage('history');
                if (ok && replyTo && conversation.retryType === 'answer') { setReplyTo(null); setPicking(false); setSelected(null); setScreen('exchange'); setError(''); }
              });
            }} />}</View>}
          {screen === 'home' && replyTo ? picker : (screen === 'home' || screen === 'posts') ? <View style={{ gap: 24 }}>
            <View style={styles.between}><Text style={styles.heading}>{screen === 'home' ? 'ホーム' : '投稿'}</Text></View>
            {busy && <ActivityIndicator accessibilityLabel="通信中" />}
            {!feed ? <Text style={styles.muted}>投稿を読み込んでいます。画面を下に引くと再読み込みできます。</Text> : <>
              <Text style={styles.muted}>{feed.day}（日本時間）</Text>
              {screen === 'home' ? (picking && !own ? picker : <OwnRecordShelf post={own} remaining={feed.remaining_posts}
                busy={busy} choose={() => { void choose(); }} />) : <>
              <View style={styles.between}><Text style={styles.heading}>みんなの今日の曲</Text><Text style={styles.muted}>いいね あと{feed.remaining_likes}回</Text></View>
              {feed.remaining_likes === 0 && <Text style={styles.muted}>今日のいいねは使い切りました。</Text>}
              {!feed.posts.some(p => p.author_id !== profile.id) && <Text style={styles.muted}>ほかの人の今日の投稿はまだありません。</Text>}
              <RecordWall feed={feed} ownId={profile.id} busy={busy} toggleLike={toggleLike}
                error={retryLike ? error : ''} retry={() => { if (retryLike) void changeLike(retryLike); }} />
              </>}
            </>}
          </View> : screen === 'exchange' && peer ? <ConversationScreen name={peer.display_name} data={conversation.data} busy={busy}
            page={conversationPage} onPage={showConversationPage}
            onSend={async id => { updates.invalidate(); if (await conversation.send(id)) showConversationPage('history'); }}
            onAnswer={e => { void choose(e); }} /> : <View style={{ gap: 20 }}>
            <View style={[styles.between, {flexWrap:'nowrap', alignItems:'flex-start'}]}>
              <View style={{flex:1,gap:8}}><Text style={styles.muted}>自分の情報</Text>
                <Text style={styles.title}>{profile.display_name}</Text><Text style={styles.text}>{profile.study_year}回生</Text></View>
              <ProfileMenu disabled={busy} onEdit={onEdit} logout={logout} />
            </View>
            <View style={styles.between}><Text style={styles.heading}>友達{feed ? `（${feed.friends.length}人）` : ''}</Text></View>
            {!feed ? <Text style={styles.muted}>友達一覧を読み込んでいます。</Text> : feed.friends.length === 0 ? <Text style={styles.muted}>まだ友達はいません。相互にいいねすると友達になります。</Text> :
              feed.friends.map(f => <View key={f.match_id} style={styles.panel}><Text style={styles.heading}>{f.display_name}</Text>
                <Text style={styles.muted}>{f.study_year ? `${f.study_year}回生` : '回生未設定'}</Text>
                <Button label={`${f.display_name}との交流を開く`} disabled={busy} onPress={() => {
                  setConversationPage('overview'); setPeer(f); setScreen('exchange'); setError(''); scroll.current?.scrollTo({ y: 0, animated: false });
                }} /></View>)}
          </View>}
        </ScrollView>
        </ScreenTransition>
      </BlurTargetView>
      <View style={styles.bottomOverlay} pointerEvents="box-none" onLayout={e => setBottom(e.nativeEvent.layout.height)}>
        {screen !== 'exchange' && !replyTo && <GlassFooter selected={screen} disabled={busy} blurTarget={target} onNavigate={navigate} /> }
      </View>
    </View>
  </SafeAreaView>;

  function navigate(next: 'home' | 'posts' | 'profile') {
          if (lock.current || busy) return;
          setPeer(null); setScreen(next); setPicking(false); setSelected(null); scroll.current?.scrollTo({ y: 0, animated: false });
  }
}
