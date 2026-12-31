/**
 * The single boundary between the application and its numerical engine.
 * The interface selects Rust at startup; JavaScript is active until then, and
 * whenever Rust was not selected. An unsupported Rust value throws and never
 * falls back to the other engine for one calculation.
 */
import * as Astronomy from 'astronomy-engine';
import {BODY_IDS, angularDistance} from './core.mjs';
import {tropicalHouses} from './natal.mjs';

// Each engine's code for the same horizon event.
const CROSSINGS=Object.freeze({rise:{sign:1,code:0},set:{sign:-1,code:1}});
const observer=({latitude,longitude,height})=>new Astronomy.Observer(latitude,longitude,height);
const javascript=Object.freeze({
  id:'astronomy-engine@2.1.19',
  tropicalLongitude(body,date) {
    if(body==='Moon') return Astronomy.EclipticGeoMoon(date).lon;
    // IMPORTANT: EclipticLongitude() is heliocentric! We need GeoVector -> Ecliptic().
    return Astronomy.Ecliptic(Astronomy.GeoVector(body,date,true)).elon;
  },
  moonPhase:date=>Astronomy.MoonPhase(date),
  moonIlluminatedFraction:date=>Astronomy.Illumination('Moon',date).phase_fraction,
  nextMoonQuarter(date) {
    const {quarter,time}=Astronomy.SearchMoonQuarter(date);
    return {quarter,at:time.date};
  },
  nextCrossing:(body,place,event,date,limitDays)=>
    Astronomy.SearchRiseSet(body,observer(place),CROSSINGS[event].sign,date,limitDays)?.date??null,
  nextCulmination:(body,place,date)=>Astronomy.SearchHourAngle(body,observer(place),0,date).time.date,
  houses:(date,latitude,longitude)=>tropicalHouses(date,latitude,longitude,Astronomy.SiderealTime(date))
});

const RUST_ABI=1,RUST_EPHEMERIS=1;
let active=javascript,rust=null;

/** Wrap the experimental scalar WASM exports of rust/astra-core. */
export function createRustProvider(exports) {
  const finite=value=>{
    if(!Number.isFinite(value))throw Error('Calcul Rust indisponible pour ces données');
    return value;
  };
  const call=(name,...args)=>finite(exports[name](...args));
  for(const name of ['astra_abi_version','astra_ephemeris_version','astra_body_longitude',
    'astra_moon_phase','astra_sidereal_time','astra_tropical_house_value','astra_next_moon_quarter',
    'astra_moon_illuminated_fraction','astra_next_crossing','astra_next_culmination'])
    if(typeof exports[name]!=='function')throw Error('Moteur Rust incomplet : '+name);
  if(exports.astra_abi_version()!==RUST_ABI||exports.astra_ephemeris_version()!==RUST_EPHEMERIS)
    throw Error('Version du moteur Rust non prise en charge');
  const bodyIndex=body=>{
    const index=BODY_IDS.indexOf(body);
    if(index<0)throw Error('Astre inconnu');
    return index;
  };
  const site=({latitude,longitude,height})=>[latitude,longitude,height];
  return Object.freeze({
    id:'astra-core@ephemeris-'+RUST_EPHEMERIS,
    tropicalLongitude:(body,date)=>call('astra_body_longitude',bodyIndex(body),date.getTime(),0),
    moonPhase:date=>call('astra_moon_phase',date.getTime()),
    moonIlluminatedFraction:date=>call('astra_moon_illuminated_fraction',date.getTime()),
    nextMoonQuarter:date=>({quarter:call('astra_next_moon_quarter',date.getTime(),0),
      at:new Date(call('astra_next_moon_quarter',date.getTime(),1))}),
    nextCrossing(body,place,event,date,limitDays) {
      const at=exports.astra_next_crossing(bodyIndex(body),...site(place),CROSSINGS[event].code,date.getTime(),limitDays);
      // Positive infinity is a valid answer: no such event in the window.
      return at===Infinity?null:new Date(finite(at));
    },
    nextCulmination:(body,place,date)=>new Date(call('astra_next_culmination',bodyIndex(body),...site(place),date.getTime())),
    houses(date,latitude,longitude) {
      const at=date.getTime(),gast=call('astra_sidereal_time',at);
      const field=index=>call('astra_tropical_house_value',at,Number(latitude),Number(longitude),gast,index);
      const polarFallback=field(14)===1;
      return {ascendant:field(0),midheaven:field(1),system:polarFallback?'Maisons égales':'Placidus',
        cusps:Array.from({length:12},(_,index)=>field(index+2)),polarFallback};
    }
  });
}

/** Compile and check the Rust engine without selecting it. */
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
