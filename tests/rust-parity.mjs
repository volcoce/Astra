import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import * as Astronomy from 'astronomy-engine';
import { BODY_IDS, mod, signed, angularDistance } from '../astro/core.mjs';
import { lahiriApprox, zodiacLongitude, natalAspects, houseOf } from './reference-rules.mjs';
import { dailySky, longitude, moonPhase, moonQuarters, moonSignChanges, natalChart, sunSignIngress, nextCrossing, nextCulmination, moonIlluminatedFraction, calculateMonth } from '../astro/runtime.mjs';
import { activeProvider, loadEngine, useEngine } from '../astro/ephemeris-provider.mjs';
import { referenceEngine, tropicalHouses } from './reference-engine.mjs';

import { selectHouseSystem, houseOf as applicationHouseOf } from '../astro/natal.mjs';

const file = new URL('../rust/target/wasm32-unknown-unknown/release/astra_core.wasm', import.meta.url);
const { instance } = await WebAssembly.instantiate(await readFile(file), {});
const wasm = instance.exports;
// Expected values come from the reference unless a test selects Rust.
useEngine(referenceEngine);
const angles = [-720, -360, -180, -0.001, -0, 0, 0.001, 29.999, 30, 179.999, 180, 359.999, 360, 720];
for (let i = 0; i < 256; i++) angles.push(((i * 7919) % 144001 - 72000) / 100);
const dates = ['1900-01-01T00:00:00Z', '1950-06-15T12:00:00Z', '2000-01-01T12:00:00Z', '2050-06-15T00:00:00Z', '2100-12-31T23:59:59Z'].map(v => new Date(v));

let comparisons = 0;
function close(actual, expected) {
  assert.ok(Number.isFinite(actual) && Number.isFinite(expected));
  assert.ok(Math.abs(actual - expected) <= 1e-10, `${actual} != ${expected}`);
  comparisons++;
}

test('experimental ABI and angular parity', () => {
  assert.equal(wasm.astra_abi_version(), 1);
  for (const a of angles) {
    for (const period of [1, 30, 360]) close(wasm.astra_mod(a, period), mod(a, period));
    close(wasm.astra_signed(a), signed(a));
    for (const b of angles) close(wasm.astra_angular_distance(a, b), angularDistance(a, b));
  }
});

test('legacy zodiac and approximate Lahiri parity 1900–2100', () => {
  for (const date of dates) {
    close(wasm.astra_lahiri_approx(date.getTime()), lahiriApprox(date));
    for (const a of angles) {
      close(wasm.astra_zodiac_longitude(a, date.getTime(), 0), zodiacLongitude(a, date, 'tropical'));
      close(wasm.astra_zodiac_longitude(a, date.getTime(), 1), zodiacLongitude(a, date, 'sidereal'));
    }
  }
  assert.ok(Number.isNaN(wasm.astra_zodiac_longitude(0, 0, 2)));
  console.log(`ASTRA Rust/WASM numeric comparisons: ${comparisons}`);
});


test('R2.1: natal aspect selection and rounded orbs match legacy JS', () => {
  const cases = [-720, -360, -180, -0.005, 0, 0.005, 29.999, 30, 45, 59.995,
    60, 75, 90, 105, 120, 150, 180, 359.995, 360, 720];
  for (let i = 0; i < 128; i++) cases.push(((i * 7919) % 144001 - 72000) / 100);
  const names = ['Conjonction', 'Sextile', 'Carré', 'Trigone', 'Opposition'];
  let checked = 0;
  function compare(a, b, limit) {
    const matches = natalAspects({ Sun: a, Mars: b }, limit);
    const expected = matches.length === 0 ? -1 :
      names.indexOf(matches[0].aspect) * 10000 + Math.round(matches[0].orb * 100);
    assert.equal(wasm.astra_natal_aspect(a, b, limit), expected, JSON.stringify({ a, b, limit }));
    checked++;
  }
  for (const a of cases) for (const b of cases) {
    for (const limit of [0, 5, 15, 30]) compare(a, b, limit);
  }
  for (const angle of [0, 60, 90, 120, 180]) {
    for (const offset of [-5.000000001, -5, -4.999999999, -0.005, 0, 0.005,
      4.999999999, 5, 5.000000001]) compare(0, angle + offset, 5);
  }
  for (const invalid of [NaN, Infinity, -Infinity, -1]) {
    assert.equal(wasm.astra_natal_aspect(0, 60, invalid), -2);
  }
  assert.equal(wasm.astra_natal_aspect(NaN, 60, 5), -2);
  assert.equal(wasm.astra_natal_aspect(Number.MAX_VALUE, -Number.MAX_VALUE, 5), -2);
  console.log(`ASTRA R2.1 pair comparisons: ${checked}`);
});


