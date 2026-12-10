import { expect, test } from '@jest/globals'
import { assertShape } from '@/lib/api'

test('assertShape fills symbol/name the backend leaves null', () => {
  const r = assertShape({
    wallet: 'w',
    summary: {},
    positions: [
      { mint: 'HyU5k4ZKMkLNnbuZ', symbol: null, name: null },
      { mint: 'x', symbol: 'BONK', name: 'Bonk' },
    ],
  })
  expect(r.positions[0].symbol).toBe('HYU5')
  expect(r.positions[0].name).toBe('Token HyU5k4')
  expect(r.positions[1].symbol).toBe('BONK')
  expect(() => assertShape({ positions: 'nope' })).toThrow()
})
