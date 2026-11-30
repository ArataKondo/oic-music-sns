import { useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { Animated, Easing } from 'react-native';
import { useReducedMotion } from '../hooks/use-reduced-motion';

export function ScreenTransition({route, children}: {route: string; children: ReactNode}) {
  const reduced = useReducedMotion();
  const progress = useRef(new Animated.Value(1)).current;
  useLayoutEffect(() => {
    if (reduced) {
      progress.setValue(1);
      return;
    }
    progress.setValue(0);
    const motion = Animated.timing(progress, {
      toValue: 1, duration: 200, easing: Easing.out(Easing.cubic), useNativeDriver: true,
    });
    motion.start();
    return () => motion.stop();
  }, [route, reduced, progress]);
  return <Animated.View style={{flex: 1, opacity: progress, transform: [{
    translateX: progress.interpolate({inputRange: [0, 1], outputRange: [24, 0]}),
  }]}}>{children}</Animated.View>;
}
