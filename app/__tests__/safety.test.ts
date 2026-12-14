import { expect, test } from '@jest/globals'
import { Connection, Keypair, PublicKey, TransactionMessage, VersionedTransaction } from '@solana/web3.js'
import { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from '@solana/spl-token'
import { CloseTarget, burnAndCloseInstructions, burnBlocker, targetAtInstruction } from '@/lib/burn'
import {
  closeBlocker,
  confirmSignatures,
  landedBurnSignatures,
  loadCloseTargets,
  planBurn,
  positionsFromChain,
} from '@/lib/chain'
import { NATIVE_MINT, USDC_MINT, USDT_MINT } from '@/lib/majors'
import { JupQuote, assertPriceImpact, assertSwapTx } from '@/lib/jupiter'
import { burnBatchText, formatSol, rentBackText, isBurnable, needsValueConfirm, valueConfirmTitle } from '@/lib/summary'
import { Position, PositionsResponse } from '@/lib/types'
import { deadRentLamports } from '@/lib/ui'
import sample from '@/fixtures/sample.json'

const owner = Keypair.generate().publicKey
const key = () => Keypair.generate().publicKey
const blockhash = key().toBase58()
const fake = (c: object) => c as unknown as Connection

// a real BURN row from the bundled report, made priceless: the tests set only the fields they check
const burnRow = (sample as PositionsResponse).positions.find((p) => p.verdict === 'BURN' && !p.close_blocked_reason)!
const row = (over: Partial<Position> = {}): Position => ({
  ...burnRow,
  symbol: 'ARSX',
  frozen: false,
  is_native: false,
  price_usd: null,
  value_usd: null,
  value_uncapped_usd: null,
  rent_lamports: undefined, // rent unknown unless a test sets it, so the estimate paths are covered
  ...over,
})
const target = (over: Partial<CloseTarget> = {}): CloseTarget => ({
  tokenAccount: key(),
  mint: key(),
  programId: TOKEN_PROGRAM_ID,
  rawAmount: 5n,
  decimals: 6,
  lamports: 2039280,
  ...over,
})
const parsed = (info: object, program = TOKEN_PROGRAM_ID) => ({
  owner: program,
  lamports: 2039280,
  data: {
    parsed: {
      type: 'account',
      info: {
        mint: key().toBase58(),
        owner: owner.toBase58(),
        state: 'initialized',
        tokenAmount: { amount: '5', decimals: 6, uiAmount: 0.000005 },
        ...info,
      },
    },
  },
})

test('REVIEW and any-value rows need a per-row confirm; only priceless BURN rows do not', () => {
  expect(needsValueConfirm(row())).toBe(false)
  expect(needsValueConfirm(row({ verdict: 'REVIEW' }))).toBe(true) // null value is not "worth 0"
  expect(needsValueConfirm(row({ value_usd: 0, value_uncapped_usd: 12 }))).toBe(true)
  expect(needsValueConfirm(row({ value_usd: 0.01 }))).toBe(true)
  expect(valueConfirmTitle(row({ verdict: 'REVIEW' }))).toBe('ARSX is REVIEW, its value is unknown')
  expect(valueConfirmTitle(row({ value_usd: 3 }))).toBe('ARSX is still worth $3.00')
})

test('majors with a balance are never selectable or burnable; empty ones close only; wSOL closes', () => {
  for (const mint of [USDC_MINT, USDT_MINT]) {
    expect(isBurnable(row({ mint, verdict: 'REVIEW', raw_amount: '1000000' }))).toBe(false)
    expect(isBurnable(row({ mint, verdict: 'REVIEW', raw_amount: '0' }))).toBe(true)
    const t = target({ mint: new PublicKey(mint) })
    expect(burnBlocker(t, true)).toBe('major token with a balance, never burned')
    expect(burnBlocker({ ...t, rawAmount: 0n }, true)).toBeNull()
  }
  expect(isBurnable(row({ mint: NATIVE_MINT, raw_amount: '1000' }))).toBe(true)
  expect(isBurnable(row({ close_blocked_reason: 'withheld transfer fees must be harvested first' }))).toBe(false)
  expect(isBurnable(row({ close_blocked_reason: null, is_native: false }))).toBe(true)
  expect(burnBlocker(target({ mint: new PublicKey(NATIVE_MINT), native: true }), false)).toBeNull()
})

test('a REVIEW row worth $1 or more is never burnable; BURN rows keep their rule', () => {
  expect(isBurnable(row({ verdict: 'REVIEW', value_usd: 695 }))).toBe(false)
  expect(isBurnable(row({ verdict: 'REVIEW', value_usd: 0.5, value_uncapped_usd: 695 }))).toBe(false)
  expect(isBurnable(row({ verdict: 'REVIEW', value_usd: 1 }))).toBe(false)
  expect(isBurnable(row({ verdict: 'REVIEW', value_usd: 0.99, value_uncapped_usd: 0.99 }))).toBe(true)
  // unknown value with a balance (unpriced NFT / LP position, market outage) is never burnable
  expect(isBurnable(row({ verdict: 'REVIEW', value_usd: null, value_uncapped_usd: null, raw_amount: '1' }))).toBe(false)
  expect(isBurnable(row({ verdict: 'REVIEW', value_usd: null, value_uncapped_usd: null, raw_amount: '0' }))).toBe(true)
  expect(needsValueConfirm(row({ verdict: 'REVIEW' }))).toBe(true)
  expect(isBurnable(row({ verdict: 'REVIEW', raw_amount: '0' }))).toBe(true)
  expect(isBurnable(row({ verdict: 'BURN', value_usd: 5 }))).toBe(true)
  expect(isBurnable(row({ verdict: 'SELL', value_usd: 0 }))).toBe(false)
})

test('chain data on mainnet (allowBurn=false) is close-only', () => {
  expect(burnBlocker(target(), false)).toBe('no market data, only empty accounts can be closed')
  expect(burnBlocker(target({ rawAmount: 0n }), false)).toBeNull()
  expect(burnBlocker(target(), true)).toBeNull()
})

test('wrapped SOL account: close only, no burnChecked', () => {
  const ixs = burnAndCloseInstructions(target({ mint: new PublicKey(NATIVE_MINT), native: true, rawAmount: 9n }), owner)
  expect(ixs).toHaveLength(1)
  expect(ixs[0].data[0]).toBe(9) // CloseAccount
})

test('Token-2022 accounts that cannot be closed are skipped with a reason', () => {
  const t22 = (info: object) => parsed(info, TOKEN_2022_PROGRAM_ID)
  expect(closeBlocker(t22({ closeAuthority: key().toBase58() }), owner)).toBe(
    'another address holds the close authority',
  )
  expect(closeBlocker(t22({ closeAuthority: owner.toBase58() }), owner)).toBeNull()
  expect(
    closeBlocker(t22({ extensions: [{ extension: 'transferFeeAmount', state: { withheldAmount: 3 } }] }), owner),
  ).toBe('withheld transfer fees must be harvested first')
  expect(
    closeBlocker(t22({ extensions: [{ extension: 'transferFeeAmount', state: { withheldAmount: 0 } }] }), owner),
  ).toBeNull()
  expect(closeBlocker(t22({ extensions: [{ extension: 'confidentialTransferAccount', state: {} }] }), owner)).toBe(
    'confidential transfer account, cannot close here',
  )
  // selling does not close, so close-only blockers do not apply
  expect(closeBlocker(t22({ closeAuthority: key().toBase58() }), owner, false)).toBeNull()
})

test('displayed vs chain balance: mismatch is skipped, match burns exactly the shown amount', async () => {
  const conn = fake({
    getMultipleParsedAccounts: async (keys: PublicKey[]) => ({
      value: keys.map(() => parsed({ tokenAmount: { amount: '10', decimals: 6, uiAmount: 0.00001 } })),
    }),
  })
  const a = key().toBase58()
  const bad = await loadCloseTargets(conn, owner, [{ token_account: a, raw_amount: '5' }])
  expect(bad.targets).toHaveLength(0)
  expect(bad.skipped).toEqual([{ account: a, reason: 'balance changed, refresh' }])
  const junk = await loadCloseTargets(conn, owner, [{ token_account: a, raw_amount: 'x' }])
  expect(junk.skipped[0].reason).toBe('balance changed, refresh')
  const good = await loadCloseTargets(conn, owner, [{ token_account: a, raw_amount: '10' }])
  expect(good.targets[0].rawAmount).toBe(10n)
  expect(good.targets[0].native).toBe(false)
  const nat = fake({
    getMultipleParsedAccounts: async (keys: PublicKey[]) => ({
      value: keys.map(() => parsed({ isNative: true, mint: NATIVE_MINT })),
    }),
  })
  expect((await loadCloseTargets(nat, owner, [{ token_account: a, raw_amount: '5' }])).targets[0].native).toBe(true)
})

test('planBurn drops the one account whose instruction fails simulation and keeps the rest', async () => {
  const picked = Array.from({ length: 3 }, () => ({ token_account: key().toBase58(), raw_amount: '5' }))
  const poison = picked[1].token_account
  let sims = 0
  const conn = fake({
    getMultipleParsedAccounts: async (keys: PublicKey[]) => ({ value: keys.map(() => parsed({})) }),
    simulateTransaction: async (tx: VersionedTransaction) => {
      sims++
      const keys = tx.message.staticAccountKeys.map((k) => k.toBase58())
      const ix = tx.message.compiledInstructions.findIndex((c) => keys[c.accountKeyIndexes[0]] === poison)
      return { value: { err: ix >= 0 ? { InstructionError: [ix + 1, { Custom: 17 }] } : null } }
    },
  })
  const { batches, skipped } = await planBurn(conn, owner, picked, true, blockhash)
  expect(batches.flat().map((t) => t.tokenAccount.toBase58())).toEqual([
    picked[0].token_account,
    picked[2].token_account,
  ])
  expect(skipped).toEqual([{ account: poison, reason: 'would fail on chain ({"Custom":17})' }])
  expect(sims).toBe(2)

  const broke = fake({
    getMultipleParsedAccounts: async (keys: PublicKey[]) => ({ value: keys.map(() => parsed({})) }),
    simulateTransaction: async () => ({ value: { err: 'AccountNotFound' } }),
  })
  await expect(planBurn(broke, owner, picked, true, blockhash)).rejects.toThrow('Simulation failed, nothing sent')
})

test('targetAtInstruction maps instruction index to its target', () => {
  const batch = [target({ rawAmount: 0n }), target(), target({ native: true })]
  expect([0, 1, 2, 3].map((i) => targetAtInstruction(batch, owner, i))).toEqual([0, 1, 1, 2])
  expect(targetAtInstruction(batch, owner, 4)).toBe(-1)
})

test('confirmSignatures reports on-chain errors and only confirmed successes as ok', async () => {
  const conn = fake({
    confirmTransaction: async ({ signature }: { signature: string }) => {
      if (signature === 'expired') throw new Error('block height exceeded')
      if (signature === 'gone') throw new Error('block height exceeded')
      return { value: { err: signature === 'bad' ? { InstructionError: [0, 'X'] } : null } }
    },
    getSignatureStatuses: async ([s]: string[]) => ({
      value: [s === 'expired' ? { err: null, confirmationStatus: 'confirmed' } : null],
    }),
  })
  const r = await confirmSignatures(conn, ['ok', 'bad', 'expired', 'gone'], { blockhash, lastValidBlockHeight: 1 })
  expect(r.map((x) => x.error === null)).toEqual([true, false, true, false])
  expect(r[1].error).toBe('{"InstructionError":[0,"X"]}')
  expect(r[3].error).toMatch(/^not confirmed/)
})

test('landedBurnSignatures recovers signatures of batches that closed after the wallet threw', async () => {
  const b1 = [target(), target()]
  const b2 = [target()]
  const conn = fake({
    getSignaturesForAddress: async (a: PublicKey) =>
      a.equals(b1[0].tokenAccount) ? [{ signature: 'S1', err: null }] : [{ signature: 'S2', err: { x: 1 } }],
  })
  const closed = new Set([b1[0].tokenAccount.toBase58(), b2[0].tokenAccount.toBase58()])
  // lamports count only accounts in the closed set (here just b1[0]), minus one tx fee
  expect(await landedBurnSignatures(conn, [b1, b2], closed)).toEqual([
    { signature: 'S1', accounts: 2, lamports: 2039280 - 5000 },
  ])
})

test('Jupiter: price impact over 5% or missing is refused', () => {
  const q = (priceImpactPct: string) => ({ priceImpactPct }) as JupQuote
  expect(() => assertPriceImpact(q('0.01'))).not.toThrow()
  expect(() => assertPriceImpact(q('0.05'))).not.toThrow()
  expect(() => assertPriceImpact(q('0.0501'))).toThrow('over 5%')
  expect(() => assertPriceImpact(q('nope'))).toThrow()
  // live Jupiter values (fractions): 1000 SOL->USDC and 1000 / 10000 SOL->SKR on 2026-12-10
  expect(() => assertPriceImpact(q('0.0000932551931691755396952787'))).not.toThrow()
  expect(() => assertPriceImpact(q('0.1294301889269494551098731525'))).toThrow('12.9% is over 5%')
  expect(() => assertPriceImpact(q('0.7909680107026515410904144405'))).toThrow('over 5%')
  expect(() => assertPriceImpact(q(''))).toThrow('did not report')
  expect(() => assertPriceImpact({} as JupQuote)).toThrow('did not report')
})

test('Jupiter: swap tx must be paid by the owner, mainnet only', () => {
  const tx = (payer: PublicKey) =>
    new VersionedTransaction(
      new TransactionMessage({ payerKey: payer, recentBlockhash: blockhash, instructions: [] }).compileToV0Message(),
    )
  expect(() => assertSwapTx(tx(owner), owner, 'mainnet')).not.toThrow()
  expect(() => assertSwapTx(tx(key()), owner, 'mainnet')).toThrow('fee payer')
  expect(() => assertSwapTx(tx(owner), owner, 'devnet')).toThrow('mainnet only')
})

test('batch confirm text lists symbols and shown value', () => {
  expect(burnBatchText([row(), row({ symbol: 'RUG', value_usd: 0.18 })])).toBe(
    'ARSX, RUG\nShown value: $0.18 (+1 with no price).\nRent back: 2 accounts × about 0.00204 SOL each = about 0.00408 SOL.',
  )
})

test('close-only confirm counts rent only for accounts that will close', () => {
  const text = burnBatchText(
    [row({ raw_amount: '0', rent_lamports: 2039280 }), row({ raw_amount: '5', rent_lamports: 2039280 })],
    true,
  )
  expect(text).toContain('Rent back: 1 account, 0.00204 SOL.')
  expect(text).toContain('1 with a balance will be skipped')
  expect(burnBatchText([row({ raw_amount: '5' })], true)).toContain('Rent back: none.')
  expect(burnBatchText([row({ raw_amount: '5' })])).not.toContain('skipped')
})

test('wrapped SOL is not counted as rent', () => {
  expect(rentBackText([row({ is_native: true, raw_amount: '2000000000', rent_lamports: 2_002_039_280 })])).toBe(
    'Rent back: 1 account, about 0.00204 SOL.',
  )
})

test('chain fallback rent counts only accounts that can actually be closed', async () => {
  const conn = fake({
    getParsedTokenAccountsByOwner: async (_: PublicKey, { programId }: { programId: PublicKey }) => ({
      value: programId.equals(TOKEN_PROGRAM_ID)
        ? [
            { pubkey: key(), account: parsed({}) }, // balance 5
            { pubkey: key(), account: parsed({ tokenAmount: { amount: '0', decimals: 6, uiAmount: 0 } }) },
          ]
        : [],
    }),
  })
  expect((await positionsFromChain(conn, owner, 'mainnet')).summary.rent_reclaimable_sol).toBeCloseTo(0.00203928, 9)
  expect((await positionsFromChain(conn, owner, 'devnet')).summary.rent_reclaimable_sol).toBeCloseTo(0.00407856, 9)
})

test('bundled fixture is a dated real snapshot, or a labelled example with no CoinGecko attribution', () => {
  const s = sample as PositionsResponse
  if (s.snapshot) {
    expect(Number.isNaN(new Date(s.captured_at ?? '').getTime())).toBe(false)
    expect(s.source_call).toMatch(/^GET \/positions\//)
    expect(s.sample_data).toBeUndefined()
  } else {
    expect(s.sample_data).toBe(true)
    expect(s.attribution.text).toBe('Sample data, not real results')
  }
})

test('rent back per-account figure multiplies out to the shown total', () => {
  for (const [n, lamports, per, total] of [
    [12, 761_760, '0.000762', '0.00914'],
    [3, 2_039_280, '0.00204', '0.00612'],
    [8, 2_039_280, '0.00204', '0.0163'],
  ] as const) {
    const rows = Array.from({ length: n }, () => row({ rent_lamports: lamports }))
    const text = rentBackText(rows)
    expect(text).toBe(`Rent back: ${n} accounts × ${per} SOL = ${total} SOL.`)
    expect(formatSol(Number(per) * n)).toBe(total)
    // the same figure as the hero and the Dead header
    expect(formatSol(deadRentLamports(rows) / 1e9)).toBe(total)
  }
})

test('rent back uses exact lamports where known, else the per-account estimate', () => {
  expect(rentBackText([row({ rent_lamports: 2039280 }), row({ rent_lamports: 2039280 })])).toBe(
    'Rent back: 2 accounts × 0.00204 SOL = 0.00408 SOL.',
  )
  expect(rentBackText([row({ rent_lamports: 2039280 }), row({ rent_lamports: 2074080 })])).toBe(
    'Rent back: 2 accounts at their exact rent = 0.00411 SOL.',
  )
  expect(rentBackText([row({ rent_lamports: 2074080 }), row()])).toBe(
    'Rent back: 1 account × 0.00207 SOL + 1 account × about 0.00204 SOL each = about 0.00411 SOL.',
  )
})
