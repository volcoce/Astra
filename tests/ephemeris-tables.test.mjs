import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {OUTPUT, renderTables, rustFloat} from '../scripts/generate-ephemeris-tables.mjs'

test('Rust planetary tables match the locked astronomy-engine package', () => {
  assert.equal(readFileSync(OUTPUT, 'utf8'), renderTables())
})

test('Rust literals keep the exact JavaScript value', () => {
  for (const value of [0, -58400, 26087.9031415742, 1e-7, -0.00050525450073192, 104351.61256629678]) {
    assert.equal(Number(rustFloat(value).replaceAll('_', '')), value)
  }
})
