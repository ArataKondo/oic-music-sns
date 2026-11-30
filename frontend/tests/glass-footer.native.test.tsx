import { useState } from 'react';
import { AccessibilityInfo, Animated, PanResponder, Platform } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { GlassFooter } from '../src/components/glass-footer';

// Native optical rendering is covered by device checks, not the JS renderer.
jest.mock('expo-blur', () => ({
  BlurView: (props: object) => require('react').createElement(require('react-native').View, { ...props, testID: 'mock-blur' }),
}));
jest.mock('expo-glass-effect', () => ({
  GlassView: (props: object) => require('react').createElement(require('react-native').View, { ...props, testID: 'mock-native-glass' }),
  isGlassEffectAPIAvailable: jest.fn(() => false),
  isLiquidGlassAvailable: jest.fn(() => false),
}));

const listeners = new Map<string, (value: boolean) => void>();
const subscriptions: { remove: jest.Mock }[] = [];
const navigate = jest.fn();
const blurTarget = { current: null };

function Footer({ disabled = false }: { disabled?: boolean }) {
  const [selected, setSelected] = useState<'home' | 'posts' | 'profile'>('home');
  return <GlassFooter selected={selected} disabled={disabled} blurTarget={blurTarget}
    onNavigate={destination => { navigate(destination); setSelected(destination); }} />;
}

async function layout(width = 320, height = 72) {
  // Layout is an OS event; dispatch directly because RNTL treats a non-capturing responder as disabled.
  await act(async () => { screen.getByLabelText('主要画面').props.onLayout({ nativeEvent: { layout: { width, height } } }); });
}

async function preference(event: 'reduceMotionChanged' | 'reduceTransparencyChanged', value: boolean) {
  await act(async () => { listeners.get(event)?.(value); });
}

beforeEach(() => {
  listeners.clear();
  subscriptions.length = 0;
  navigate.mockClear();
  jest.replaceProperty(Platform, 'OS', 'ios');
  jest.mocked(isGlassEffectAPIAvailable).mockReturnValue(false);
  jest.mocked(isLiquidGlassAvailable).mockReturnValue(false);
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  jest.spyOn(AccessibilityInfo, 'isReduceTransparencyEnabled').mockResolvedValue(false);
  jest.spyOn(AccessibilityInfo, 'addEventListener').mockImplementation((event, handler) => {
    listeners.set(event, handler as (value: boolean) => void);
    const subscription = { remove: jest.fn(() => { listeners.delete(event); }) };
    subscriptions.push(subscription);
    return subscription;
  });
});

afterEach(() => { jest.restoreAllMocks(); });

test('keeps destination labels, selected state and the existing disabled navigation gate', async () => {
  await render(<Footer />);
  expect(screen.getByRole('tab', { name: 'ホーム' })).toBeSelected();
  await fireEvent.press(screen.getByRole('tab', { name: 'プロフィール' }));
  expect(navigate).toHaveBeenLastCalledWith('profile');
  expect(screen.getByRole('tab', { name: 'プロフィール' })).toBeSelected();
  expect(screen.getByRole('tab', { name: 'ホーム' })).not.toBeSelected();

  await screen.rerender(<Footer disabled />);
  expect(screen.getByRole('tab', { name: 'ホーム' })).toBeDisabled();
  expect(screen.getByRole('tab', { name: 'プロフィール' })).toBeDisabled();
  await fireEvent.press(screen.getByRole('tab', { name: 'ホーム' }));
  expect(navigate).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('tab', { name: 'プロフィール' })).toBeSelected();

  await screen.rerender(<Footer />);
  await fireEvent.press(screen.getByRole('tab', { name: 'ホーム' }));
  expect(navigate).toHaveBeenLastCalledWith('home');
  expect(screen.getByRole('tab', { name: 'ホーム' })).toBeSelected();
});

test('rapid taps retarget one unfinished animation to the latest selection and clean up on unmount', async () => {
  // Hold the tracking spring unfinished so taps arrive while motion is active.
  const spring = jest.spyOn(Animated, 'spring').mockImplementation(() => ({
    start: jest.fn(), stop: jest.fn(), reset: jest.fn(),
  }));
  await render(<Footer />);
  await layout();
  expect(spring).toHaveBeenCalledTimes(1);
  const [position, config] = spring.mock.calls[0]!;
  expect(config.toValue).toBeInstanceOf(Animated.Value);
  const destination = config.toValue as Animated.Value;
  const retarget = jest.spyOn(destination, 'setValue');
  const stop = jest.spyOn(position, 'stopAnimation');
  for (const name of ['プロフィール', 'ホーム', 'プロフィール', 'ホーム', 'プロフィール']) {
    await fireEvent.press(screen.getByRole('tab', { name }));
  }
  expect(screen.getByRole('tab', { name: 'プロフィール' })).toBeSelected();
  expect(retarget.mock.calls.map(([value]) => value)).toEqual([2, 0, 2, 0, 2]);
  expect(spring).toHaveBeenCalledTimes(1);
  expect(stop).not.toHaveBeenCalled();
  await screen.unmount();
  expect(stop).toHaveBeenCalled();
  expect(subscriptions).toHaveLength(2);
  subscriptions.forEach(subscription => expect(subscription.remove).toHaveBeenCalledTimes(1));
  expect(listeners.size).toBe(0);
});

