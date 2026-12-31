import test from 'node:test'
import assert from 'node:assert/strict'
import {activeProvider, createRustProvider, engineId, loadEngine} from '../astro/ephemeris-provider.mjs'

const exportsStub = {
  astra_abi_version: () => 1, astra_ephemeris_version: () => 1,
  astra_body_longitude: () => 12, astra_moon_phase: () => 34, astra_sidereal_time: () => 5,
  astra_next_moon_quarter: (ms, field) => field ? ms + 1 : 2, astra_moon_illuminated_fraction: () => 0.5,
  astra_next_crossing: (body, latitude, longitude, height, direction) => direction ? Infinity : 1000, astra_next_culmination: () => 2000,
  astra_lahiri_approx: () => 24, astra_is_retrograde: () => 1, astra_sign_of: () => 3,
  astra_next_sign_change: (body, zodiac) => zodiac ? Infinity : 3000,
  astra_find_exact_aspects: () => 1, astra_exact_aspect_value: (index, field) => [0, 9, 240, 4000][field],
  astra_closest_aspect: (first, second, field) => [2, 0.25, 1][field],
  astra_nearest_exact_aspect: (...args) => args[1] === 10 ? args[2] : Infinity,
  astra_natal_aspect: (first, second, limit) => limit ? 30125 : -1,
  astra_house_cusp: (ascendant, system, house) => system * 100 + house, astra_in_house: () => 0,
  astra_tropical_house_value: (...args) => args.at(-1) === 14 ? 1 : args.at(-1)
}
const at = new Date('2026-01-01T12:00:00Z')

test('nothing is calculated before the engine is loaded, and a corrupt module stays unused', async () => {
  assert.throws(() => activeProvider(), /non chargé/)
  await assert.rejects(loadEngine(new Uint8Array([1, 2, 3])))
  assert.throws(() => activeProvider(), /non chargé/)
  await import('./engine.mjs')
  assert.equal(engineId(), 'astra-core@ephemeris-1')
  await assert.rejects(loadEngine(new Uint8Array([1, 2, 3])))
  assert.equal(engineId(), 'astra-core@ephemeris-1')
})

test('the Rust adapter checks versions and exports', () => {
  assert.throws(() => createRustProvider({...exportsStub, astra_abi_version: () => 2}), /non prise en charge/)
  assert.throws(() => createRustProvider({...exportsStub, astra_ephemeris_version: () => 2}), /non prise en charge/)
  assert.throws(() => createRustProvider({...exportsStub, astra_moon_phase: undefined}), /astra_moon_phase/)
})

test('unsupported Rust values throw', () => {
  const missing = createRustProvider({...exportsStub, astra_body_longitude: () => NaN, astra_sidereal_time: () => NaN})
  assert.throws(() => missing.longitude('Sun', at, 'tropical'), /indisponible/)
  assert.throws(() => missing.houses(at, 48, 2), /indisponible/)
  assert.throws(() => missing.longitude('Chiron', at, 'tropical'), /inconnu/)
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

test('Rust rules keep the application shape', () => {
  const engine = createRustProvider(exportsStub)
  assert.equal(engine.isRetrograde('Mars', at), true)
  assert.deepEqual(engine.nextSignChange('Moon', at, at), new Date(3000))
  assert.equal(engine.nextSignChange('Moon', at, at, 'sidereal'), null)
  assert.deepEqual(engine.exactAspects(at, at), [{a: 'Sun', b: 'Pluto', angle: 240, at: new Date(4000)}])
  const aspect = engine.closestAspect(1, 2)
  assert.deepEqual(aspect, {index: 2, orb: 0.25, ahead: true})
  assert.deepEqual(engine.nearestExactAspect('Moon', 5000, aspect, at), new Date(5000))
  assert.equal(engine.nearestExactAspect('Moon', 'Sun', aspect, at), null)
  assert.deepEqual(engine.natalAspect(0, 120, 5), {index: 3, orb: 1.25})
  assert.equal(engine.natalAspect(0, 120, 0), null)
  assert.deepEqual(engine.houseCusps(0, 'whole').slice(0, 2), [101, 102])
  assert.equal(engine.inHouse(1, 2, 3), false)
  const failing = createRustProvider({...exportsStub, astra_natal_aspect: () => -2, astra_find_exact_aspects: () => NaN})
  assert.throws(() => failing.natalAspect(0, 0, -1), /Aspect/)
  assert.throws(() => failing.exactAspects(at, at), /indisponible/)
})
