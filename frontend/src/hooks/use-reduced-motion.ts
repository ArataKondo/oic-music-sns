import { useSyncExternalStore } from 'react';
import { AccessibilityInfo } from 'react-native';
let reduced = true;
const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) start();
  return () => { listeners.delete(listener); if (!listeners.size) stop?.(); };
}
let stop: (() => void) | undefined;
function start() {
  let active = true;
  let changed = false;
  const update = (value: boolean) => { reduced = value; listeners.forEach(listener => listener()); };
  const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', value => { changed = true; update(value); });
  void AccessibilityInfo.isReduceMotionEnabled().then(value => { if (active && !changed) update(value); }).catch(() => {});
  stop = () => { active = false; subscription.remove(); reduced = true; };
}
export function useReducedMotion() { return useSyncExternalStore(subscribe, () => reduced, () => true); }
