import { expect, test } from '@jest/globals'
import { Keypair, SystemProgram } from '@solana/web3.js'
import { TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from '@solana/spl-token'
import { closeBlocker } from '@/lib/chain'

const owner = Keypair.generate().publicKey
const acct = (programOwner = TOKEN_PROGRAM_ID, info: object = {}) => ({
  owner: programOwner,
  data: { parsed: { type: 'account', info: { owner: owner.toBase58(), state: 'initialized', ...info } } },
})

test('closeBlocker guards what the backend claims', () => {
  expect(closeBlocker(acct(), owner)).toBeNull()
  expect(closeBlocker(acct(TOKEN_2022_PROGRAM_ID), owner)).toBeNull()
  expect(closeBlocker(null, owner)).toBe('already closed')
  expect(closeBlocker(acct(SystemProgram.programId), owner)).toBe('not a token account')
  expect(closeBlocker(acct(TOKEN_PROGRAM_ID, { owner: Keypair.generate().publicKey.toBase58() }), owner)).toBe(
    'not owned by this wallet',
  )
  expect(closeBlocker(acct(TOKEN_PROGRAM_ID, { state: 'frozen' }), owner)).toBe('frozen by issuer')
})
