import assert from 'node:assert/strict';
import test from 'node:test';
import {BODY_IDS, validateProfile} from '../astro/core.mjs';

// Test-only acceptance oracle for the draft in docs/rust-core-contract.md.
// No calculation provider, runtime dispatch or new WASM exports.
const version = 'astra.natal.request/1';
const host = {versions:[version], capabilities:['positions','houses','natalContacts']};
const example = {
  schema:version, utcMs:0, timeQuality:'exactUtc', latitudeDeg:0, longitudeDeg:0,
  zodiac:'tropical', bodies:['Moon','Sun'], houseSystem:null, natalContacts:false
};

function assess(request, provider) {
  if (!request || typeof request !== 'object' || Array.isArray(request)) return 'INVALID_REQUEST';
  if (request.schema !== version || !provider.versions.includes(version)) return 'UNSUPPORTED_SCHEMA';
  if (Object.keys(request).length !== Object.keys(example).length ||
      !Object.keys(example).every(key => Object.hasOwn(request,key))) return 'INVALID_REQUEST';
  const {utcMs,timeQuality,latitudeDeg,longitudeDeg,zodiac,bodies,houseSystem,natalContacts} = request;
  if (!Number.isSafeInteger(utcMs)) return 'INVALID_INSTANT';
  if (utcMs < -2208988800000 || utcMs > 4133980799999) return 'OUTSIDE_UTC_DOMAIN';
  if (!['exactUtc','estimatedLocalNoon'].includes(timeQuality)) return 'INVALID_TIME_QUALITY';
  if (!Number.isFinite(latitudeDeg) || Math.abs(latitudeDeg)>90 ||
      !Number.isFinite(longitudeDeg) || Math.abs(longitudeDeg)>180) return 'INVALID_LOCATION';
  if (!['tropical','sidereal'].includes(zodiac) ||
      ![null,'placidus','whole','equal'].includes(houseSystem) ||
      typeof natalContacts !== 'boolean') return 'INVALID_OPTIONS';
  if (!Array.isArray(bodies) || !bodies.length || bodies.length>BODY_IDS.length ||
      new Set(bodies).size!==bodies.length || !Array.from(bodies).every(b=>BODY_IDS.includes(b))) {
    return 'INVALID_BODIES';
  }
  if (timeQuality==='estimatedLocalNoon' && (houseSystem || (natalContacts && bodies.includes('Moon')))) {
    return 'BIRTH_TIME_REQUIRED';
  }
  const needs=['positions'];
  if (houseSystem) needs.push('houses');
  if (natalContacts) needs.push('natalContacts');
  if (needs.some(capability=>!provider.capabilities.includes(capability))) return 'UNSUPPORTED_CAPABILITY';
  return {orderedBodies:BODY_IDS.filter(b=>bodies.includes(b)),timeQuality};
}

const check=(changes={},provider=host)=>assess({...example,...changes},provider);

test('reject incompatible schema, malformed records and unavailable operations without fallback',()=>{
  assert.equal(assess(null,host),'INVALID_REQUEST');
  assert.equal(check({schema:'astra.natal.request/2'}),'UNSUPPORTED_SCHEMA');
  assert.equal(check({}, {...host,versions:[]}),'UNSUPPORTED_SCHEMA');
  assert.equal(check({ascendant:true}),'INVALID_REQUEST');
  const {utcMs,...incomplete}=example;
  assert.equal(assess(incomplete,host),'INVALID_REQUEST');
  for (const [changes,missing] of [[{},'positions'],[{houseSystem:'whole'},'houses'],[{natalContacts:true},'natalContacts']]) {
    assert.equal(check(changes,{...host,capabilities:host.capabilities.filter(c=>c!==missing)}),'UNSUPPORTED_CAPABILITY');
  }
});

test('accept UTC endpoints only at integer milliseconds and reject margin overflow',()=>{
  for (const utcMs of [Date.UTC(1900,0,1),Date.UTC(2101,0,1)-1]) {
    assert.equal(check({utcMs}).timeQuality,'exactUtc');
  }
  for (const utcMs of [Date.UTC(1900,0,1)-1,Date.UTC(2101,0,1)]) {
    assert.equal(check({utcMs}),'OUTSIDE_UTC_DOMAIN');
  }
  for (const utcMs of [NaN,Infinity,-Infinity,0.5,null,'0']) assert.equal(check({utcMs}),'INVALID_INSTANT');
});

test('validate location, options and time quality without coercion',()=>{
  for (const latitudeDeg of [-90,90]) for (const longitudeDeg of [-180,180]) {
    assert.equal(check({latitudeDeg,longitudeDeg}).timeQuality,'exactUtc');
  }
  for (const changes of [{latitudeDeg:90.01},{longitudeDeg:-180.01},{longitudeDeg:Infinity},{latitudeDeg:NaN},{longitudeDeg:'0'}]) {
    assert.equal(check(changes),'INVALID_LOCATION');
  }
  assert.equal(check({timeQuality:'unknown'}),'INVALID_TIME_QUALITY');
  for (const changes of [{zodiac:'unlisted'},{houseSystem:'unknown'},{natalContacts:1}]) {
    assert.equal(check(changes),'INVALID_OPTIONS');
  }
});

test('keep a canonical body order and reject duplicates, angles and unknown targets',()=>{
  const bodies=['Pluto','Moon','Jupiter','Sun'];
  assert.deepEqual(check({bodies}).orderedBodies,['Sun','Moon','Jupiter','Pluto']);
  assert.equal(bodies[0],'Pluto');
  for (const invalid of [[],['Sun','Sun'],['Ascendant'],['Midheaven'],['unknown'],null,'Sun']) {
    assert.equal(check({bodies:invalid}),'INVALID_BODIES');
  }
});

const profile={date:'2024-07-01',timezone:'Europe/Paris',latitude:48,longitude:2,timeKnown:false};
test('host resolves local noon, preserving uncertainty and preventing false natal geometry',()=>{
  const utcMs=validateProfile(profile).getTime();
  assert.equal(utcMs,Date.UTC(2024,6,1,10));
  const unknown={utcMs,timeQuality:'estimatedLocalNoon'};
  assert.deepEqual(check(unknown),{orderedBodies:['Sun','Moon'],timeQuality:'estimatedLocalNoon'});
  for (const houseSystem of ['whole','equal','placidus']) {
    assert.equal(check({...unknown,houseSystem}),'BIRTH_TIME_REQUIRED');
  }
  assert.equal(check({...unknown,natalContacts:true}),'BIRTH_TIME_REQUIRED');
  assert.deepEqual(check({...unknown,bodies:['Mars','Sun'],natalContacts:true}).orderedBodies,['Sun','Mars']);
  assert.equal(check({utcMs,houseSystem:'whole',natalContacts:true}).timeQuality,'exactUtc');
});

test('civil-time gaps and folds stay on the host side of the interface',()=>{
  const fold={...profile,timeKnown:true,date:'2024-10-27',time:'02:30'};
  assert.throws(()=>validateProfile({...fold,date:'2024-03-31'}),/inexistante/);
  assert.throws(()=>validateProfile(fold),/ambiguë/);
  for (const occurrence of [0,1]) {
    const utcMs=validateProfile({...fold,fold:occurrence}).getTime();
    assert.equal(utcMs,Date.UTC(2024,9,27,occurrence,30));
    assert.equal(check({utcMs}).timeQuality,'exactUtc');
  }
});
