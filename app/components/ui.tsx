import { ReactNode, useRef, useState } from 'react'
import { ActivityIndicator, Linking, Pressable, Text, View } from 'react-native'
import { appStyles, colors, verdictColor } from '@/constants/app-styles'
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
  const bg = kind === 'primary' ? colors.accent : kind === 'danger' ? colors.danger : 'transparent'
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label ?? title}
      accessibilityState={{ disabled: !!disabled || !!busy, busy: !!busy, selected }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => ({
        backgroundColor: bg,
        borderColor: kind === 'ghost' ? colors.border : bg,
        borderWidth: 1,
        borderRadius: 12,
        paddingVertical: 13,
        paddingHorizontal: 16,
        minHeight: 48,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: disabled ? 0.4 : pressed ? 0.8 : 1,
      })}
    >
      {busy ? (
        <ActivityIndicator color={colors.text} />
      ) : (
        <Text style={{ color: kind === 'ghost' ? colors.text : '#fff', fontWeight: '700' }}>{title}</Text>
      )}
    </Pressable>
  )
}

export function Chip({ verdict }: { verdict: Verdict }) {
  const c = verdictColor[verdict]
  return (
    <View
      style={{
        borderColor: c,
        borderWidth: 1,
        borderRadius: 999,
        paddingHorizontal: 8,
        paddingVertical: 3,
        backgroundColor: c + '22',
      }}
    >
      <Text style={{ color: c, fontSize: 12, fontWeight: '800' }}>{verdict}</Text>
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
    <View style={{ gap: 4, alignItems: 'center', paddingVertical: 8 }}>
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
  return <Text style={[appStyles.text, status.ok ? appStyles.textSuccess : appStyles.textDanger]}>{status.text}</Text>
}
