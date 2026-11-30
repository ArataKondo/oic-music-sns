import { useReducedMotion } from '../hooks/use-reduced-motion';
import { FeedbackPressable } from './feedback-pressable';
import { useEffect, useRef } from 'react';
import { Animated, Text } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { colors, styles } from '../theme';

type IconName = 'record' | 'heart' | 'home' | 'user' | 'left' | 'right' | 'close' | 'check';
const paths: Record<IconName, string> = {
  record: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 7a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z',
  heart: 'M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z',
  home: 'm3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z',
  user: 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M3 21v-2a7 7 0 0 1 7-7h4a7 7 0 0 1 7 7v2Z',
  left: 'm15 5-7 7 7 7', right: 'm9 5 7 7-7 7', close: 'm6 6 12 12M6 18 18 6', check: 'm5 12 4 4L19 6',
};
export function Icon({ name, color = colors.ink, size = 22, filled = false, strokeWidth = 1.6 }: { name: IconName; color?: string; size?: number; filled?: boolean; strokeWidth?: number }) {
  return <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}><Path d={paths[name]} fill={filled ? color : 'none'} stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" /></Svg>;
}
export function Button({ label, onPress, disabled = false, secondary = false, style, testID }: {
  label: string; onPress: () => void; disabled?: boolean; secondary?: boolean; style?: StyleProp<ViewStyle>; testID?: string;
}) {
  return <FeedbackPressable testID={testID} accessibilityRole="button" accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.button, secondary && styles.secondaryButton, style, disabled && styles.disabled, pressed && (secondary ? styles.pressed : styles.primaryPressed)]}>
    <Text style={[styles.buttonText, secondary && styles.secondaryText]}>{label}</Text>
  </FeedbackPressable>;
}
// Animate only a newly persisted like, never a canceled touch or a restored like.
export function Heart({ liked }: { liked: boolean }) {
  const reduced = useReducedMotion();
  const scale = useRef(new Animated.Value(1)).current;
  const previous = useRef(liked);
  useEffect(() => {
    scale.stopAnimation(); scale.setValue(1);
    if (liked && !previous.current && !reduced) {
      Animated.sequence([
        Animated.timing(scale, { toValue: 1.14, duration: 80, useNativeDriver: true }),
        Animated.spring(scale, { toValue: 1, stiffness: 420, damping: 20, mass: 0.5, useNativeDriver: true, isInteraction: false }),
      ]).start();
    }
    previous.current = liked;
    return () => scale.stopAnimation();
  }, [liked, reduced, scale]);
  return <Animated.View style={{ transform: [{ scale }] }}><Icon name="heart" color={liked ? colors.wine : colors.ink} filled={liked} /></Animated.View>;
}
