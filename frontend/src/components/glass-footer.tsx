import { useReducedMotion } from '../hooks/use-reduced-motion';
import { feedback } from '../services/feedback';
import { FeedbackPressable } from './feedback-pressable';
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ComponentRef, RefObject } from 'react';
import { AccessibilityInfo, Animated, PanResponder, Platform, StyleSheet, Text, View } from 'react-native';
import { BlurView } from 'expo-blur';
import { GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { Icon } from './ui';
import { colors } from '../theme';

type Destination = 'home' | 'posts' | 'profile';
type BlurTarget = RefObject<ComponentRef<typeof View> | null>;
const INSET = 8;
const GAP = 12;
const destinations = [
  { screen: 'home', label: 'ホーム', icon: 'home' },
  { screen: 'posts', label: '投稿', icon: 'record' },
  { screen: 'profile', label: 'プロフィール', icon: 'user' },
] as const;

function useGlassAccessibility() {
  // Avoid starting motion before the system preference is known.
  const reduceMotion = useReducedMotion();
  const [reduceTransparency, setReduceTransparency] = useState(false);
  useEffect(() => {
    let active = true;
    let transparencyChanged = false;
    const transparency = AccessibilityInfo.addEventListener('reduceTransparencyChanged', value => {
      transparencyChanged = true;
      setReduceTransparency(value);
    });
    if (Platform.OS === 'ios') {
      void AccessibilityInfo.isReduceTransparencyEnabled().then(value => {
        if (active && !transparencyChanged) setReduceTransparency(value);
      }).catch(() => {});
    }
    return () => { active = false; transparency.remove(); };
  }, []);
  return { reduceMotion, reduceTransparency };
}

// Existing SVG support supplies the specular face and a fine, uneven glass rim.
// Blur is real backdrop sampling; this overlay only adds reflected light.
function Reflection({ selected = false }: { selected?: boolean }) {
  const id = useId().replace(/:/g, '');
  return <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" accessible={false}>
    <Defs>
      <LinearGradient id={`${id}-face`} x1="0%" y1="0%" x2="75%" y2="100%">
        <Stop offset="0" stopColor="#ffffff" stopOpacity={selected ? 0.7 : 0.42} />
        <Stop offset="0.46" stopColor="#ffffff" stopOpacity={0.08} />
        <Stop offset="0.72" stopColor={selected ? colors.wine : '#a69aa8'} stopOpacity={0.035} />
        <Stop offset="1" stopColor="#ffffff" stopOpacity={selected ? 0.45 : 0.2} />
      </LinearGradient>
      <LinearGradient id={`${id}-rim`} x1="15%" y1="0%" x2="85%" y2="100%">
        <Stop offset="0" stopColor="#ffffff" stopOpacity={0.95} />
        <Stop offset="0.4" stopColor="#ffffff" stopOpacity={0.35} />
        <Stop offset="0.7" stopColor="#ac95a0" stopOpacity={0.22} />
        <Stop offset="1" stopColor="#ffffff" stopOpacity={0.8} />
      </LinearGradient>
    </Defs>
    <Rect x="0.5" y="0.5" width="99.5%" height="98.5%" rx={selected ? 20.5 : 27.5}
      fill={`url(#${id}-face)`} stroke={`url(#${id}-rim)`} strokeWidth={1} />
  </Svg>;
}

function GlassSurface({ blurTarget, nativeGlass, opaque, selected = false }: {
  blurTarget: BlurTarget; nativeGlass: boolean; opaque: boolean; selected?: boolean;
}) {
  return <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    style={[StyleSheet.absoluteFill, glass.surface, selected && glass.selectionSurface,
      opaque && { backgroundColor: selected ? '#f7eef1' : '#fdfafb' }]}>
    {!opaque && (nativeGlass
      ? <GlassView style={[StyleSheet.absoluteFill, { borderRadius: selected ? 21 : 28 }]} glassEffectStyle="regular" colorScheme="light"
          tintColor={selected ? '#ffffff26' : '#ffffff10'} />
      : <BlurView style={StyleSheet.absoluteFill} blurTarget={blurTarget}
          blurMethod="dimezisBlurViewSdk31Plus" intensity={selected ? 42 : 50} tint="systemUltraThinMaterialLight" />)}
    {!opaque && <View style={[StyleSheet.absoluteFill, { backgroundColor: selected ? '#ffffff32' : '#ffffff20' }]} />}
    <Reflection selected={selected} />
  </View>;
}

export function GlassFooter({ selected, disabled, onNavigate, blurTarget }: {
  selected: Destination; disabled: boolean; onNavigate: (screen: Destination) => void; blurTarget: BlurTarget;
}) {
  const [width, setWidth] = useState(0);
  const [height, setHeight] = useState(72);
  const { reduceMotion, reduceTransparency } = useGlassAccessibility();
  const nativeGlass = Platform.OS === 'ios' && isGlassEffectAPIAvailable() && isLiquidGlassAvailable();
  const last = destinations.length - 1;
  const target = destinations.findIndex(tab => tab.screen === selected);
  function navigate(index: number) {
    const tab = destinations[index];
    if (tab) onNavigate(tab.screen);
  }
  const position = useRef(new Animated.Value(target)).current;
  const destination = useRef(new Animated.Value(target)).current;
  const tracking = useRef(false);
  const lastWidth = useRef(0);
  const itemWidth = Math.max(0, (width - INSET * 2 - GAP * last) / destinations.length);

  useLayoutEffect(() => {
    if (!width) return;
    if (reduceMotion || lastWidth.current !== width || !tracking.current) {
      position.stopAnimation();
      destination.setValue(target);
      position.setValue(target);
      tracking.current = !reduceMotion;
      if (tracking.current) {
        // Keep a native tracking spring alive; taps update only its destination.
        // No queued sequences, per-tap driver replacement or completion callbacks.
        Animated.spring(position, {
          toValue: destination, stiffness: 260, damping: 18, mass: 1,
          useNativeDriver: true, isInteraction: false,
        }).start();
      }
    } else {
      destination.setValue(target);
    }
    lastWidth.current = width;
  }, [destination, position, reduceMotion, target, width]);
  useEffect(() => () => position.stopAnimation(), [position]);

  // Allow a small spring recoil within the 8px gutter instead of a hard edge stop.
  const distance = itemWidth + GAP;
  const gestureContext = useRef({ disabled, target, distance, reduceMotion, navigate, last, width });
  gestureContext.current = { disabled, target, distance, reduceMotion, navigate, last, width };
  const dragStart = useRef(target);
  const pan = useMemo(() => {
    const moveTo = (value: number) => {
      if (gestureContext.current.reduceMotion) position.setValue(value);
      else destination.setValue(value);
    };
    return PanResponder.create({
      onMoveShouldSetPanResponderCapture: (_, gesture) => !gestureContext.current.disabled
        && gestureContext.current.width > 0 && gesture.numberActiveTouches === 1
        && Math.abs(gesture.dx) > 8 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.3,
      onPanResponderGrant: () => { dragStart.current = gestureContext.current.target; },
      onPanResponderMove: (_, gesture) => {
        const current = gestureContext.current;
        if (current.disabled || gesture.numberActiveTouches !== 1) return;
        moveTo(Math.max(0, Math.min(current.last, dragStart.current + gesture.dx / current.distance)));
      },
      onPanResponderRelease: (_, gesture) => {
        const current = gestureContext.current;
        // Project a short flick forward; a slow drag settles in the nearest segment.
        const projected = dragStart.current + (gesture.dx + gesture.vx * 140) / current.distance;
        const next = current.disabled ? current.target : Math.max(0, Math.min(current.last, Math.round(projected)));
        moveTo(next);
        if (next !== current.target) { feedback('selection'); current.navigate(next); }
      },
      onPanResponderTerminate: () => moveTo(gestureContext.current.target),
      onPanResponderTerminationRequest: () => true,
    });
  }, [destination, position]);
  const translateX = position.interpolate({
    inputRange: [-0.16, 0, last, last + 0.16], outputRange: [-4, 0, last * distance, last * distance + 4], extrapolate: 'clamp',
  });
  // Stretch only in transit; restore the original size at both ends.
  const scaleX = position.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 1.045, 1], extrapolate: 'clamp' });
  const scaleY = position.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 0.96, 1], extrapolate: 'clamp' });

  return <View style={glass.container} pointerEvents="box-none">
    <View style={glass.track} accessibilityLabel="主要画面" {...pan.panHandlers}
      onLayout={({ nativeEvent: { layout } }) => { setWidth(layout.width); setHeight(layout.height); }}>
      <GlassSurface blurTarget={blurTarget} nativeGlass={nativeGlass} opaque={reduceTransparency} />
      {width > 0 && <Animated.View pointerEvents="none" testID="footer-selection" style={[
        glass.indicator, { width: itemWidth, height: height - INSET * 2, transform: [{ translateX }, { scaleX }, { scaleY }] },
      ]}>
        <GlassSurface blurTarget={blurTarget} nativeGlass={nativeGlass} opaque={reduceTransparency} selected />
      </Animated.View>}
      {destinations.map((destination, index) => {
        const active = selected === destination.screen;
        const color = active ? colors.wine : colors.muted;
        return <FeedbackPressable pressFeedback={false} feedbackKind={active ? false : 'selection'} key={destination.screen} accessibilityRole="tab" accessibilityLabel={destination.label}
          accessibilityHint="タップ、またはフッターを左右にスライドして切り替え"
          accessibilityState={{ selected: active, disabled }} disabled={disabled} onPress={() => { if (!active) navigate(index); }}
          style={({ pressed }) => [glass.item, disabled && glass.disabled, pressed && glass.pressed]}>
          <Icon name={destination.icon} color={color} />
          <Text style={[glass.label, { color }]}>{destination.label}</Text>
        </FeedbackPressable>;
      })}
    </View>
  </View>;
}