test('R2.2: equal and whole-sign cusps and house membership match legacy JS', () => {
  const cases = angles.map(a => mod(a));
  for (let i = 0; i < 12; i++) {
    for (const offset of [-1e-8, 0, 1e-8]) cases.push(mod(i * 30 + offset));
  }
  let checked = 0;
  for (const asc of cases) for (const [mode, system] of [[0, 'equal'], [1, 'whole']]) {
    const expected = selectHouseSystem({ ascendant: asc, midheaven: 123 }, system);
    const positions = [0, 180, 359.999];
    for (const [index, cusp] of expected.cusps.entries()) {
      assert.equal(wasm.astra_house_cusp(asc, mode, index + 1), cusp,
        JSON.stringify({ asc, system, index }));
      checked++;
      for (const offset of [-1e-8, 0, 1e-8]) positions.push(mod(cusp + offset));
    }
    for (const position of positions) {
      assert.equal(wasm.astra_house_of(asc, mode, position),
        houseOf(position, expected.cusps) ?? 0, JSON.stringify({ asc, system, position }));
      checked++;
    }
  }
  assert.ok(Number.isNaN(wasm.astra_house_cusp(0, 0, 0)));
  assert.ok(Number.isNaN(wasm.astra_house_cusp(0, 0, 13)));
  assert.ok(Number.isNaN(wasm.astra_house_cusp(0, 2, 1)));
  assert.ok(Number.isNaN(wasm.astra_house_cusp(360, 0, 1)));
  assert.ok(Number.isNaN(wasm.astra_house_cusp(NaN, 0, 1)));
  assert.equal(wasm.astra_house_of(0, 0, Infinity), 0);
  assert.equal(wasm.astra_house_of(0, 2, 0), 0);
  console.log(`ASTRA R2.2 cusp and membership comparisons: ${checked}`);
});


