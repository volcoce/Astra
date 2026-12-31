/**
 * The single boundary between the application and its numerical engine, the
 * Rust module. Nothing can be calculated before it is loaded, and an
 * unsupported value throws.
 */
import {BODY_IDS} from './core.mjs';

const CROSSINGS=Object.freeze({rise:0,set:1});
const RUST_ABI=1,RUST_EPHEMERIS=1;
let active=null;

/** Wrap the scalar WASM exports of rust/astra-core. */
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
      const at=exports.astra_next_crossing(bodyIndex(body),...site(place),CROSSINGS[event],date.getTime(),limitDays);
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

/** Compile, check and use the Rust module. A rejected module changes nothing. */
export async function loadEngine(bytes) {
  const {instance}=await WebAssembly.instantiate(bytes,{});
  useEngine(createRustProvider(instance.exports));
}
/** Parity tests also pass their reference engine here. */
export function useEngine(provider) {active=provider;}
export function activeProvider() {
  if(!active)throw Error('Moteur de calcul non chargé');
  return active;
}
export const engineId=()=>activeProvider().id;
