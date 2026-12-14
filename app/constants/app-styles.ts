import { StyleSheet, TextStyle, ViewStyle } from 'react-native'

// Tokens: see DESIGN.md. Text colours pass 4.5:1 on bg, card and raised.
export const colors = {
  bg: '#07090C',
  card: '#0E1217',
  raised: '#151A21',
  border: '#1E252E',
  borderStrong: '#2C3541',
  edge: '#29313B',
  text: '#ECEEF0',
  muted: '#939DA8',
  steel: '#AEB7C0',
  lamp: '#F4E9CF',
  tag: '#E6D9B8',
  tagInk: '#1B1813',
  accent: '#F4E9CF',
  brand: '#F4E9CF',
  danger: '#FF6E61',
  dangerFill: '#C8372B',
  dangerWash: 'rgba(255,110,97,0.08)',
  success: '#4FD99A',
  warn: '#F2B04C',
  review: '#8DB4DE',
  grey: '#AEB7C0',
  white: '#FFFFFF',
}

export const verdictColor = {
  SELL: colors.warn,
  BURN: colors.danger,
  KEEP: colors.success,
  REVIEW: colors.review,
  // display-only chip for a REVIEW bag stuck in a thin pool; amber like SELL (no separate token in DESIGN.md)
  STUCK: colors.warn,
} as const

/** Family names match the keys loaded in app/_layout.tsx; weight lives in the name, so never set fontWeight. */
export const fonts = {
  sans: 'InstrumentSans-Regular',
  sansMedium: 'InstrumentSans-Medium',
  sansSemi: 'InstrumentSans-SemiBold',
  sansBold: 'InstrumentSans-Bold',
  mono: 'IBMPlexMono-Regular',
  monoMedium: 'IBMPlexMono-Medium',
  monoSemi: 'IBMPlexMono-SemiBold',
}

export const space = { xxs: 4, xs: 8, s: 12, m: 16, l: 20, xl: 24, xxl: 32, xxxl: 48 }
export const radii = { tag: 3, s: 8, m: 12, l: 20, pill: 999 }

export const type = {
  display: {
    fontFamily: fonts.sansSemi,
    fontSize: 56,
    lineHeight: 62,
    letterSpacing: -2,
    fontVariant: ['tabular-nums'],
  },
  title: { fontFamily: fonts.sansSemi, fontSize: 26, lineHeight: 32, letterSpacing: -0.6 },
  h2: { fontFamily: fonts.sansSemi, fontSize: 17, lineHeight: 22, letterSpacing: -0.2 },
  body: { fontFamily: fonts.sans, fontSize: 15, lineHeight: 22 },
  bodyStrong: { fontFamily: fonts.sansMedium, fontSize: 15, lineHeight: 22 },
  small: { fontFamily: fonts.sans, fontSize: 13, lineHeight: 19 },
  label: { fontFamily: fonts.monoMedium, fontSize: 11, lineHeight: 14, letterSpacing: 1.2, textTransform: 'uppercase' },
  num: {
    fontFamily: fonts.monoMedium,
    fontSize: 15,
    lineHeight: 20,
    letterSpacing: -0.2,
    fontVariant: ['tabular-nums'],
  },
  numSmall: { fontFamily: fonts.mono, fontSize: 12, lineHeight: 17 },
  button: { fontFamily: fonts.sansSemi, fontSize: 15, lineHeight: 20 },
} satisfies Record<string, TextStyle>

export const elevation = {
  card: { borderWidth: 1, borderColor: colors.border, borderTopColor: colors.edge },
  hero: {
    borderWidth: 1,
    borderColor: colors.border,
    borderTopColor: colors.edge,
    // the examination lamp: one warm cone from the top of the card
    backgroundImage: 'radial-gradient(ellipse at 50% 0%, rgba(255,236,196,0.10) 0%, rgba(255,236,196,0) 70%)',
    boxShadow: '0px 12px 32px rgba(0,0,0,0.45)',
  },
  bar: { borderTopWidth: 1, borderTopColor: colors.border, boxShadow: '0px -12px 24px rgba(0,0,0,0.55)' },
} satisfies Record<string, ViewStyle>

export const appStyles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  scroll: { paddingHorizontal: space.m, paddingTop: space.m, gap: space.xl, paddingBottom: 140 },
  stack: { gap: space.s },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  card: {
    backgroundColor: colors.card,
    ...elevation.card,
    borderRadius: radii.l,
    padding: space.l,
    gap: space.xs,
  },
  hero: {
    backgroundColor: colors.card,
    ...elevation.hero,
    borderRadius: radii.l,
    padding: space.l,
    paddingTop: space.xl,
    gap: space.s,
  },
  /** One surface holding hairline-separated rows. */
  sheet: { backgroundColor: colors.card, ...elevation.card, borderRadius: radii.l, overflow: 'hidden' },
  divider: { height: 1, backgroundColor: colors.border },
  title: { color: colors.text, ...type.title },
  h2: { color: colors.text, ...type.h2 },
  big: { color: colors.danger, ...type.display },
  text: { color: colors.text, ...type.body },
  muted: { color: colors.muted, ...type.small },
  label: { color: colors.steel, ...type.label },
  num: { color: colors.text, ...type.num },
  numSmall: { color: colors.steel, ...type.numSmall },
  link: { color: colors.lamp, ...type.small, textDecorationLine: 'underline' },
  textDanger: { color: colors.danger },
  textSuccess: { color: colors.success },
  input: {
    backgroundColor: colors.raised,
    borderColor: colors.borderStrong,
    borderWidth: 1,
    borderRadius: radii.s,
    color: colors.text,
    ...type.num,
    paddingHorizontal: space.m,
    paddingVertical: space.s,
    minHeight: 52,
  },
  banner: {
    backgroundColor: colors.raised,
    borderRadius: radii.s,
    borderLeftWidth: 3,
    borderLeftColor: colors.warn,
    paddingVertical: space.s,
    paddingHorizontal: 14,
  },
  bannerText: { color: colors.text, ...type.small },
})
