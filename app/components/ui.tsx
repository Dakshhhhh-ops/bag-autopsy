import { ReactNode, useRef, useState } from 'react'
import { ActivityIndicator, Linking, Pressable, Text, View } from 'react-native'
import { appStyles, colors, fonts, radii, space, type, verdictColor } from '@/constants/app-styles'
import { Network, Verdict } from '@/lib/types'
import { actionErrorText } from '@/lib/wallet-errors'

export function Btn({
  title,
  onPress,
  disabled,
  kind = 'primary',
  busy,
  label,
  selected,
}: {
  title: string
  /** Screen-reader name when the visible title alone is not clear. */
  label?: string
  onPress: () => void
  disabled?: boolean
  kind?: 'primary' | 'ghost' | 'danger'
  busy?: boolean
  /** For toggle groups: tells screen readers which option is active. */
  selected?: boolean
}) {
  const off = !!disabled && !busy
  const fill = off
    ? colors.raised
    : kind === 'primary'
      ? colors.lamp
      : kind === 'danger'
        ? colors.dangerFill
        : 'transparent'
  const ink = off ? colors.muted : kind === 'primary' ? colors.tagInk : kind === 'danger' ? colors.white : colors.text
  const edge = kind === 'ghost' ? (selected ? colors.lamp : colors.borderStrong) : fill
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label ?? title}
      accessibilityState={{ disabled: !!disabled || !!busy, busy: !!busy, selected }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => ({
        backgroundColor: pressed && kind === 'ghost' ? colors.raised : fill,
        borderColor: edge,
        borderWidth: 1,
        borderRadius: radii.m,
        paddingVertical: 14,
        paddingHorizontal: space.l,
        minHeight: 52,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed && kind !== 'ghost' ? 0.85 : 1,
      })}
    >
      {busy ? (
        <ActivityIndicator color={ink} />
      ) : (
        <Text style={[type.button, { color: ink, textAlign: 'center' }]}>{title}</Text>
      )}
    </Pressable>
  )
}

/** The verdict as a manila toe tag: punched hole ringed in the verdict colour, mono ink. */
export function Chip({ verdict }: { verdict: Verdict | 'STUCK' }) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        backgroundColor: colors.tag,
        borderRadius: radii.tag,
        paddingLeft: 6,
        paddingRight: space.xs,
        paddingVertical: 4,
        minHeight: 24,
      }}
    >
      <View
        style={{
          width: 8,
          height: 8,
          borderRadius: radii.pill,
          backgroundColor: colors.bg,
          borderWidth: 2,
          borderColor: verdictColor[verdict],
        }}
      />
      <Text style={[type.label, { color: colors.tagInk, fontFamily: fonts.monoSemi }]}>{verdict}</Text>
    </View>
  )
}

/** Small status dot used before status lines and transaction lines. */
export function Dot({ color, size = 8 }: { color: string; size?: number }) {
  return <View style={{ width: size, height: size, borderRadius: radii.pill, backgroundColor: color }} />
}

/** Rail banner: demo/fallback notices (warn) and hard errors (danger). */
export function Banner({ children, tone = 'warn' }: { children: ReactNode; tone?: 'warn' | 'danger' }) {
  return (
    <View
      accessibilityRole="alert"
      style={[appStyles.banner, { borderLeftColor: tone === 'danger' ? colors.danger : colors.warn }]}
    >
      <Text style={appStyles.bannerText}>{children}</Text>
    </View>
  )
}

export function Link({ url, children }: { url: string; children: ReactNode }) {
  return (
    <Text accessibilityRole="link" style={appStyles.link} onPress={() => void Linking.openURL(url)}>
      {children}
    </Text>
  )
}

/** Required on every screen that shows CoinGecko / GeckoTerminal data. */
export function Attribution() {
  return (
    <View style={{ gap: space.xs, alignItems: 'center', paddingVertical: space.s }}>
      <Link url="https://www.coingecko.com/en/api">Data provided by CoinGecko API</Link>
      <Link url="https://www.geckoterminal.com">On-chain data powered by GeckoTerminal</Link>
    </View>
  )
}

export type Status = { ok: boolean; text: string; action?: string } | null

/** Runs an async action once at a time and keeps its outcome for inline display. */
/** `network` turns known wallet failures into plain messages. */
export function useAction(network?: Network) {
  const [busy, setBusy] = useState<string | null>(null)
  const [status, setStatus] = useState<Status>(null)
  // a ref, not state: a second tap in the same render would still see busy === null
  const running = useRef(false)
  async function run(name: string, fn: () => Promise<string | void>) {
    if (running.current) return
    running.current = true
    setBusy(name)
    setStatus(null)
    try {
      const text = await fn()
      if (text) setStatus({ ok: true, text, action: name })
    } catch (e) {
      setStatus({ ok: false, text: actionErrorText(name, e, network), action: name })
    } finally {
      running.current = false
      setBusy(null)
    }
  }
  return { busy, status, setStatus, run }
}

export function StatusLine({ status }: { status: Status }) {
  if (!status) return null
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: space.s }}>
      <View style={{ paddingTop: 7 }}>
        <Dot color={status.ok ? colors.success : colors.danger} />
      </View>
      <Text
        style={[appStyles.text, { flex: 1 }, status.ok ? appStyles.textSuccess : appStyles.textDanger]}
        accessibilityLiveRegion="polite"
      >
        {status.text}
      </Text>
    </View>
  )
}
