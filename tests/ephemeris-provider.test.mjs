import test from 'node:test'
import assert from 'node:assert/strict'
import {createRustProvider, engineId, loadRustEngine, selectEngine} from '../astro/ephemeris-provider.mjs'

const exportsStub = {
  astra_abi_version: () => 1, astra_ephemeris_version: () => 1,
  astra_body_longitude: () => 12, astra_moon_phase: () => 34, astra_sidereal_time: () => 5,
  astra_next_moon_quarter: (ms, field) => field ? ms + 1 : 2, astra_moon_illuminated_fraction: () => 0.5,
  astra_next_crossing: (body, latitude, longitude, height, direction) => direction ? Infinity : 1000, astra_next_culmination: () => 2000,
  astra_tropical_house_value: (...args) => args.at(-1) === 14 ? 1 : args.at(-1)
}
const at = new Date('2026-01-01T12:00:00Z')

test('JavaScript is the default engine and Rust needs an explicit load', () => {
  assert.equal(engineId(), 'astronomy-engine@2.1.19')
  assert.throws(() => selectEngine('rust'), /non chargé/)
  assert.throws(() => selectEngine('other'), /inconnu/)
  assert.equal(engineId(), 'astronomy-engine@2.1.19')
})

test('a corrupt module is rejected without changing the engine', async () => {
  await assert.rejects(loadRustEngine(new Uint8Array([1, 2, 3])))
  assert.throws(() => selectEngine('rust'), /non chargé/)
  assert.equal(engineId(), 'astronomy-engine@2.1.19')
})

test('the Rust adapter checks versions and exports', () => {
  assert.throws(() => createRustProvider({...exportsStub, astra_abi_version: () => 2}), /non prise en charge/)
  assert.throws(() => createRustProvider({...exportsStub, astra_ephemeris_version: () => 2}), /non prise en charge/)
  assert.throws(() => createRustProvider({...exportsStub, astra_moon_phase: undefined}), /astra_moon_phase/)
})

test('unsupported Rust values throw instead of using JavaScript', () => {
  const missing = createRustProvider({...exportsStub, astra_body_longitude: () => NaN, astra_sidereal_time: () => NaN})
  assert.throws(() => missing.tropicalLongitude('Sun', at), /indisponible/)
  assert.throws(() => missing.houses(at, 48, 2), /indisponible/)
  assert.throws(() => missing.tropicalLongitude('Chiron', at), /inconnu/)
})

test('Rust house fields keep the application shape and polar label', () => {
  assert.deepEqual(createRustProvider(exportsStub).houses(at, 48, 2), {
    ascendant: 0, midheaven: 1, system: 'Maisons égales',
    cusps: [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13], polarFallback: true
  })
})

test('Rust events become dates, and an absent rise or set is null', () => {
  const engine = createRustProvider(exportsStub), place = {latitude: 48, longitude: 2, height: 35}
  assert.deepEqual(engine.nextMoonQuarter(new Date(5)), {quarter: 2, at: new Date(6)})
  assert.deepEqual(engine.nextCrossing('Sun', place, 'rise', at, 1), new Date(1000))
  assert.equal(engine.nextCrossing('Sun', place, 'set', at, 1), null)
  assert.deepEqual(engine.nextCulmination('Moon', place, at), new Date(2000))
  const failing = createRustProvider({...exportsStub, astra_next_crossing: () => NaN, astra_next_culmination: () => NaN})
  assert.throws(() => failing.nextCrossing('Sun', place, 'rise', at, 1), /indisponible/)
  assert.throws(() => failing.nextCulmination('Sun', place, at), /indisponible/)
})