test('Placidus, ASC and MC agree with the JS reference across dates and latitudes', () => {
  const fixtures = [
    ['2006-08-22T07:23:00Z', 43.6045, 1.444, 5.4144312391291],
    ['1994-05-12T16:40:00Z', 48.85, 2.35, 8.014798919353073],
    ['2026-01-01T12:00:00Z', 40.7, -74, 18.743671574307402],
    ['2000-06-01T00:00:00Z', -35, 149, 16.65213287099461],
    ['1900-01-01T00:00:00Z', 0, 0, 0],
    ['2100-12-31T23:59:59Z', 66.55, -179.999, 23.999],
  ];
  // Deterministic regression grid across the supported civil date range.
  const epochs = [
    '1900-01-01T00:00:00Z',
    '1950-06-15T12:00:00Z',
    '2000-01-01T12:00:00Z',
    '2026-01-01T12:00:00Z',
    '2050-06-15T00:00:00Z',
    '2100-12-31T23:59:59Z',
  ];
  for (let i = 0; i < 128; i++) {
    const latitude = ((i * 3719) % 13311) / 100 - 66.55;
    const longitude = ((i * 7919) % 36000) / 100 - 180;
    const gast = ((i * 1597) % 24000) / 1000;
    fixtures.push([epochs[i % epochs.length], latitude, longitude, gast]);
  }
  for (const lat of [-89.999, -78, -66.56, 66.56, 78, 89.999]) {
    fixtures.push(['2026-01-01T12:00:00Z', lat, 15, 18.7436715743]);
  }

  let checked = 0;
  let placidus = 0;
  let fallbacks = 0;
  const angularDelta = (a, b) => Math.abs(mod(a - b + 180, 360) - 180);
  for (const [iso, lat, lon, gast] of fixtures) {
    const date = new Date(iso);
    const expected = tropicalHouses(date, lat, lon, gast);
    const args = [date.getTime(), lat, lon, gast];
    const expectedValues = [
      expected.ascendant,
      expected.midheaven,
      ...expected.cusps,
      expected.polarFallback ? 1 : 0,
    ];
    expectedValues.forEach((value, field) => {
      const actual = wasm.astra_tropical_house_value(...args, field);
      assert.ok(Number.isFinite(actual), JSON.stringify({ iso, lat, lon, gast, field, actual }));
      if (field === 14) {
        assert.equal(actual, value, JSON.stringify({ iso, lat, lon, gast, field }));
      } else {
        assert.ok(
          angularDelta(actual, value) <= 2e-6,
          JSON.stringify({ iso, lat, lon, gast, field, actual, expected: value }),
        );
      }
      checked++;
    });
    if (expected.polarFallback) fallbacks++;
    else placidus++;
  }

  const epoch = Date.parse('2026-01-01T12:00:00Z');
  for (const invalid of [
    [NaN, 0, 0, 12, 0],
    [epoch + 0.5, 0, 0, 12, 0],
    [epoch, 90, 0, 12, 0],
    [epoch, 0, 181, 12, 0],
    [epoch, 0, 0, Infinity, 0],
    [epoch, 0, 0, 12, 15],
  ]) {
    assert.ok(Number.isNaN(wasm.astra_tropical_house_value(...invalid)));
  }
  assert.ok(placidus > 0 && fallbacks > 0);
  console.log(`ASTRA Rust/JS house geometry: ${checked} comparisons (${placidus} Placidus, ${fallbacks} polar fallback cases)`);
});


test('All ten bodies, moon phase and sidereal time match the JS reference', () => {
  assert.equal(wasm.astra_ephemeris_version(), 1);
  // UTC domain with the application's search margins (docs/rust-astronomical-envelope.md).
  const min = Date.UTC(1900, 0, 1) - 731 * 86400000 - 3600000;
  const max = Date.UTC(2101, 0, 1) - 1 + 731 * 86400000 + 3600000;
  const tolerance = 1e-7;
  const count = 4096;
  const worst = {};
  const compare = (name, date, actual, expected, period = 360) => {
    assert.ok(Number.isFinite(actual) && actual >= 0 && actual < period, `${name} ${date.toISOString()}: ${actual}`);
    const delta = Math.abs(mod(actual - expected + period / 2, period) - period / 2);
    assert.ok(delta <= tolerance, `${name} ${date.toISOString()}: ${actual} != ${expected}`);
    worst[name] = Math.max(worst[name] ?? 0, delta);
  };
  for (let index = 0; index <= count; index++) {
    const date = new Date(Math.round(min + (max - min) * index / count));
    const ms = date.getTime();
    for (const [code, body] of BODY_IDS.entries()) {
      compare(body, date, wasm.astra_body_longitude(code, ms, 0), longitude(body, date));
      compare(`${body} sidereal`, date, wasm.astra_body_longitude(code, ms, 1), longitude(body, date, 'sidereal'));
    }
    compare('moon phase', date, wasm.astra_moon_phase(ms), moonPhase(date));
    compare('sidereal time', date, wasm.astra_sidereal_time(ms), Astronomy.SiderealTime(date), 24);
  }
  for (const invalid of [min - 1, max + 1, 0.5, NaN, Infinity]) {
    assert.ok(Number.isNaN(wasm.astra_body_longitude(0, invalid, 0)));
    assert.ok(Number.isNaN(wasm.astra_moon_phase(invalid)));
    assert.ok(Number.isNaN(wasm.astra_sidereal_time(invalid)));
  }
  assert.ok(Number.isNaN(wasm.astra_body_longitude(10, 0, 0)));
  assert.ok(Number.isNaN(wasm.astra_body_longitude(0, 0, 2)));
  console.log(`ASTRA ephemeris comparisons: ${(count + 1) * 22}; worst difference in degrees (hours for sidereal time): ` +
    JSON.stringify(worst));
});


