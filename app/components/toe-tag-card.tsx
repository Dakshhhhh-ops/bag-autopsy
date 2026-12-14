import { ComponentRef, Ref } from 'react'
import { Text, View } from 'react-native'
import { appStyles, colors, radii, space, verdictColor } from '@/constants/app-styles'
import { ToeTag } from '@/components/toe-tag'
import { pnlBreakdown, toeTagLines } from '@/lib/summary'
import { Position, PositionsResponse } from '@/lib/types'
import { ellipsify } from '@/utils/ellipsify'

const ring = (v: string) => verdictColor[v as keyof typeof verdictColor] ?? colors.review

/** The shareable report card. collapsable={false} keeps the native view so view-shot can capture it. */
export function ToeTagCard({
  ref,
  data,
  rows,
  width,
  label,
  signedLine,
}: {
  ref: Ref<ComponentRef<typeof View>>
  data: PositionsResponse
  rows: Position[]
  width: number
  label: string
  signedLine: string | null
}) {
  const { hero, lines, chips } = toeTagLines(data, rows)
  const net = pnlBreakdown(rows)?.net ?? 0
  const tone = net < 0 ? colors.danger : net > 0 ? colors.success : colors.lamp
  const at = new Date((data.snapshot && data.captured_at) || data.generated_at)
  const date = isNaN(at.getTime())
    ? ''
    : ` · ${at.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`
  return (
    <View
      ref={ref}
      collapsable={false}
      accessible
      accessibilityLabel={[hero, ...lines].join('. ')}
      // minHeight, not a fixed 4:5, so text at a large font scale grows the card instead of being cut off
      style={[appStyles.hero, { width, minHeight: width * 1.25, backgroundColor: colors.bg, borderRadius: radii.l }]}
    >
      <Text style={appStyles.label}>
        Bag autopsy · {ellipsify(data.wallet, 4)}
        {date}
      </Text>
      <Text
        style={[appStyles.big, { fontSize: 36, lineHeight: 42, color: tone }]}
        numberOfLines={2}
        adjustsFontSizeToFit
      >
        {hero}
      </Text>
      {lines.map((l) => (
        <Text key={l} style={appStyles.text}>
          {l}
        </Text>
      ))}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
        {chips.map((c) => (
          <ToeTag
            key={c.verdict}
            text={`${c.verdict} ${c.n}`}
            ring={ring(c.verdict === 'STUCK' || c.verdict === 'LOOK' ? 'REVIEW' : c.verdict)}
          />
        ))}
      </View>
      <View style={{ flex: 1 }} />
      <View style={appStyles.divider} />
      <Text style={appStyles.muted}>Data provided by CoinGecko · Estimate, not tax or financial advice</Text>
      <Text style={appStyles.numSmall}>{signedLine ?? label}</Text>
    </View>
  )
}
