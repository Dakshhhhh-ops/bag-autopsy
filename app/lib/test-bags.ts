import { PublicKey, SystemProgram, TransactionInstruction } from '@solana/web3.js'
import {
  MINT_SIZE,
  TOKEN_PROGRAM_ID,
  createAssociatedTokenAccountIdempotentInstruction,
  createInitializeMint2Instruction,
  createMintToInstruction,
  getAssociatedTokenAddressSync,
} from '@solana/spl-token'
import { chunk } from './burn'

export const TEST_BAG_COUNT = 10
export const BAGS_PER_TX = 3
const DECIMALS = 6

/**
 * Instructions for one junk devnet token: mint account derived with createAccountWithSeed so the
 * wallet is the only signer (no extra keypair to co-sign over MWA), then ATA + mintTo.
 * amount 0 leaves an empty account, which exercises the close-only path.
 */
export async function testBagInstructions(
  owner: PublicKey,
  seed: string,
  amount: bigint,
  mintRentLamports: number,
): Promise<{ mint: PublicKey; ixs: TransactionInstruction[] }> {
  const mint = await PublicKey.createWithSeed(owner, seed, TOKEN_PROGRAM_ID)
  const ata = getAssociatedTokenAddressSync(mint, owner, false, TOKEN_PROGRAM_ID)
  const ixs = [
    SystemProgram.createAccountWithSeed({
      fromPubkey: owner,
      basePubkey: owner,
      seed,
      newAccountPubkey: mint,
      lamports: mintRentLamports,
      space: MINT_SIZE,
      programId: TOKEN_PROGRAM_ID,
    }),
    createInitializeMint2Instruction(mint, DECIMALS, owner, null, TOKEN_PROGRAM_ID),
    createAssociatedTokenAccountIdempotentInstruction(owner, ata, owner, mint, TOKEN_PROGRAM_ID),
  ]
  if (amount > 0n) ixs.push(createMintToInstruction(mint, ata, owner, amount, [], TOKEN_PROGRAM_ID))
  return { mint, ixs }
}

/** Seeds are max 32 chars; a run id keeps repeated presses from colliding with earlier mints. */
export function testBagSeed(runId: string, i: number): string {
  return `bag${runId}-${i}`.slice(0, 32)
}

export async function testBagGroups(
  owner: PublicKey,
  runId: string,
  mintRentLamports: number,
): Promise<TransactionInstruction[][]> {
  const bags = await Promise.all(
    Array.from({ length: TEST_BAG_COUNT }, (_, i) =>
      // last bag is minted empty so judges can see a close-without-burn
      testBagInstructions(
        owner,
        testBagSeed(runId, i),
        i === TEST_BAG_COUNT - 1 ? 0n : BigInt((i + 1) * 1_000_000) * 1000n,
        mintRentLamports,
      ),
    ),
  )
  return chunk(bags, BAGS_PER_TX).map((g) => g.flatMap((b) => b.ixs))
}
