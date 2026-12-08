import { useCallback, useState } from 'react'
import { FlatList, Share, Text, View } from 'react-native'
import { useFocusEffect } from 'expo-router'
import { appStyles } from '@/constants/app-styles'
import { Btn, Link, StatusLine, useAction } from '@/components/ui'
import { loadReceipts } from '@/lib/receipts'
import { Receipt, receiptsToCsv, solscanTxUrl } from '@/lib/csv'
import { ellipsify } from '@/utils/ellipsify'

const LABEL: Record<Receipt['kind'], string> = {
  'burn-close': 'Burn & close',
  swap: 'Sell to USDC',
  'mint-test-bags': 'Mint test bags',
  airdrop: 'Devnet airdrop',
}

export default function ReceiptsScreen() {
  const [items, setItems] = useState<Receipt[]>([])
  const { status, run } = useAction()
  useFocusEffect(
    useCallback(() => {
      void loadReceipts().then(setItems)
    }, []),
  )

  return (
    <View style={appStyles.screen}>
      <FlatList
        contentContainerStyle={appStyles.scroll}
        data={items}
        keyExtractor={(r) => r.signature}
        ListHeaderComponent={
          <View style={appStyles.stack}>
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
            <StatusLine status={status} />
          </View>
        }
        ListEmptyComponent={<Text style={appStyles.muted}>No transactions yet.</Text>}
        renderItem={({ item }) => (
          <View style={appStyles.card}>
            <Text style={appStyles.h2}>
              {LABEL[item.kind]}{' '}
              {item.accounts ? `· ${item.accounts} ${item.kind === 'burn-close' ? 'accounts' : 'ix'}` : ''}
            </Text>
            <Text style={appStyles.muted}>
              {new Date(item.at).toLocaleString()} · {item.network}
            </Text>
            <Link url={solscanTxUrl(item.signature, item.network)}>{ellipsify(item.signature, 10)} on Solscan</Link>
          </View>
        )}
      />
    </View>
  )
}
