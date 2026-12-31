/**
 * The single boundary between the application and its numerical engine.
 * JavaScript is the default. Rust is an explicit test choice: an unsupported
 * value throws and never falls back to the other engine for one calculation.
 */
import * as Astronomy from 'astronomy-engine';
import {BODY_IDS, angularDistance} from './core.mjs';
import {tropicalHouses} from './natal.mjs';

const javascript=Object.freeze({
  id:'astronomy-engine@2.1.19',
  tropicalLongitude(body,date) {
    if(body==='Moon') return Astronomy.EclipticGeoMoon(date).lon;
    // IMPORTANT: EclipticLongitude() is heliocentric! We need GeoVector -> Ecliptic().
    return Astronomy.Ecliptic(Astronomy.GeoVector(body,date,true)).elon;
  },
  moonPhase:date=>Astronomy.MoonPhase(date),
  houses:(date,latitude,longitude)=>tropicalHouses(date,latitude,longitude,Astronomy.SiderealTime(date))
});

const RUST_ABI=1,RUST_EPHEMERIS=1;
let active=javascript,rust=null;

/** Wrap the experimental scalar WASM exports of rust/astra-core. */
export function createRustProvider(exports) {
  const call=(name,...args)=>{
    const value=exports[name](...args);
    if(!Number.isFinite(value))throw Error('Calcul Rust indisponible pour ces données');
    return value;
  };
  for(const name of ['astra_abi_version','astra_ephemeris_version','astra_body_longitude',
    'astra_moon_phase','astra_sidereal_time','astra_tropical_house_value'])
    if(typeof exports[name]!=='function')throw Error('Moteur Rust incomplet : '+name);
  if(exports.astra_abi_version()!==RUST_ABI||exports.astra_ephemeris_version()!==RUST_EPHEMERIS)
    throw Error('Version du moteur Rust non prise en charge');
  return Object.freeze({
    id:'astra-core@ephemeris-'+RUST_EPHEMERIS,
    tropicalLongitude(body,date) {
      const index=BODY_IDS.indexOf(body);
      if(index<0)throw Error('Astre inconnu');
      return call('astra_body_longitude',index,date.getTime(),0);
    },
    moonPhase:date=>call('astra_moon_phase',date.getTime()),
    houses(date,latitude,longitude) {
      const at=date.getTime(),gast=call('astra_sidereal_time',at);
      const field=index=>call('astra_tropical_house_value',at,Number(latitude),Number(longitude),gast,index);
      const polarFallback=field(14)===1;
      return {ascendant:field(0),midheaven:field(1),system:polarFallback?'Maisons égales':'Placidus',
        cusps:Array.from({length:12},(_,index)=>field(index+2)),polarFallback};
    }
  });
}

/** Compile and check the test engine without selecting it. */
export async function loadRustEngine(bytes) {
  const {instance}=await WebAssembly.instantiate(bytes,{});
  rust=createRustProvider(instance.exports);
}
export function selectEngine(name) {
  if(name==='rust') {
    if(!rust)throw Error('Moteur Rust non chargé');
    active=rust;
  } else if(name==='javascript')active=javascript;
  else throw Error('Moteur inconnu');
}
export const engineId=()=>active.id;
export const activeProvider=()=>active;

/** Largest angular gap, in degrees, between both engines at these instants. */
export function compareEngines(dates) {
  if(!rust)throw Error('Moteur Rust non chargé');
  return Math.max(...dates.flatMap(date=>[
    angularDistance(rust.moonPhase(date),javascript.moonPhase(date)),
    ...BODY_IDS.map(body=>angularDistance(rust.tropicalLongitude(body,date),javascript.tropicalLongitude(body,date)))
  ]));
}