test('Quarters, lit fraction, rise, set and culmination match the JS reference', () => {
  const min = -2272150800000, max = 4197142799999, count = 600;
  const seen = { quarter: 0, event: 0, absent: 0, polar: 0, culmination: 0 };
  let worst = 0, worstLit = 0;
  const instant = (actual, expected, label) => {
    assert.ok(Number.isFinite(actual), label);
    const delta = Math.abs(actual - expected.getTime());
    assert.ok(delta <= 1, `${label}: ${delta} ms`);
    worst = Math.max(worst, delta);
  };
  for (let index = 0; index <= count; index++) {
    const ms = Math.round(min + (max - min) * index / count), date = new Date(ms);
    const quarter = Astronomy.SearchMoonQuarter(date);
    assert.equal(wasm.astra_next_moon_quarter(ms, 0), quarter.quarter);
    instant(wasm.astra_next_moon_quarter(ms, 1), quarter.time.date, `quarter ${ms}`);
    seen.quarter++;
    const lit = Math.abs(wasm.astra_moon_illuminated_fraction(ms) - Astronomy.Illumination('Moon', date).phase_fraction);
    assert.ok(lit <= 1e-10, `${ms}: ${lit}`);
    worstLit = Math.max(worstLit, lit);
    // Whole globe, both poles included; every body in turn, the Sun and Moon always.
    const latitude = (index * 3719 % 18001) / 100 - 90, longitude = (index * 7919 % 36001) / 100 - 180, height = index * 37 % 3000;
    const place = new Astronomy.Observer(latitude, longitude, height);
    for (const code of [0, 1, 2 + index % 8]) {
      const label = `${BODY_IDS[code]} ${ms} ${latitude} ${longitude}`;
      for (const [direction, sign] of [[0, 1], [1, -1]]) {
        const expected = Astronomy.SearchRiseSet(BODY_IDS[code], place, sign, date, 1.3);
        const actual = wasm.astra_next_crossing(code, latitude, longitude, height, direction, ms, 1.3);
        if (!expected) {
          assert.equal(actual, Infinity, label);
          seen.absent++;
        } else {
          instant(actual, expected.date, label);
          seen[Math.abs(latitude) > 66.6 ? 'polar' : 'event']++;
        }
      }
      instant(wasm.astra_next_culmination(code, latitude, longitude, height, ms),
        Astronomy.SearchHourAngle(BODY_IDS[code], place, 0, date).time.date, label);
      seen.culmination++;
    }
  }
  for (const [name, total] of Object.entries(seen)) assert.ok(total > 100, `${name}: ${total}`);
  const valid = [0, 48, 2, 35, 0, 0, 1];
  assert.ok(Number.isFinite(wasm.astra_next_crossing(...valid)));
  for (const [position, value] of [[0, 10], [1, 91], [1, NaN], [2, 181], [3, 11001], [3, NaN], [4, 2],
    [5, 0.5], [5, max + 1], [6, -1], [6, NaN], [6, Infinity], [6, 367]]) {
    assert.ok(Number.isNaN(wasm.astra_next_crossing(...valid.with(position, value))), `${position} ${value}`);
  }
  assert.ok(Number.isNaN(wasm.astra_next_culmination(10, 48, 2, 35, 0)));
  assert.ok(Number.isNaN(wasm.astra_next_culmination(0, 48, 2, 35, NaN)));
  assert.ok(Number.isNaN(wasm.astra_next_moon_quarter(0, 2)));
  assert.ok(Number.isNaN(wasm.astra_next_moon_quarter(NaN, 1)));
  assert.ok(Number.isNaN(wasm.astra_moon_illuminated_fraction(Infinity)));
  console.log(`ASTRA event comparisons: ${JSON.stringify(seen)}; worst ${worst} ms, lit fraction ${worstLit}`);
});


