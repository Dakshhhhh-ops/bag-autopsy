import { useCallback, useState } from 'react'
import { FlatList, Share, StyleSheet, Text, View } from 'react-native'
import { useFocusEffect } from 'expo-router'
import { appStyles, colors, elevation, radii, space } from '@/constants/app-styles'
import { Btn, Dot, Link, StatusLine, useAction } from '@/components/ui'
import { loadReceipts } from '@/lib/receipts'
import { accountsText, formatSol } from '@/lib/summary'
import { Receipt, receiptLabel, receiptsToCsv, solscanTxUrl } from '@/lib/csv'
import { ellipsify } from '@/utils/ellipsify'

export default function ReceiptsScreen() {
  const [items, setItems] = useState<Receipt[]>([])
  const { status, run } = useAction()
  const recovered = items.reduce((sum, r) => sum + (r.kind === 'burn-close' ? (r.lamports ?? 0) : 0), 0)
  useFocusEffect(
    useCallback(() => {
      void loadReceipts().then(setItems)
    }, []),
  )

  return (
    <View style={appStyles.screen}>
      <FlatList
        contentContainerStyle={[appStyles.scroll, { gap: space.s }]}
        data={items}
        keyExtractor={(r) => r.signature}
        ListHeaderComponent={
          <View style={[appStyles.stack, { gap: space.m, marginBottom: space.m }]}>
            <View style={[appStyles.hero, { gap: space.xs }]}>
              <Text style={appStyles.label}>SOL recovered</Text>
              <Text
                style={[appStyles.big, { color: recovered > 0 ? colors.success : colors.lamp }]}
                numberOfLines={1}
                adjustsFontSizeToFit
                accessibilityLabel={`SOL recovered: ${formatSol(recovered / 1e9)}`}
              >
                {formatSol(recovered / 1e9)}
              </Text>
              <Text style={appStyles.numSmall}>
                {items.length} {items.length === 1 ? 'receipt' : 'receipts'}
              </Text>
              <View style={{ marginTop: space.s }}>
                <Btn
                  title="Export CSV"
                  disabled={!items.length}
                  onPress={() =>
                    void run(
                      'Export',
                      async () =>
                        void (await Share.share({ title: 'bag-autopsy-receipts.csv', message: receiptsToCsv(items) })),
                    )
                  }
                />
              </View>
            </View>
            <StatusLine status={status} />
          </View>
        }
        ListEmptyComponent={
          <View style={[appStyles.card, { alignItems: 'center', paddingVertical: space.xl }]}>
            <Text style={[appStyles.muted, { textAlign: 'center' }]}>No transactions yet.</Text>
          </View>
        }
        renderItem={({ item }) => (
          <View style={styles.tag}>
            <View style={styles.edge} />
            <View style={[appStyles.row, { gap: space.xs, alignItems: 'flex-start' }]}>
              <View style={{ paddingTop: 7 }}>
                <Dot color={item.kind === 'burn-close' ? colors.success : colors.steel} />
              </View>
              <Text style={[appStyles.h2, { flex: 1 }]}>
                {receiptLabel(item)}{' '}
                {item.accounts ? (
                  <Text style={{ color: colors.muted }}>
                    {`· ${item.kind === 'burn-close' ? accountsText(item.accounts) : `${item.accounts} ix`}`}
                  </Text>
                ) : (
                  ''
                )}
              </Text>
            </View>
            <Text style={appStyles.numSmall}>
              {new Date(item.at).toLocaleString()} · {item.network}
            </Text>
            <Link url={solscanTxUrl(item.signature, item.network)}>{ellipsify(item.signature, 10)} on Solscan</Link>
          </View>
        )}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  // each receipt is a manila-edged tag, not a floating grey card
  tag: {
    backgroundColor: colors.card,
    ...elevation.card,
    borderRadius: radii.s,
    paddingVertical: space.m,
    paddingLeft: space.l,
    paddingRight: space.m,
    gap: space.xs,
    overflow: 'hidden',
  },
  edge: { position: 'absolute', left: 0, top: 0, bottom: 0, width: 4, backgroundColor: colors.tag },
})
