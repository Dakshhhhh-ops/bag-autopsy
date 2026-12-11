import { expect, test } from '@jest/globals'
import { SAMPLE } from '@/lib/api'

// The bundled demo renders before any network data: every row must have display text.
test('bundled demo rows all have a symbol and name after cleaning', () => {
  expect(SAMPLE.positions.length).toBeGreaterThan(0)
  for (const p of SAMPLE.positions) {
    expect(typeof p.symbol).toBe('string')
    expect(p.symbol.length).toBeGreaterThan(0)
    expect(typeof p.name).toBe('string')
    expect(p.name.length).toBeGreaterThan(0)
  }
})

test('the report screen uses the cleaned demo, never the raw fixture', () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const src: string = require('fs').readFileSync(require('path').join(__dirname, '../app/positions.tsx'), 'utf8')
  expect(src).not.toMatch(/fixtures\/sample\.json/)
})
