import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable } from 'react-native';
import type { PressableProps } from 'react-native';
import { feedback } from '../services/feedback';
import type { Feedback } from '../services/feedback';
import { useReducedMotion } from '../hooks/use-reduced-motion';

const NativePressable = Animated.createAnimatedComponent(Pressable);
export function FeedbackPressable({ feedbackKind = 'light', pressFeedback = true, style, disabled, onPress, onPressIn, onPressOut, children, ...props }: PressableProps & {
  feedbackKind?: Feedback | false; pressFeedback?: boolean;
}) {
  const reduced = useReducedMotion();
  const scale = useRef(new Animated.Value(1)).current;
  const [pressed, setPressed] = useState(false);
  const softTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const clearSoft = () => { clearTimeout(softTimer.current); softTimer.current = undefined; };
  useEffect(() => { if (reduced || disabled) { scale.stopAnimation(); scale.setValue(1); clearSoft(); } }, [reduced, disabled, scale]);
  useEffect(() => () => { clearSoft(); scale.stopAnimation(); }, [scale]);
  const animate = (down: boolean) => {
    scale.stopAnimation();
    if (reduced) { scale.setValue(1); return; }
    if (down) Animated.timing(scale, { toValue: 0.97, duration: 65, useNativeDriver: true }).start();
    else Animated.spring(scale, { toValue: 1, stiffness: 420, damping: 24, mass: 0.6, useNativeDriver: true, isInteraction: false }).start();
  };
  return <NativePressable {...props} disabled={disabled}
    style={[typeof style === 'function' ? style({ pressed }) : style, { transform: [{ scale }] }]}
    onPressIn={event => {
      if (disabled) return;
      setPressed(true); animate(true);
      // Quick taps get only a click; a deliberate press also gets a soft indentation.
      clearSoft();
      if (pressFeedback) softTimer.current = setTimeout(() => feedback('soft'), 100);
      onPressIn?.(event);
    }}
    onPressOut={event => { clearSoft(); setPressed(false); animate(false); onPressOut?.(event); }}
    onPress={event => { if (disabled) return; clearSoft(); if (feedbackKind) feedback(feedbackKind); onPress?.(event); }}>
    {typeof children === 'function' ? children({ pressed }) : children}
  </NativePressable>;
}
