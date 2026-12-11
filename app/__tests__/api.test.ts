import { expect, test } from '@jest/globals'
import { assertShape, cleanText } from '@/lib/api'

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

test('assertShape strips hidden and control characters from token text and caps the length', () => {
  const r = assertShape({
    wallet: 'w',
    summary: {},
    positions: [
      { mint: 'm1', symbol: 'OLIVIAㅤ', name: 'X\n\nSafe' },
      { mint: 'm2', symbol: '‮GNOB', name: 'a​b﻿' + 'n'.repeat(60) },
      { mint: 'HyU5k4ZKMkLNnbuZ', symbol: 'ㅤ​', name: '‮' },
    ],
  })
  expect(r.positions[0].symbol).toBe('OLIVIA')
  expect(r.positions[0].name).not.toMatch(/\n/)
  expect(r.positions[1].symbol).toBe('GNOB') // RTL override removed
  expect(r.positions[1].name).toHaveLength(40)
  expect(r.positions[1].name.startsWith('abn')).toBe(true)
  // nothing visible left: falls back like a null symbol/name
  expect(r.positions[2].symbol).toBe('HYU5')
  expect(r.positions[2].name).toBe('Token HyU5k4')
  expect(cleanText('ABCDEFGHIJKLMNOP', 12)).toBe('ABCDEFGHIJKL')
})