test('live motion preferences override a stale initial query and resizing snaps to the current destination', async () => {
  let resolveMotion!: (value: boolean) => void;
  jest.mocked(AccessibilityInfo.isReduceMotionEnabled).mockReturnValueOnce(new Promise(resolve => { resolveMotion = resolve; }));
  const spring = jest.spyOn(Animated, 'spring').mockImplementation(() => ({
    start: jest.fn(), stop: jest.fn(), reset: jest.fn(),
  }));
  const snap = jest.spyOn(Animated.Value.prototype, 'setValue');
  await render(<Footer />);
  await layout();
  await preference('reduceMotionChanged', true);
  await act(async () => { resolveMotion(false); });
  await fireEvent.press(screen.getByRole('tab', { name: 'プロフィール' }));
  expect(spring).not.toHaveBeenCalled();
  expect(snap).toHaveBeenLastCalledWith(2);
  snap.mockRestore();

  await preference('reduceMotionChanged', false);
  expect(spring).toHaveBeenCalledTimes(1);
  const [position, config] = spring.mock.calls[0]!;
  const positionSnap = jest.spyOn(position, 'setValue');
  const destination = config.toValue as Animated.Value;
  const retarget = jest.spyOn(destination, 'setValue');
  spring.mockClear();
  await layout(500, 84);
  expect(spring).toHaveBeenCalledTimes(1);
  expect(spring).toHaveBeenLastCalledWith(position, expect.objectContaining({ toValue: destination }));
  expect(positionSnap).toHaveBeenLastCalledWith(2);
  expect(screen.getByTestId('footer-selection')).toHaveStyle({ width: (500 - 16 - 24) / 3, height: 68 });
  positionSnap.mockClear();
  await fireEvent.press(screen.getByRole('tab', { name: 'ホーム' }));
  expect(spring).toHaveBeenCalledTimes(1);
  expect(retarget).toHaveBeenLastCalledWith(0);
  expect(positionSnap).not.toHaveBeenCalled();
  spring.mockClear();
  await preference('reduceMotionChanged', true);
  expect(spring).not.toHaveBeenCalled();
  expect(positionSnap).toHaveBeenLastCalledWith(0);
});

test('uses native glass only when both iOS capabilities exist, then respects reduced transparency', async () => {
  const surfaces = (id: string) => screen.queryAllByTestId(id, { includeHiddenElements: true });
  jest.mocked(isGlassEffectAPIAvailable).mockReturnValue(true);
  jest.mocked(isLiquidGlassAvailable).mockReturnValue(true);
  await render(<Footer />);
  await layout();
  expect(surfaces('mock-native-glass')).toHaveLength(2);
  expect(surfaces('mock-blur')).toHaveLength(0);

  for (const [api, liquid] of [[false, true], [true, false]]) {
    jest.mocked(isGlassEffectAPIAvailable).mockReturnValue(api!);
    jest.mocked(isLiquidGlassAvailable).mockReturnValue(liquid!);
    await screen.rerender(<Footer />);
    expect(surfaces('mock-native-glass')).toHaveLength(0);
    expect(surfaces('mock-blur')).toHaveLength(2);
  }
  jest.mocked(isGlassEffectAPIAvailable).mockReturnValue(true);
  jest.mocked(isLiquidGlassAvailable).mockReturnValue(true);
  jest.replaceProperty(Platform, 'OS', 'android');
  await screen.rerender(<Footer />);
  expect(surfaces('mock-native-glass')).toHaveLength(0);
  expect(surfaces('mock-blur')).toHaveLength(2);

  await preference('reduceTransparencyChanged', true);
  expect(surfaces('mock-native-glass')).toHaveLength(0);
  expect(surfaces('mock-blur')).toHaveLength(0);
  expect(screen.getByRole('tab', { name: 'ホーム' })).toBeSelected();
});


test('footer supports dragging and quick flicks, cancels safely, and ignores vertical or disabled gestures', async () => {
  const create = jest.spyOn(PanResponder, 'create');
  await render(<Footer />);
  await layout();
  const handlers = create.mock.calls[0]![0];
  const event = {} as Parameters<NonNullable<typeof handlers.onPanResponderGrant>>[0];
  const gesture = (dx: number, vx = 0, dy = 0) => ({ dx, dy, vx, vy: 0, numberActiveTouches: 1,
    stateID: 1, moveX: dx, moveY: dy, x0: 0, y0: 0 });
  expect(handlers.onMoveShouldSetPanResponderCapture?.(event, gesture(10, 0, 30))).toBe(false);
  expect(handlers.onMoveShouldSetPanResponderCapture?.(event, gesture(20))).toBe(true);
  async function swipe(dx: number, vx = 0, cancel = false) {
    await act(async () => {
      handlers.onPanResponderGrant?.(event, gesture(0));
      handlers.onPanResponderMove?.(event, gesture(dx, vx));
      if (cancel) handlers.onPanResponderTerminate?.(event, gesture(dx, vx));
      else handlers.onPanResponderRelease?.(event, gesture(dx, vx));
    });
  }
  await swipe(120);
  expect(screen.getByRole('tab', { name: '投稿' })).toBeSelected();
  await swipe(-15, -1);
  expect(screen.getByRole('tab', { name: 'ホーム' })).toBeSelected();
  await swipe(15);
  await swipe(120, 0, true);
  expect(navigate).toHaveBeenCalledTimes(2);
  await screen.rerender(<Footer disabled />);
  expect(handlers.onMoveShouldSetPanResponderCapture?.(event, gesture(120))).toBe(false);
  await swipe(120);
  expect(navigate).toHaveBeenCalledTimes(2);
});
