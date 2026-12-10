import { expect, test } from '@jest/globals'
import { Keypair, PublicKey } from '@solana/web3.js'
import { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from '@solana/spl-token'
import { SGT_GROUP, SKR_MINT, getSgtMints, isSgtMintInfo, markSeekerAssets, sgtLookupEnabled } from '@/lib/seeker'
import { Position } from '@/lib/types'
import { isBurnable } from '@/lib/summary'

// jsonParsed info of a real SGT mint (5mXbkqKz883aufhAsx3p5Z1NcvD2ppZbdTTznM6oUKLj), mainnet 2026-12-09
const REAL_SGT = {
  decimals: 0,
  extensions: [
    {
      extension: 'metadataPointer',
      state: { authority: 'GT2zuHVaZQYZSyQMgJPLzvkmyztfyXg2NJunqFp4p3A4', metadataAddress: SGT_GROUP },
    },
    { extension: 'permanentDelegate', state: { delegate: 'GT2zuHVaZQYZSyQMgJPLzvkmyztfyXg2NJunqFp4p3A4' } },
    {
      extension: 'groupMemberPointer',
      state: {
        authority: 'GT2zuHVaZQYZSyQMgJPLzvkmyztfyXg2NJunqFp4p3A4',
        memberAddress: '5mXbkqKz883aufhAsx3p5Z1NcvD2ppZbdTTznM6oUKLj',
      },
    },
    {
      extension: 'tokenGroupMember',
      state: { group: SGT_GROUP, memberNumber: 20, mint: '5mXbkqKz883aufhAsx3p5Z1NcvD2ppZbdTTznM6oUKLj' },
    },
  ],
  supply: '1',
}

const withExt = (name: string, state: object | null) => ({
  ...REAL_SGT,
  extensions: REAL_SGT.extensions
    .filter((e) => e.extension !== name)
    .concat(state ? [{ extension: name, state } as never] : []),
})

test('isSgtMintInfo needs group membership and metadata pointer to the SGT group', () => {
  expect(isSgtMintInfo(REAL_SGT)).toBe(true)
  const other = Keypair.generate().publicKey.toBase58()
  expect(isSgtMintInfo(withExt('tokenGroupMember', { group: other, memberNumber: 1, mint: other }))).toBe(false)
  expect(isSgtMintInfo(withExt('tokenGroupMember', null))).toBe(false)
  expect(isSgtMintInfo(withExt('metadataPointer', { authority: other, metadataAddress: other }))).toBe(false)
  expect(isSgtMintInfo(withExt('metadataPointer', null))).toBe(false)
  expect(isSgtMintInfo({ decimals: 6 })).toBe(false)
  expect(isSgtMintInfo(null)).toBe(false)
})

test('getSgtMints skips empty accounts and mints that are not SGTs', async () => {
  const sgt = Keypair.generate().publicKey.toBase58()
  const fake = Keypair.generate().publicKey.toBase58()
  const emptied = Keypair.generate().publicKey.toBase58()
  const acct = (mint: string, amount: string) => ({
    account: { data: { parsed: { info: { mint, tokenAmount: { amount } } } } },
  })
  const mintAcc = (info: object, owner = TOKEN_2022_PROGRAM_ID) => ({ owner, data: { parsed: { type: 'mint', info } } })
  const asked: string[] = []
  const connection = {
    getParsedTokenAccountsByOwner: async () => ({
      value: [acct(sgt, '1'), acct(sgt, '1'), acct(fake, '1'), acct(emptied, '0')],
    }),
    getMultipleParsedAccounts: async (keys: PublicKey[]) => {
      asked.push(...keys.map((k) => k.toBase58()))
      return {
        value: keys.map((k) => (k.toBase58() === sgt ? mintAcc(REAL_SGT) : mintAcc(REAL_SGT, TOKEN_PROGRAM_ID))),
      }
    },
  }
  const mints = await getSgtMints(connection as never, Keypair.generate().publicKey)
  expect(mints).toEqual([sgt])
  expect(asked).toEqual([sgt, fake]) // deduped, empty account never fetched
})

const row = (mint: string, verdict: Position['verdict'], raw_amount = '5'): Position =>
  ({ mint, verdict, raw_amount, symbol: 'X', name: 'X', reasons: ['backend reason'] }) as Position

test('markSeekerAssets keeps SKR and SGTs, leaves the rest and empty accounts alone', () => {
  const sgt = Keypair.generate().publicKey.toBase58()
  const other = row(Keypair.generate().publicKey.toBase58(), 'SELL')
  const [skr, sgtRow, rest, emptySkr] = markSeekerAssets(
    [row(SKR_MINT, 'SELL'), row(sgt, 'REVIEW', '1'), other, row(SKR_MINT, 'BURN', '0')],
    [sgt],
  )
  expect(skr.verdict).toBe('KEEP')
  expect(skr.reasons[0]).toMatch(/^SKR/)
  expect(sgtRow).toMatchObject({ verdict: 'KEEP', symbol: 'SGT', name: 'Seeker Genesis Token' })
  expect(rest).toBe(other)
  expect(emptySkr.verdict).toBe('BURN')
})

test('SGT lookup runs only for a wallet on mainnet', () => {
  const addr = Keypair.generate().publicKey.toBase58()
  expect(sgtLookupEnabled(addr, 'mainnet')).toBe(true)
  expect(sgtLookupEnabled(addr, 'devnet')).toBe(false)
  expect(sgtLookupEnabled(null, 'mainnet')).toBe(false)
  expect(sgtLookupEnabled(addr, undefined)).toBe(false)
})

test('a failed SGT lookup still keeps SKR', () => {
  const [skr] = markSeekerAssets([row(SKR_MINT, 'SELL')], [])
  expect(skr.verdict).toBe('KEEP')
})

test('kept Seeker assets cannot be selected for burn or sold', () => {
  const [sgt, sgt2] = [Keypair.generate().publicKey.toBase58(), Keypair.generate().publicKey.toBase58()]
  const marked = markSeekerAssets([row(SKR_MINT, 'BURN'), row(sgt, 'REVIEW', '1'), row(sgt2, 'SELL', '1')], [sgt, sgt2])
  for (const r of marked) {
    expect(isBurnable(r)).toBe(false)
    expect(r.verdict).not.toBe('SELL')
  }
})
