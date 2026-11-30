import { Alert } from './app-alert';
import { useReducedMotion } from '../hooks/use-reduced-motion';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Animated, Easing, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FeedbackPressable } from './feedback-pressable';
import { SvgXml } from 'react-native-svg';
import { badgeXml } from '../../assets/itunes-help-badge';
import { Button } from './ui';
import { colors, styles } from '../theme';

export function ProfileMenu({ onEdit, logout, disabled }: { onEdit: () => void; logout: ReactNode; disabled: boolean }) {
  const [page, setPage] = useState<'closed' | 'menu' | 'help'>('closed');
  const open = page !== 'closed';
  const reveal = useRef(new Animated.Value(0)).current;
  const reduced = useReducedMotion();
  useEffect(() => {
    if (!open || reduced) {
      reveal.setValue(open ? 1 : 0);
      return;
    }
    const motion = Animated.timing(reveal, {
      toValue: 1, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true,
    });
    motion.start();
    return () => motion.stop();
  }, [open, reduced, reveal]);
  const close = () => setPage('closed');
  const back = () => setPage(page === 'help' ? 'menu' : 'closed');
  return <>
    <FeedbackPressable accessibilityRole="button" accessibilityLabel="プロフィールメニューを開く"
      accessibilityState={{ expanded: open, disabled }} disabled={disabled} onPress={() => setPage('menu')}
      style={[styles.option, { width: 48, height: 48, padding: 12, borderRadius: 16, justifyContent: 'center', alignItems: 'center' }]}>
      <View accessible={false} style={{ gap: 4 }}>
        {[0, 1, 2].map(line => <View key={line} style={{ width: 20, height: 2, borderRadius: 1, backgroundColor: colors.ink }} />)}
      </View>
    </FeedbackPressable>
    {open && <Modal transparent animationType="none" visible onRequestClose={back}>
      <View style={{ flex: 1 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="メニューの外側を押して閉じる" onPress={close}
          style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(41,36,45,0.3)' }]} />
        <SafeAreaView pointerEvents="box-none" style={{ flex: 1, padding: 24 }}>
          <Animated.View accessibilityViewIsModal style={[styles.panel, {opacity: reveal, transformOrigin: 'right top',
            transform: [{scale: reveal.interpolate({inputRange: [0, 1], outputRange: [0.85, 1]})}]}, { alignSelf: 'flex-end', width: '100%', maxWidth: 360, maxHeight: '100%' }]}>
            {page === 'help' ? <>
              <View style={styles.between}>
                <Text accessibilityRole="header" style={styles.heading}>アプリのヘルプ</Text>
                <Button secondary label="戻る" onPress={back} />
              </View>
              <ScrollView contentContainerStyle={{gap: 12}}>
                <Text style={styles.heading}>今日の1曲を投稿する</Text>
                <Text style={styles.text}>ホームで「曲を選ぶ」を押し、曲名やアーティスト名で検索します。投稿できるのは1日1曲です。</Text>
                <Text style={styles.heading}>みんなの曲を見る</Text>
                <Text style={styles.text}>下部の「投稿」を開くと、他の学生のレコードが壁に並びます。レコードをタップすると詳細が開き、背景を押すと壁に戻れます。</Text>
                <Text style={styles.heading}>いいねと友達</Text>
                <Text style={styles.text}>曲の詳細から1日3回までいいねを送れます。お互いにいいねすると、プロフィールの友達一覧から定型質問と曲で交流できます。</Text>
                <Text style={styles.muted}>曲名・アーティスト名・ジャケット画像はiTunes Storeから取得しています。</Text>
                <Pressable accessibilityRole="link" accessibilityLabel="iTunes Storeを開く"
                  onPress={() => { void Linking.openURL('https://itunes.apple.com/jp/music/').catch(() =>
                    Alert.alert('iTunes Storeを開けませんでした。')); }}
                  style={{alignSelf: 'flex-start', padding: 5}}>
                  <SvgXml testID="itunes-badge" xml={badgeXml} width={140} height={41} />
                </Pressable>
              </ScrollView>
            </> : <>
            <View style={styles.between}><Text accessibilityRole="header" style={styles.heading}>プロフィールメニュー</Text>
              <Button secondary label="閉じる" onPress={close} /></View>
            <Button label="プロフィールを編集" disabled={disabled} onPress={() => { close(); onEdit(); }} />
            <Button secondary label="アプリのヘルプ" onPress={() => setPage('help')} />
            {logout}
            </>}
          </Animated.View>
        </SafeAreaView>
      </View>
    </Modal>}
  </>;
}
