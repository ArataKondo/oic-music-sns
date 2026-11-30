import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';

export type Feedback = 'soft' | 'light' | 'medium' | 'selection' | 'success' | 'error';
let last = -Infinity;
// Never queue vibrations or fall back to a synthetic vibration pattern.
export function feedback(kind: Feedback) {
  if (Platform.OS !== 'ios' && Platform.OS !== 'android') return;
  const now = Date.now();
  if (now - last < 65 && kind !== 'success' && kind !== 'error') return;
  last = now;
  try {
    const result = Platform.OS === 'android'
      ? Haptics.performAndroidHapticsAsync({
          soft: Haptics.AndroidHaptics.Segment_Frequent_Tick,
          light: Haptics.AndroidHaptics.Keyboard_Tap,
          medium: Haptics.AndroidHaptics.Context_Click,
          selection: Haptics.AndroidHaptics.Segment_Tick,
          success: Haptics.AndroidHaptics.Confirm,
          error: Haptics.AndroidHaptics.Reject,
        }[kind])
      : kind === 'selection' ? Haptics.selectionAsync()
        : kind === 'success' || kind === 'error'
          ? Haptics.notificationAsync(kind === 'success' ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error)
          : Haptics.impactAsync({ soft: Haptics.ImpactFeedbackStyle.Soft, light: Haptics.ImpactFeedbackStyle.Light, medium: Haptics.ImpactFeedbackStyle.Medium }[kind]);
    void result.catch(() => {});
  } catch { /* Unsupported hardware must never interrupt an action. */ }
}
