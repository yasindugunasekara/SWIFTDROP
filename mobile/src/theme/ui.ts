import { Platform, StyleSheet } from 'react-native';
import { Colors } from './colors';

/** One type scale for every screen (system font, same weights as Home/Account). */
export const Type = {
  display: { fontSize: 24, fontWeight: '900' as const, color: Colors.textPrimary, letterSpacing: -0.5 },
  title: { fontSize: 17, fontWeight: '900' as const, color: Colors.textPrimary },
  section: { fontSize: 15, fontWeight: '800' as const, color: Colors.textPrimary },
  body: { fontSize: 14, color: Colors.textSubtle },
  bodyStrong: { fontSize: 14, fontWeight: '700' as const, color: Colors.textPrimary },
  label: { fontSize: 12, fontWeight: '700' as const, color: Colors.textSubtle },
  caption: { fontSize: 12, color: Colors.textSecondary },
  micro: { fontSize: 10, fontWeight: '800' as const, color: Colors.textMuted, textTransform: 'uppercase' as const, letterSpacing: 0.6 },
};

const cardShadow = Platform.select({
  web: { boxShadow: '0 2px 8px rgba(15, 23, 42, 0.04)' } as object,
  default: { shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.03, shadowRadius: 8, elevation: 2 },
});

export const ui = StyleSheet.create({
  screen: { flex: 1, backgroundColor: Colors.background },
  page: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 32, gap: 14 },
  card: { backgroundColor: Colors.surface, borderRadius: 20, padding: 16, borderWidth: 1, borderColor: Colors.border, gap: 6, ...cardShadow },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  input: { backgroundColor: '#f7f7fa', borderWidth: 1, borderColor: '#ededf2', borderRadius: 13, paddingHorizontal: 14, paddingVertical: 13, minHeight: 50, fontSize: 15, color: Colors.textPrimary },
  inputMultiline: { minHeight: 72, textAlignVertical: 'top' },
  primaryButton: { backgroundColor: Colors.primary, borderRadius: 14, minHeight: 52, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center' },
  primaryButtonText: { color: Colors.textInverse, fontSize: 16, fontWeight: '700' },
  secondaryButton: { backgroundColor: Colors.primaryLight, borderRadius: 14, paddingVertical: 11, paddingHorizontal: 16, alignItems: 'center', borderWidth: 1, borderColor: Colors.primaryBorder },
  secondaryButtonText: { color: Colors.primary, fontSize: 13, fontWeight: '800' },
  disabled: { opacity: 0.55 },
  link: { color: Colors.primary, fontSize: 13, fontWeight: '800' },
  error: { backgroundColor: Colors.dangerLight, color: '#b91c1c', fontSize: 13, borderRadius: 12, padding: 12, overflow: 'hidden' },
  success: { backgroundColor: Colors.successLight, color: '#047857', fontSize: 13, borderRadius: 12, padding: 12, overflow: 'hidden' },
  empty: { alignItems: 'center', paddingVertical: 36, gap: 8 },
  emptyIcon: { fontSize: 34 },
  chip: { backgroundColor: Colors.primaryLight, color: '#9a3412', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, fontSize: 11, fontWeight: '800', overflow: 'hidden', borderWidth: 1, borderColor: '#fed7aa' },
  iconCircle: { width: 36, height: 36, borderRadius: 18, backgroundColor: Colors.surface, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: Colors.borderDark },
});

/** Badge colours per parcel status, shared by Home, Orders and Track. */
export function statusTone(status: string): { bg: string; fg: string } {
  switch (status) {
    case 'DELIVERED': return { bg: Colors.successLight, fg: '#047857' };
    case 'FAILED': case 'CANCELLED': case 'RETURNED': return { bg: Colors.dangerLight, fg: '#b91c1c' };
    case 'OUT_FOR_DELIVERY': case 'IN_TRANSIT': case 'PICKED_UP': return { bg: Colors.infoLight, fg: '#1d4ed8' };
    default: return { bg: Colors.primaryLight, fg: '#c2410c' };
  }
}

export function formatStatus(status: string) {
  const text = status.replace(/_/g, ' ').toLowerCase();
  return text.charAt(0).toUpperCase() + text.slice(1);
}
