import { expect, jest, test } from '@jest/globals'
import { Connection, Keypair, PublicKey, SystemProgram } from '@solana/web3.js'
import { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from '@solana/spl-token'
import { closedAccounts, loadCloseTargets, positionsFromChain } from '@/lib/chain'
import { isBurnable } from '@/lib/summary'
import { SGT_GROUP, SGT_REASON } from '@/lib/seeker'

const owner = Keypair.generate().publicKey
const key = () => Keypair.generate().publicKey

type Acc = { owner: PublicKey; lamports: number; data: unknown }
const tokenAcc = (
  programOwner: PublicKey,
  { amount = '1000', decimals = 6, state = 'initialized', holder = owner.toBase58(), mint = key().toBase58() } = {},
): Acc => ({
  owner: programOwner,
  lamports: 2039280,
  data: {
    parsed: { type: 'account', info: { mint, owner: holder, state, tokenAmount: { amount, decimals, uiAmount: 1 } } },
  },
})

const pick = (keys: PublicKey[], amounts: string[] = []) =>
  keys.map((k, i) => ({ token_account: k.toBase58(), raw_amount: amounts[i] ?? '1000' }))

function fakeConnection(accounts: Map<string, Acc | null>) {
  const getMultipleParsedAccounts = jest.fn(async (keys: PublicKey[]) => ({
    value: keys.map((k) => accounts.get(k.toBase58()) ?? null),
  }))
  const getMultipleAccountsInfo = jest.fn(async (keys: PublicKey[]) =>
    keys.map((k) => accounts.get(k.toBase58()) ?? null),
  )
  return {
    conn: { getMultipleParsedAccounts, getMultipleAccountsInfo } as unknown as Connection,
    getMultipleParsedAccounts,
    getMultipleAccountsInfo,
  }
}

test('loadCloseTargets keeps closable rows (both programs, zero balance) and skips the rest with reasons', async () => {
  const k = Array.from({ length: 7 }, key)
  const mint22 = key().toBase58()
  const accounts = new Map<string, Acc | null>([
    [k[0].toBase58(), tokenAcc(TOKEN_PROGRAM_ID, { amount: '18446744073709551615', decimals: 9 })],
    [k[1].toBase58(), tokenAcc(TOKEN_2022_PROGRAM_ID, { mint: mint22 })],
    [k[2].toBase58(), tokenAcc(TOKEN_PROGRAM_ID, { amount: '0' })],
    [k[3].toBase58(), tokenAcc(TOKEN_PROGRAM_ID, { state: 'frozen' })],
    [k[4].toBase58(), tokenAcc(TOKEN_PROGRAM_ID, { holder: key().toBase58() })],
    [k[5].toBase58(), { owner: SystemProgram.programId, lamports: 1, data: Buffer.alloc(0) }],
    // k[6] missing: already closed
  ])
  const { conn } = fakeConnection(accounts)
  const shown = ['18446744073709551615', '1000', '0', '1000', '1000', '1000', '1000']
  const { targets, skipped } = await loadCloseTargets(conn, owner, pick(k, shown))
  expect(targets.map((t) => t.tokenAccount.toBase58())).toEqual(k.slice(0, 3).map((x) => x.toBase58()))
  expect(targets[0].rawAmount).toBe(2n ** 64n - 1n)
  expect(targets[0].decimals).toBe(9)
  expect(targets[1].programId.equals(TOKEN_2022_PROGRAM_ID)).toBe(true)
  expect(targets[1].mint.toBase58()).toBe(mint22)
  expect(targets[2].rawAmount).toBe(0n)
  expect(skipped).toEqual([
    { account: k[3].toBase58(), reason: 'frozen by issuer' },
    { account: k[4].toBase58(), reason: 'not owned by this wallet' },
    { account: k[5].toBase58(), reason: 'not a token account' },
    { account: k[6].toBase58(), reason: 'already closed' },
  ])
})

test('loadCloseTargets reads in chunks of 100', async () => {
  const keys = Array.from({ length: 250 }, key)
  const { conn, getMultipleParsedAccounts } = fakeConnection(
    new Map(keys.map((k) => [k.toBase58(), tokenAcc(TOKEN_PROGRAM_ID)])),
  )
  const { targets } = await loadCloseTargets(conn, owner, pick(keys))
  expect(getMultipleParsedAccounts.mock.calls.map((c) => c[0].length)).toEqual([100, 100, 50])
  expect(targets).toHaveLength(250)
})

test('loadCloseTargets skips an account whose balance moved since the screen was drawn', async () => {
  const a = key()
  const { conn } = fakeConnection(new Map([[a.toBase58(), tokenAcc(TOKEN_PROGRAM_ID, { amount: '2000' })]]))
  const { targets, skipped } = await loadCloseTargets(conn, owner, pick([a], ['1000']))
  expect(targets).toEqual([])
  expect(skipped).toEqual([{ account: a.toBase58(), reason: 'balance changed, refresh' }])
})

test('a Seeker Genesis Token is never a burn or sell target; other Token-2022 tokens still are', async () => {
  const [sgtAcc, plainAcc] = [key(), key()]
  const [sgtMint, plainMint] = [key().toBase58(), key().toBase58()]
  const mintAcc = (group: string): Acc => ({
    owner: TOKEN_2022_PROGRAM_ID,
    lamports: 1,
    data: {
      parsed: {
        type: 'mint',
        info: {
          extensions: [
            { extension: 'tokenGroupMember', state: { group, memberNumber: 7 } },
            { extension: 'metadataPointer', state: { metadataAddress: group } },
          ],
        },
      },
    },
  })
  const { conn } = fakeConnection(
    new Map([
      [sgtAcc.toBase58(), tokenAcc(TOKEN_2022_PROGRAM_ID, { amount: '1', decimals: 0, mint: sgtMint })],
      [plainAcc.toBase58(), tokenAcc(TOKEN_2022_PROGRAM_ID, { mint: plainMint })],
      [sgtMint, mintAcc(SGT_GROUP)],
      [plainMint, mintAcc(key().toBase58())],
    ]),
  )
  const { targets, skipped } = await loadCloseTargets(conn, owner, pick([sgtAcc, plainAcc], ['1', '1000']))
  expect(targets.map((t) => t.tokenAccount.toBase58())).toEqual([plainAcc.toBase58()])
  expect(skipped).toEqual([{ account: sgtAcc.toBase58(), reason: SGT_REASON }])
})

test('loadCloseTargets with nothing selected makes no RPC call', async () => {
  const { conn, getMultipleParsedAccounts } = fakeConnection(new Map())
  expect(await loadCloseTargets(conn, owner, [])).toEqual({ targets: [], skipped: [] })
  expect(getMultipleParsedAccounts).not.toHaveBeenCalled()
})

test('closedAccounts reports only accounts that are gone', async () => {
  const [a, b] = [key(), key()]
  const { conn } = fakeConnection(new Map([[a.toBase58(), tokenAcc(TOKEN_PROGRAM_ID)]]))
  expect([...(await closedAccounts(conn, [a, b]))]).toEqual([b.toBase58()])
})

test('closedAccounts retries while the network is still coming back after the wallet', async () => {
  const [a, b] = [key(), key()]
  const { conn, getMultipleAccountsInfo } = fakeConnection(new Map([[a.toBase58(), tokenAcc(TOKEN_PROGRAM_ID)]]))
  const offline = new Error('fetch failed: Unable to resolve host "api.devnet.solana.com"')
  getMultipleAccountsInfo.mockRejectedValueOnce(offline).mockRejectedValueOnce(offline)
  expect([...(await closedAccounts(conn, [a, b], () => 0))]).toEqual([b.toBase58()])
  expect(getMultipleAccountsInfo).toHaveBeenCalledTimes(3)
})

test('closedAccounts gives up after 5 failed reads', async () => {
  const { conn, getMultipleAccountsInfo } = fakeConnection(new Map())
  getMultipleAccountsInfo.mockRejectedValue(new Error('offline'))
  await expect(closedAccounts(conn, [key()], () => 0)).rejects.toThrow('offline')
  expect(getMultipleAccountsInfo).toHaveBeenCalledTimes(5)
})

function chainConnection(legacy: [PublicKey, Acc][], t22: [PublicKey, Acc][]) {
  return {
    getParsedTokenAccountsByOwner: jest.fn(async (_o: PublicKey, { programId }: { programId: PublicKey }) => ({
      value: (programId.equals(TOKEN_PROGRAM_ID) ? legacy : t22).map(([pubkey, account]) => ({ pubkey, account })),
    })),
  } as unknown as Connection
}

test('chain fallback: program labels, frozen rows excluded from rent and from burning', async () => {
  const [a, b, c] = [key(), key(), key()]
  const conn = chainConnection(
    [
      [a, tokenAcc(TOKEN_PROGRAM_ID)],
      [b, tokenAcc(TOKEN_PROGRAM_ID, { state: 'frozen' })],
    ],
    [[c, tokenAcc(TOKEN_2022_PROGRAM_ID, { amount: '0' })]],
  )
  const devnet = await positionsFromChain(conn, owner, 'devnet')
  const rows = Object.fromEntries(devnet.positions.map((p) => [p.token_account, p]))
  expect(rows[a.toBase58()].token_program).toBe('spl-token')
  expect(rows[c.toBase58()].token_program).toBe('token-2022')
  expect(rows[b.toBase58()].frozen).toBe(true)
  expect(isBurnable(rows[b.toBase58()])).toBe(false)
  expect(devnet.positions.filter(isBurnable)).toHaveLength(2)
  expect(devnet.summary.rent_reclaimable_sol).toBeCloseTo((2 * 2039280) / 1e9, 9)
  expect(devnet.summary.value_now_usd).toBe(0)
  expect(devnet.summary.cost_basis_usd).toBeNull()
  expect(devnet.positions.map((p) => p.rent_lamports)).toEqual([2039280, 2039280, 2039280])

  const mainnet = await positionsFromChain(conn, owner, 'mainnet')
  expect(new Set(mainnet.positions.map((p) => p.verdict))).toEqual(new Set(['REVIEW']))
})