const glass = StyleSheet.create({
  container: { paddingHorizontal: 22, paddingVertical: 14 },
  track: {
    flexDirection: 'row', padding: INSET, gap: GAP, borderRadius: 28,
    width: '100%', maxWidth: 572, alignSelf: 'center',
    shadowColor: '#49313c', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.12, shadowRadius: 14,
    ...(Platform.OS === 'android' && Number(Platform.Version) >= 28 ? {
      boxShadow: [{ offsetX: 0, offsetY: 6, blurRadius: 14, color: '#49313c1f' }],
    } : {}),
  },
  surface: { borderRadius: 28, overflow: 'hidden' },
  selectionSurface: { borderRadius: 21 },
  indicator: {
    position: 'absolute', left: INSET, top: INSET, borderRadius: 21,
    shadowColor: '#57333f', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.16, shadowRadius: 6,
    // elevation is deliberately omitted: it can draw the bubble above the tab icons on Android.
    ...(Platform.OS === 'android' && Number(Platform.Version) >= 28 ? {
      boxShadow: [{ offsetX: 0, offsetY: 3, blurRadius: 8, color: '#57333f26' }],
    } : {}),
  },
  item: { flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: 5, borderRadius: 21, paddingVertical: 4 },
  label: { fontSize: 11 },
  disabled: { opacity: 0.48 },
  pressed: { opacity: 0.65 },
});
