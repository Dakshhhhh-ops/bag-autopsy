import { Text, View } from 'react-native'
import { colors, fonts, radii, space, type } from '@/constants/app-styles'

/** Manila toe tag with free text (Chip in ui.tsx is the verdict-only version). */
export function ToeTag({ text, ring = colors.steel }: { text: string; ring?: string }) {
  return (
    <View style={{ flexDirection: 'row' }}>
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
          flexShrink: 1,
        }}
      >
        <View
          style={{
            width: 8,
            height: 8,
            borderRadius: radii.pill,
            backgroundColor: colors.bg,
            borderWidth: 2,
            borderColor: ring,
          }}
        />
        <Text style={[type.label, { color: colors.tagInk, fontFamily: fonts.monoSemi, flexShrink: 1 }]}>{text}</Text>
      </View>
    </View>
  )
}
