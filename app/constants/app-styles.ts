import { StyleSheet } from 'react-native'

export const colors = {
  bg: '#0b0d10',
  card: '#151920',
  border: '#262c36',
  text: '#e8ecf1',
  muted: '#8a94a3',
  accent: '#7c5cff',
  brand: '#4fd9ea',
  danger: '#ff6b6b',
  success: '#3ddc84',
  warn: '#ffb84d',
  grey: '#9aa3ad',
}

export const verdictColor = {
  SELL: colors.danger,
  BURN: colors.grey,
  KEEP: colors.success,
  REVIEW: colors.warn,
} as const

export const appStyles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  scroll: { padding: 16, gap: 14, paddingBottom: 120 },
  stack: { gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  card: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    gap: 6,
  },
  title: { color: colors.text, fontSize: 22, fontWeight: '700' },
  h2: { color: colors.text, fontSize: 16, fontWeight: '600' },
  big: { color: colors.danger, fontSize: 44, fontWeight: '800', letterSpacing: -1 },
  text: { color: colors.text, fontSize: 14 },
  muted: { color: colors.muted, fontSize: 13 },
  link: { color: colors.accent, fontSize: 13, textDecorationLine: 'underline' },
  textDanger: { color: colors.danger },
  textSuccess: { color: colors.success },
  input: {
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 10,
    color: colors.text,
    padding: 12,
  },
  banner: { backgroundColor: '#3a2a00', borderRadius: 10, padding: 10 },
})
