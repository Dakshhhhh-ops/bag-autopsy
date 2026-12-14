import { expect, test } from '@jest/globals'
import { Keypair } from '@solana/web3.js'
import { ed25519 } from '@noble/curves/ed25519'
import {
  autopsyMessage,
  chipVerdict,
  exitReality,
  isBurnable,
  isStuck,
  pnlBreakdown,
  shareText,
  signatureFrom,
  signatureText,
  signedByLine,
  signedShareText,
  stuckNextStep,
  toeTagA11y,
  toeTagHero,
  toeTagLines,
} from '@/lib/summary'
import { rowLines } from '@/lib/ui'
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
  expect(t.hero).toBe('-$32,610 on 6 bags')
  expect(t.lines[0]).toBe('Net -$32,421 with 3 in profit')
  expect(t.lines[1]).toBe('1 of 6 worth selling')
  for (const l of [t.hero, ...t.lines]) expect(l).not.toMatch(/^\s*·|·\s*$/)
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

test('toe tag hero is one short line; net and profit go below it', () => {
  const b = (losers: number, loss: number, winners: number, net: number) => ({ losers, loss, winners, net })
  expect(toeTagHero(b(2, -15, 0, -15))).toEqual({ hero: '-$15.00 on 2 bags', detail: null })
  expect(toeTagHero(b(1, -15, 2, 5))).toEqual({ hero: '-$15.00 on 1 bag', detail: 'Net $5.00 with 2 in profit' })
  expect(toeTagHero(b(0, 0, 1, 20))).toEqual({ hero: 'Up $20.00 on 1 bag', detail: null })
  expect(toeTagHero(null)).toEqual({ hero: 'Profit/loss: unknown', detail: null })
  expect(toeTagHero(b(1, -0.3, 1, -0.1))).toEqual({ hero: 'Profit/loss: unknown', detail: null }) // under $1: no claim
  expect(toeTagHero(pnlBreakdown(rows)).hero).not.toContain('·')
})

test('stuck rows show a STUCK chip; the verdict data and burnability stay the same', () => {
  const before = rows.map((p) => ({ v: p.verdict, b: isBurnable(p) }))
  expect(rows.filter((p) => chipVerdict(p) === 'STUCK').map((p) => p.symbol)).toEqual(rows.filter(isStuck).map((p) => p.symbol))
  expect(chipVerdict(bySymbol('NOAH'))).toBe('STUCK')
  expect(bySymbol('NOAH').verdict).toBe('REVIEW')
  expect(chipVerdict(bySymbol('GG'))).toBe('REVIEW')
  expect(chipVerdict(bySymbol('W'))).toBe('SELL')
  expect(rows.map((p) => ({ v: p.verdict, b: isBurnable(p) }))).toEqual(before)
})

test('stuck Next line names what selling costs, from the row\'s own exit impact', () => {
  expect(stuckNextStep(bySymbol('NOAH'))).toBe('Selling now would cost about 99% to the pool')
  expect(stuckNextStep(bySymbol('PERRY'))).toBe('Selling now would cost about 5% to the pool')
  const all = (p: Position) => [rowLines(p).detail, ...rowLines(p).more]
  expect(all(bySymbol('NOAH'))).toContain('Next: Selling now would cost about 99% to the pool')
  expect(all(bySymbol('PERRY'))).toContain('Next: Selling now would cost about 5% to the pool')
  for (const p of rows.filter(isStuck)) expect(all(p).join('\n')).not.toContain('check again before selling')
  expect(stuckNextStep({ ...bySymbol('NOAH'), exit_impact_pct: 99.7 })).toBe('Selling now would cost over 99% to the pool')
  expect(stuckNextStep({ ...bySymbol('NOAH'), exit_impact_pct: 0.2 })).toBe('Selling now would cost under 1% to the pool')
  // no impact: the backend's step stays
  const noImpact = { ...bySymbol('NOAH'), exit_impact_pct: null }
  expect(stuckNextStep(noImpact)).toBeNull()
  expect(all(noImpact)).toContain('Next: No trades in the last 24 hours; check again before selling')
  // not stuck: unchanged
  expect(stuckNextStep(bySymbol('GG'))).toBeNull()
  expect(all(bySymbol('GG'))).toContain('Next: No trades in the last 24 hours; check again before selling')
})

test('toe tag a11y label: hero, lines, chip counts and footer, no double periods', () => {
  const t = toeTagLines(data, rows)
  const label = toeTagA11y(t, 'Signed by ' + data.wallet)
  expect(label.startsWith('-$32,610 on 6 bags. Net -$32,421 with 3 in profit. 1 of 6 worth selling. ')).toBe(true)
  expect(label).toContain('. SELL 1, STUCK 4, BURN 17, KEEP 4, LOOK 15. ')
  expect(label.endsWith(`Signed by ${data.wallet}`)).toBe(true)
  expect(label).not.toMatch(/\.\./)
  expect(toeTagA11y({ hero: 'A.', lines: ['b.', 'c'], chips: [] }, 'Footer.')).toBe('A. b. c. Footer')
})

test('signature text is the full base64 signature; share text carries what a verifier needs', () => {
  const kp = Keypair.generate()
  const msg = autopsyMessage(data, rows)
  const sig = ed25519.sign(new TextEncoder().encode(msg), kp.secretKey.slice(0, 32))
  const text = signatureText(sig)
  expect(text).toHaveLength(88)
  expect(Uint8Array.from(atob(text), (c) => c.charCodeAt(0))).toEqual(sig)
  expect(signedByLine(data.wallet)).toBe(`Signed by ${data.wallet}`)

  const share = signedShareText(data, rows, true, { by: data.wallet, sig: text })
  expect(share.startsWith(shareText(data, rows, true))).toBe(true)
  expect(share).toContain(`Signed by ${data.wallet}`)
  expect(share).toContain(msg)
  expect(share).toContain(text)
  expect(share).toContain('Nothing was sent and no SOL was spent.')
  expect(signedShareText(data, rows, true, null)).toBe(shareText(data, rows, true))
  // a verifier can rebuild the bytes from the share text alone
  const shared = share.split('Signed message:\n')[1].split('\nSignature (ed25519, base64): ')
  expect(shared[0]).toBe(msg)
  const sigBack = Uint8Array.from(atob(shared[1].split('\n')[0]), (c) => c.charCodeAt(0))
  expect(ed25519.verify(sigBack, new TextEncoder().encode(shared[0]), kp.publicKey.toBytes())).toBe(true)
})