test('Rust rules match the former JavaScript rules', async () => {
  await loadEngine(await readFile(file));
  const rust = activeProvider(), reference = referenceEngine;
  useEngine(reference);
  const HOUR = 3600000, DAY = 24 * HOUR;
  const seen = { retrograde: 0, direct: 0, sign: 0, sameSign: 0, exact: 0, nearest: 0, none: 0, closest: 0, house: 0 };
  let worst = 0;
  // Crossings are bisected, so each engine may stop one step (10 ms) apart.
  const instant = (actual, expected, label, limit = 11) => {
    assert.equal(actual === null, expected === null, label);
    if (!expected) return false;
    const delta = Math.abs(actual - expected);
    assert.ok(delta <= limit, `${label}: ${delta} ms`);
    worst = Math.max(worst, delta);
    return true;
  };
  const min = Date.UTC(1900, 0, 1), max = Date.UTC(2100, 11, 31);
  for (let index = 0; index <= 400; index++) {
    const date = new Date(Math.round(min + (max - min) * index / 400)), label = date.toISOString();
    for (const body of BODY_IDS) {
      const expected = reference.isRetrograde(body, date);
      assert.equal(rust.isRetrograde(body, date), expected, `${body} ${label}`);
      seen[expected ? 'retrograde' : 'direct']++;
      for (const mode of ['tropical', 'sidereal']) {
        const until = new Date(+date + (body === 'Moon' ? 1.5 : 9) * DAY);
        const args = [body, date, until, mode];
        seen[instant(rust.nextSignChange(...args), reference.nextSignChange(...args), `sign ${args}`, 1) ? 'sign' : 'sameSign']++;
      }
    }
    const body = BODY_IDS[index % 10], other = index % 3 ? BODY_IDS[(index + 1 + index % 9) % 10] : index * 37 % 360;
    if (body !== other) {
      const point = typeof other === 'number' ? other : reference.longitude(other, date, 'tropical');
      const aspect = reference.closestAspect(reference.longitude(body, date, 'tropical'), point);
      const args = [body, other, aspect, date];
      seen[instant(rust.nearestExactAspect(...args), reference.nearestExactAspect(...args), `nearest ${body} ${other} ${label}`) ? 'nearest' : 'none']++;
    }
  }
  // Two years of days, including the 23 and 25 hour ones, spread over the domain.
  for (let index = 0; index < 730; index++) {
    const from = new Date(min + index * 100 * DAY), until = new Date(+from + (23 + index % 3) * HOUR);
    const expected = reference.exactAspects(from, until), actual = rust.exactAspects(from, until);
    const key = ({ a, b, angle }) => `${a} ${b} ${angle}`;
    assert.deepEqual(actual.map(key), expected.map(key), from.toISOString());
    for (const [i, aspect] of expected.entries()) instant(actual[i].at, aspect.at, `${key(aspect)} ${from.toISOString()}`);
    seen.exact += expected.length;
  }
  for (const a of angles) for (const b of angles) {
    assert.deepEqual(rust.closestAspect(a, b), reference.closestAspect(a, b), `${a} ${b}`);
    for (const limit of [0, 1, 5]) assert.deepEqual(rust.natalAspect(a, b, limit), reference.natalAspect(a, b, limit));
    const next = b + 1 + Math.abs(a) % 40;
    for (const longitude of [a, b, next]) assert.equal(rust.inHouse(longitude, b, next), reference.inHouse(longitude, b, next), `${longitude} ${b} ${next}`);
    seen.closest++;
  }
  for (const angle of angles) assert.equal(rust.signIndex(angle), reference.signIndex(angle));
  for (let index = 0; index < 200; index++) {
    const cusps = tropicalHouses(new Date(min + index * 365 * DAY), index % 131 - 65, index * 7 % 360 - 180, index % 24).cusps;
    for (const longitude of [...cusps, ...cusps.map(c => c - 1e-9), ...angles.slice(0, 40)]) {
      useEngine(rust);
      const actual = applicationHouseOf(longitude, cusps);
      useEngine(reference);
      assert.equal(actual, houseOf(longitude, cusps), `${longitude} in ${cusps}`);
      seen.house++;
    }
  }
  for (const [name, total] of Object.entries(seen)) assert.ok(total > 20, `${name}: ${total}`);
  console.log(`ASTRA rule comparisons: ${JSON.stringify(seen)}; worst ${worst} ms`);
});


