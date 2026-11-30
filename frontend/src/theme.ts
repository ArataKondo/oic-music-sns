import { Platform, StyleSheet } from 'react-native';
import type { ViewStyle } from 'react-native';

export const colors = {
  wine: '#801e36', wineDark: '#64172a', soft: '#e9dce2', ink: '#29242d', muted: '#655d69',
  line: '#d5cdd6', paper: '#fdfafb', canvas: '#ece8ec', disabled: '#c8aeb7', error: '#f3e1e5',
};

// One light source at the upper left, shared by every surface. Older Android
// versions retain borders/selection colors when native inset shadows are unavailable.
function relief(inset = false, compact = false): ViewStyle {
  const offset = inset ? 3 : compact ? 3 : 6;
  if (Platform.OS === 'android' && Number(Platform.Version) < (inset ? 29 : 28)) {
    return { elevation: inset ? 0 : 3, borderWidth: 1, borderColor: colors.line };
  }
  return { boxShadow: [
    { offsetX: offset, offsetY: offset, blurRadius: inset ? 7 : compact ? 8 : 15, color: '#c9c0cd', inset },
    { offsetX: -offset, offsetY: -offset, blurRadius: inset ? 7 : compact ? 8 : 15, color: '#ffffff', inset },
  ] };
}
const raised = relief();
const smallRaised = relief(false, true);
const recessed = relief(true);

export const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.canvas },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 20, padding: 28 },
  scroll: { flex: 1 },
  content: { padding: 24, gap: 28, paddingBottom: 36, width: '100%', maxWidth: 620, alignSelf: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' },
  section: { gap: 20 },
  panel: { ...raised, borderRadius: 24, padding: 18, gap: 16, backgroundColor: colors.canvas },
  heading: { fontSize: 18, fontWeight: '600', color: colors.ink },
  title: { fontSize: 28, fontWeight: '600', color: colors.ink },
  text: { fontSize: 14, color: colors.ink, lineHeight: 22 },
  muted: { fontSize: 12, color: colors.muted, lineHeight: 19 },
  exchangeHeader: { width: '100%', maxWidth: 620, alignSelf: 'center', alignItems: 'flex-start',
    paddingHorizontal: 24, paddingTop: 8, paddingBottom: 10, gap: 8 },
  roundBackButton: { ...smallRaised, width: 48, height: 48, borderRadius: 24, backgroundColor: colors.canvas,
    alignItems: 'center', justifyContent: 'center' },
  brand: { fontSize: 27, fontWeight: '600', color: colors.wineDark, letterSpacing: -0.7 },
  button: { ...smallRaised, minHeight: 48, paddingHorizontal: 18, paddingVertical: 13, borderRadius: 18, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8, backgroundColor: colors.wine },
  secondaryButton: { backgroundColor: colors.canvas },
  buttonText: { fontSize: 14, fontWeight: '600', color: colors.paper, textAlign: 'center' },
  secondaryText: { color: colors.wineDark },
  disabled: { opacity: 0.48, boxShadow: [], elevation: 0 },
  pressed: { ...recessed, transform: [{ scale: 0.98 }] },
  primaryPressed: { boxShadow: [], elevation: 0, backgroundColor: colors.wineDark, transform: [{ scale: 0.98 }] },
  option: { ...smallRaised, backgroundColor: colors.canvas, borderWidth: 1, borderColor: colors.canvas, borderRadius: 18, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60 },
  optionSelected: { ...recessed, backgroundColor: colors.soft, borderColor: colors.wine },
  noticeText: { color: colors.wineDark, fontSize: 13, lineHeight: 20 },
  error: { ...recessed, backgroundColor: colors.error, borderWidth: 1, borderColor: '#b56c80', borderRadius: 20, padding: 18, gap: 16 },
  bottomOverlay: { position: 'absolute', bottom: 0, left: 0, right: 0 },
});
