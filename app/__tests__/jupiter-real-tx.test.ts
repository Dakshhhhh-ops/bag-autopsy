import { expect, test } from '@jest/globals'
import { AddressLookupTableAccount, Connection, Keypair, PublicKey, VersionedTransaction } from '@solana/web3.js'
import { JupQuote, assertSwapSafe, assertSwapTx, base64ToBytes } from '@/lib/jupiter'
// A real unsigned Jupiter mainnet sell (TOUCHGRASS -> SKR via Pump.fun AMM + Meteora DLMM): compute budget,
// ATA create for SKR, Jupiter route, CloseAccount of the wallet's wSOL account, two lookup tables.
// The RPC state around it (token accounts, balance, simulated post-state) was captured at the same time.
import fx from './fixtures/jupiter-sell-touchgrass-skr.json'

const owner = new PublicKey(fx.owner)
const tx = () => VersionedTransaction.deserialize(base64ToBytes(fx.tx))
const quote = fx.quote as unknown as JupQuote

const tokenData = (amount: string) => {
  const b = Buffer.alloc(165)
  b.writeBigUInt64LE(BigInt(amount), 64)
  return b
}

// Not in the capture: the guard now also watches the SKR ATA the swap creates (under both token programs).
// Its post-state is set to the quoted payout; the other program's ATA stays empty.
const withPayout = (post: typeof fx.post, out = quote.outAmount) => [...post, { lamports: 2039280, amount: out }, null]

function conn(post = withPayout(fx.post)) {
  const accts = (list: { pubkey: string; amount: string }[]) =>
    list.map((a) => ({ pubkey: new PublicKey(a.pubkey), account: { data: tokenData(a.amount) } }))
  const c = {
    getAddressLookupTable: async (k: PublicKey) => {
      const t = fx.tables.find((x) => x.key === k.toBase58())!
      return {
        value: new AddressLookupTableAccount({
          key: k,
          state: {
            deactivationSlot: 2n ** 64n - 1n,
            lastExtendedSlot: 0,
            lastExtendedSlotStartIndex: 0,
            addresses: t.addresses.map((a) => new PublicKey(a)),
          },
        }),
      }
    },
    getTokenAccountsByOwner: async (_o: PublicKey, f: { mint: PublicKey }) => ({
      value: accts(f.mint.toBase58() === quote.inputMint ? fx.inAccounts : fx.outAccounts),
    }),
    getBalance: async () => fx.solBefore,
    simulateTransaction: async () => ({
      value: {
        err: null,
        accounts: post.map(
          (a) =>
            a && { lamports: a.lamports, data: [a.amount ? tokenData(a.amount).toString('base64') : '', 'base64'] },
        ),
      },
    }),
  }
  return c as unknown as Connection
}

test('a real Jupiter mainnet sell passes assertSwapTx and assertSwapSafe', async () => {
  expect(() => assertSwapTx(tx(), owner, 'mainnet')).not.toThrow()
  await expect(assertSwapSafe(conn(), tx(), owner, quote)).resolves.toBeUndefined()
})

test('the same real sell is refused for any other wallet', async () => {
  const other = Keypair.generate().publicKey
  expect(() => assertSwapTx(tx(), other, 'mainnet')).toThrow('fee payer')
  await expect(assertSwapSafe(conn(), tx(), other, quote)).rejects.toThrow('sends its SOL elsewhere')
})

test('the same real sell is refused when simulation takes more than quoted', async () => {
  const post = withPayout([fx.post[0], { ...fx.post[1]!, amount: '0' }])
  await expect(assertSwapSafe(conn(post), tx(), owner, quote)).rejects.toThrow('more tokens than the quote')
})

test('the same real sell is refused when the simulation pays out nothing', async () => {
  await expect(assertSwapSafe(conn(withPayout(fx.post, '0')), tx(), owner, quote)).rejects.toThrow(
    'pay you less than the quote',
  )
})
