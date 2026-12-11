import { expect, test } from '@jest/globals'
import { airdropLedger, airdropLedgerText, shareText, sinceLanded } from '@/lib/summary'
import { Position, PositionsResponse } from '@/lib/types'
import sample from '@/fixtures/sample.json'

const data = sample as PositionsResponse
const row = (over: Partial<Position>): Position => ({ ...data.positions[0], raw_amount: '5', ...over })
const air = (over: Partial<Position>) =>
  row({ basis_source: 'airdrop_value_at_receipt', basis_received_at: '2026-03-05T12:00:00+00:00', ...over })

test('ledger counts only airdrop rows priced at receipt', () => {
  const rows = [
    air({ cost_basis_usd: 100, value_usd: 13 }),
    row({ basis_source: 'coingecko_wallet_pnl', cost_basis_usd: 50, value_usd: 5 }),
    row({ basis_source: 'no_buy_on_record', cost_basis_usd: 0, value_usd: 2 }),
    air({ cost_basis_usd: 40, value_usd: 1, raw_amount: '0' }), // closed bag
    air({ cost_basis_usd: null, value_usd: 1 }),
  ]
  expect(airdropLedger(rows)).toEqual({ count: 1, atReceipt: 100, now: 13 })
  expect(airdropLedgerText({ count: 1, atReceipt: 100, now: 13 })).toBe(
    '1 airdrop was worth $100.00 the day it landed. Now $13.00.',
  )
  expect(airdropLedgerText({ count: 2, atReceipt: 100, now: 13 })).toBe(
    '2 airdrops were worth $100.00 the day they landed. Now $13.00.',
  )
})

test('ledger is null without airdrops, and a null value counts as 0', () => {
  expect(airdropLedger([row({ basis_source: 'coingecko_wallet_pnl', cost_basis_usd: 5 })])).toBeNull()
  expect(airdropLedger([])).toBeNull()
  expect(airdropLedger([air({ cost_basis_usd: 0, value_usd: 0 })])).toBeNull()
  expect(airdropLedger([air({ cost_basis_usd: 30, value_usd: null }), air({ cost_basis_usd: 20, value_usd: 4 })])).toEqual({
    count: 2,
    atReceipt: 50,
    now: 4,
  })
})

test('share text has the ledger line only with airdrops', () => {
  const withAir = shareText(data, [air({ cost_basis_usd: 100, value_usd: 13 })], true)
  expect(withAir).toContain('1 airdrop was worth $100.00 the day it landed. Now $13.00.')
  const without = shareText(data, [row({ basis_source: 'coingecko_wallet_pnl', cost_basis_usd: 5 })], true)
  expect(without).not.toContain('the day')
  expect(without).not.toContain('airdrop')
})

test('since it landed', () => {
  expect(sinceLanded(air({ cost_basis_usd: 100, value_usd: 13 }))).toBe('-87% since it landed')
  expect(sinceLanded(air({ cost_basis_usd: 10, value_usd: 12 }))).toBe('+20% since it landed')
  expect(sinceLanded(air({ cost_basis_usd: 0, value_usd: 13 }))).toBeNull()
  expect(sinceLanded(air({ cost_basis_usd: 100, value_usd: null }))).toBeNull()
  expect(sinceLanded(row({ basis_source: 'coingecko_wallet_pnl', cost_basis_usd: 100, value_usd: 13 }))).toBeNull()
})
