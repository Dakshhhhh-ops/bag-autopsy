import { expect, test } from '@jest/globals'
import { Keypair } from '@solana/web3.js'
import { ed25519 } from '@noble/curves/ed25519'
import {
  autopsyMessage,
  exitReality,
  isBurnable,
  isStuck,
  pnlBreakdown,
  pnlText,
  signatureFrom,
  toeTagLines,
} from '@/lib/summary'
import { Position, PositionsResponse } from '@/lib/types'
import sample from '@/fixtures/sample.json'

const data = sample as PositionsResponse
const rows = data.positions
const bySymbol = (s: string) => rows.find((p) => p.symbol === s)!

test('exit reality on the demo: 6 bags at a loss, 1 of them sellable', () => {
  expect(exitReality(rows)).toEqual({ losers: 6, sellable: 1 })
})

test('stuck = REVIEW at a known loss with a thin or drained pool', () => {
  for (const s of ['NOAH', 'MOSHI', 'PERRY', 'Bidenomics']) expect(isStuck(bySymbol(s))).toBe(true)
  expect(rows.filter(isStuck)).toHaveLength(4)
  expect(isStuck({ ...bySymbol('NOAH'), health: 'unknown' })).toBe(false)
  expect(isStuck({ ...bySymbol('NOAH'), verdict: 'SELL' })).toBe(false)
  // thin-exit spam with no known cost is not "stuck"; it stays in "Needs a look"
  expect(isStuck(bySymbol('GG'))).toBe(false)
})

test('the Stuck / Needs a look split does not change which rows are burnable', () => {
  const before = rows.map(isBurnable)
  const split = [...rows.filter(isStuck), ...rows.filter((p) => !isStuck(p))]
  expect(split).toHaveLength(rows.length)
  expect(rows.map(isBurnable)).toEqual(before)
})

test('toe tag lines on the demo', () => {
  const t = toeTagLines(data, rows)
  expect(t.hero).toBe(pnlText(pnlBreakdown(rows)))
  expect(t.lines[0]).toBe('1 of 6 can still be sold')
  expect(t.lines.at(-1)).toMatch(/^17 dead accounts · ~[\d.]+ SOL rent back$/)
  expect(t.chips.every((c) => c.n > 0)).toBe(true)
  const order = ['SELL', 'STUCK', 'BURN', 'KEEP', 'LOOK']
  expect(t.chips.map((c) => c.verdict)).toEqual(order.filter((v) => t.chips.some((c) => c.verdict === v)))
  expect(t.chips).toEqual([
    { verdict: 'SELL', n: 1 },
    { verdict: 'STUCK', n: 4 },
    { verdict: 'BURN', n: 17 },
    { verdict: 'KEEP', n: 4 },
    { verdict: 'LOOK', n: 15 },
  ])
})

test('no losers, no airdrops, no dead accounts: no such lines, unknown hero', () => {
  const plain: Position[] = rows.map((p) => ({
    ...p,
    cost_basis_usd: null,
    basis_source: null,
    unrealized_pnl_usd: null,
  }))
  const t = toeTagLines({ ...data, summary: { ...data.summary, dead_count: 0 } }, plain)
  expect(t.lines).toEqual([])
  expect(t.hero).toBe('Profit/loss: unknown')
})

test('the signed message is 8 readable lines and deterministic', () => {
  const msg = autopsyMessage(data, rows)
  const lines = msg.split('\n')
  expect(lines).toHaveLength(8)
  expect(lines[0]).toBe('Bag Autopsy report')
  expect(lines[1]).toBe(`Wallet: ${data.wallet}`)
  expect(lines[4]).toMatch(/^Bags at a loss: 6 \(-\$[\d,]+\.?\d*\)$/)
  expect(lines[5]).toBe('Can be sold: 1')
  expect(lines[7]).toBe('Signing this is free. It is not a transaction and moves no funds.')
  expect(msg.endsWith('\n')).toBe(false)
  expect(autopsyMessage(data, rows)).toBe(msg)
})

test('signatureFrom: message+signature, bare signature, anything else throws', () => {
  const sig = Uint8Array.from({ length: 64 }, (_, i) => i)
  const withMsg = new Uint8Array([...new Uint8Array(10).fill(7), ...sig])
  expect(signatureFrom(withMsg, 10)).toEqual(sig)
  expect(signatureFrom(sig, 10)).toBe(sig)
  expect(() => signatureFrom(new Uint8Array(10), 10)).toThrow('Unexpected signature length')
})

test('round trip: a wallet-style signed payload verifies against the wallet key', () => {
  const kp = Keypair.generate()
  const msg = new TextEncoder().encode(autopsyMessage(data, rows))
  const sig = ed25519.sign(msg, kp.secretKey.slice(0, 32))
  const sigOut = signatureFrom(new Uint8Array([...msg, ...sig]), msg.length)
  expect(ed25519.verify(sigOut, msg, kp.publicKey.toBytes())).toBe(true)
})