test('Application results are the same with Rust and the JS reference', async () => {
  await loadEngine(await readFile(file));
  const rust = activeProvider();
  const both = compute => {
    try {
      useEngine(referenceEngine);
      const expected = compute();
      useEngine(rust);
      return [expected, compute()];
    } finally {
      useEngine(referenceEngine);
    }
  };
  // Same structure, text and booleans; numbers within the house tolerance.
  const same = (actual, expected, path) => {
    if (typeof expected === 'number') assert.ok(Math.abs(actual - expected) <= 2e-6, `${path}: ${actual} != ${expected}`);
    else if (expected && typeof expected === 'object') {
      assert.deepEqual(Object.keys(actual), Object.keys(expected), path);
      for (const key of Object.keys(expected)) if (key !== 'engine') same(actual[key], expected[key], `${path}.${key}`);
    } else assert.equal(actual, expected, path);
  };
  const profiles = [
    { date: '1994-05-12', time: '18:40', timezone: 'Europe/Paris', latitude: 48.8534, longitude: 2.3488 },
    { date: '1900-01-01', time: '00:00', timezone: 'Pacific/Auckland', latitude: -36.85, longitude: 174.76 },
    { date: '2100-12-31', time: '23:59', timezone: 'Pacific/Honolulu', latitude: 21.31, longitude: -157.86 },
    { date: '1985-06-21', time: '12:00', timezone: 'Europe/Oslo', latitude: 69.65, longitude: 18.96 },
    { date: '2000-02-29', time: null, timeKnown: false, timezone: 'Asia/Tokyo', latitude: 35.68, longitude: 139.69 },
  ];
  for (const [index, profile] of profiles.entries()) {
    for (const mode of ['tropical', 'sidereal']) for (const system of ['placidus', 'equal', 'whole']) {
      const [expected, actual] = both(() => natalChart(profile, mode, system));
      same(actual, expected, `chart ${index} ${mode} ${system}`);
      assert.notEqual(actual.engine, expected.engine);
    }
  }
  const [expected, actual] = both(() => moonQuarters(new Date('2026-01-01T00:00:00Z'), 50)
    .map(({ quarter, at }) => [quarter, at.toISOString()]));
  assert.deepEqual(actual, expected);
  const [month, rustMonth] = both(() => ({ ...calculateMonth(profiles[0], 2026, 8), calculatedAt: null }));
  assert.ok(month.phases > 3);
  same(rustMonth.phases, month.phases, 'month phases');
  const paris = { latitude: 48.8566, longitude: 2.3522, height: 35 };
  // Ingress instants are bisected to seconds; compare the displayed day data.
  for (let day = Date.UTC(2026, 0, 1, 12); day < Date.UTC(2027, 0, 1); day += 86400000) {
    const date = new Date(day).toISOString().slice(0, 10);
    const [expected, actual] = both(() => ({
      sky: dailySky(date, 'Europe/Paris'),
      sun: sunSignIngress(date, 'Europe/Paris'),
      moon: moonSignChanges(date, 'Europe/Paris'),
      lit: moonIlluminatedFraction(new Date(day)),
      times: ['Sun', 'Moon'].flatMap(body => [
        ...['rise', 'set'].map(event => nextCrossing(body, paris, event, new Date(day), 1.3)),
        nextCulmination(body, paris, new Date(day))
      ].map(at => at && at.toISOString()))
    }));
    same(actual, expected, date);
  }
});
