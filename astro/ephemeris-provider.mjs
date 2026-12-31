/**
 * The single boundary between the application and its numerical engine, the
 * Rust module. Nothing can be calculated before it is loaded, and an
 * unsupported value throws.
 */
import {BODY_IDS} from './core.mjs';

const CROSSINGS=Object.freeze({rise:0,set:1}),ZODIACS=Object.freeze({tropical:0,sidereal:1});
const HOUSE_DIVISIONS=Object.freeze({equal:0,whole:1}),FIXED_POINT=10;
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
    'astra_moon_illuminated_fraction','astra_next_crossing','astra_next_culmination','astra_lahiri_approx',
    'astra_is_retrograde','astra_sign_of','astra_next_sign_change','astra_find_exact_aspects',
    'astra_exact_aspect_value','astra_closest_aspect','astra_nearest_exact_aspect','astra_natal_aspect',
    'astra_house_cusp','astra_in_house'])
    if(typeof exports[name]!=='function')throw Error('Moteur Rust incomplet : '+name);
  if(exports.astra_abi_version()!==RUST_ABI||exports.astra_ephemeris_version()!==RUST_EPHEMERIS)
    throw Error('Version du moteur Rust non prise en charge');
  const bodyIndex=body=>{
    const index=BODY_IDS.indexOf(body);
    if(index<0)throw Error('Astre inconnu');
    return index;
  };
  // Positive infinity is a valid answer: no such event in the window.
  const instantOrNone=at=>at===Infinity?null:new Date(finite(at));
  const site=({latitude,longitude,height})=>[latitude,longitude,height];
  return Object.freeze({
    id:'astra-core@ephemeris-'+RUST_EPHEMERIS,
    longitude:(body,date,mode)=>call('astra_body_longitude',bodyIndex(body),date.getTime(),ZODIACS[mode]),
    ayanamsa:date=>call('astra_lahiri_approx',date.getTime()),
    isRetrograde:(body,date)=>call('astra_is_retrograde',bodyIndex(body),date.getTime())===1,
    signIndex:longitude=>call('astra_sign_of',longitude),
    nextSignChange:(body,from,until,mode='tropical')=>
      instantOrNone(exports.astra_next_sign_change(bodyIndex(body),ZODIACS[mode],from.getTime(),until.getTime())),
    exactAspects:(from,until)=>Array.from({length:call('astra_find_exact_aspects',from.getTime(),until.getTime())},(_,i)=>{
      const [a,b,angle,at]=[0,1,2,3].map(field=>call('astra_exact_aspect_value',i,field));
      return {a:BODY_IDS[a],b:BODY_IDS[b],angle,at:new Date(at)};
    }),
    closestAspect(first,second) {
      const [index,orb,ahead]=[0,1,2].map(field=>call('astra_closest_aspect',first,second,field));
      return {index,orb,ahead:ahead===1};
    },
    nearestExactAspect(body,other,{index,ahead},date) {
      const fixed=typeof other==='number';
      return instantOrNone(exports.astra_nearest_exact_aspect(bodyIndex(body),fixed?FIXED_POINT:bodyIndex(other),
        fixed?other:0,index,+ahead,date.getTime()));
    },
    natalAspect(first,second,maxOrb) {
      const match=call('astra_natal_aspect',first,second,maxOrb);
      if(match<-1)throw Error('Aspect impossible à calculer');
      return match<0?null:{index:Math.floor(match/10000),orb:match%10000/100};
    },
    houseCusps:(ascendant,system)=>
      Array.from({length:12},(_,i)=>call('astra_house_cusp',ascendant,HOUSE_DIVISIONS[system],i+1)),
    inHouse:(longitude,cusp,next)=>call('astra_in_house',longitude,cusp,next)===1,
    moonPhase:date=>call('astra_moon_phase',date.getTime()),
    moonIlluminatedFraction:date=>call('astra_moon_illuminated_fraction',date.getTime()),
    nextMoonQuarter:date=>({quarter:call('astra_next_moon_quarter',date.getTime(),0),
      at:new Date(call('astra_next_moon_quarter',date.getTime(),1))}),
    nextCrossing(body,place,event,date,limitDays) {
      return instantOrNone(exports.astra_next_crossing(bodyIndex(body),...site(place),CROSSINGS[event],date.getTime(),limitDays));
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
