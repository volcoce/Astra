import test from 'node:test';import assert from 'node:assert/strict';
import './engine.mjs';
import {angularDistance,mod,signed,localToUtc,validateProfile,wallFields} from '../astro/core.mjs';
import {activeProvider} from '../astro/ephemeris-provider.mjs';
import {longitude} from '../astro/runtime.mjs';
import {lahiriApprox} from './reference-rules.mjs';
test('wrap and retrograde signed values',()=>{assert.equal(mod(-1),359);assert.equal(signed(359),-1);assert.equal(angularDistance(359,1),2);});
test('timezone summer vs winter',()=>{assert.equal(localToUtc('2026-07-01','12:00','Europe/Paris').toISOString(),'2026-07-01T10:00:00.000Z');assert.equal(localToUtc('2026-01-01','12:00','Europe/Paris').toISOString(),'2026-01-01T11:00:00.000Z');});
test('DST gap throws, fold requires selection',()=>{assert.throws(()=>localToUtc('2026-03-29','02:30','Europe/Paris'),/inexistante/);assert.throws(()=>localToUtc('2026-10-25','02:30','Europe/Paris'),/ambiguë/);assert.equal(localToUtc('2026-10-25','02:30','Europe/Paris',0).toISOString(),'2026-10-25T00:30:00.000Z');assert.equal(localToUtc('2026-10-25','02:30','Europe/Paris',1).toISOString(),'2026-10-25T01:30:00.000Z');});
test('Lahiri interpolation near Swiss Ephemeris benchmarks',()=>{const known=[['1900-01-01T12:00:00Z',22.460549706],['2000-01-01T12:00:00Z',23.857092354],['2050-01-01T12:00:00Z',24.555632229]];for(const [date,value] of known)for(const ayanamsa of [activeProvider().ayanamsa,lahiriApprox])assert.ok(Math.abs(ayanamsa(new Date(date))-value)<0.0005);});
test('tropical and sidereal differ',()=>{const d=new Date('2026-01-01T12:00:00Z');assert.ok(angularDistance(longitude('Sun',d,'sidereal'),longitude('Sun',d))>24);});
test('profile validation rejects incomplete birth, no hardcoded profile',()=>{assert.throws(()=>validateProfile({}),/Date/);});

test('a time zone keeps one formatter, and zones are never mixed', () => {
  const Original = Intl.DateTimeFormat;
  let created = 0;
  Intl.DateTimeFormat = new Proxy(Original, { construct(target, args) { created++; return new target(...args); } });
  try {
    const at = new Date('2026-07-01T12:00:00Z');
    for (let i = 0; i < 20; i++) {
      assert.deepEqual(wallFields(at, 'Pacific/Auckland'), [2026, 7, 2, 0, 0]);
      assert.deepEqual(wallFields(at, 'America/Caracas'), [2026, 7, 1, 8, 0]);
    }
    assert.equal(created, 2);
    assert.throws(() => wallFields(at, 'Invalid/Zone'), RangeError);
    assert.throws(() => wallFields(at, 'Invalid/Zone'), RangeError);
  } finally { Intl.DateTimeFormat = Original; }
});
