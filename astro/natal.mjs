/**
 * Natal houses and aspects in the shape the application uses. The rules and
 * the numbers come from the Rust engine; see ephemeris-provider.mjs.
 */
import {ASPECTS} from './core.mjs';
import {activeProvider} from './ephemeris-provider.mjs';
/** House from 1 to 12, or null. Cusps are twelve longitudes, house 1 first. */
export function houseOf(longitude,cusps) {
  if(!Array.isArray(cusps)||cusps.length!==12||!Number.isFinite(longitude))return null;
  const index=cusps.findIndex((cusp,i)=>activeProvider().inHouse(longitude,cusp,cusps[(i+1)%12]));
  return index<0?null:index+1;
}
export function natalAspects(positions,maxOrb=5) {
  const entries=Object.entries(positions).filter(([,v])=>Number.isFinite(v));
  const result=[];
  for(let i=0;i<entries.length;i++)for(let j=i+1;j<entries.length;j++){
    const [a,x]=entries[i],[b,y]=entries[j],match=activeProvider().natalAspect(x,y,maxOrb);
    if(match)result.push({a,b,aspect:ASPECTS[match.index].name,glyph:ASPECTS[match.index].glyph,orb:match.orb});
  }
  return result.sort((a,b)=>a.orb-b.orb);
}

/** Alternative house divisions reuse the astronomically determined horizon and meridian.
 * The ecliptic is divided into 12 equal sections for Equal, and complete
 * 30-degree zodiac signs for Whole Sign. Angles remain geometrically real.
 */
export const HOUSE_SYSTEMS=Object.freeze({
  placidus:'Placidus',
  equal:'Maisons égales',
  whole:'Signes entiers'
});
export function selectHouseSystem(tropical,system='placidus'){
  if(!Object.hasOwn(HOUSE_SYSTEMS,system))throw Error('Système de maisons inconnu');
  if(!tropical || !Number.isFinite(tropical.ascendant) || !Number.isFinite(tropical.midheaven))
    throw Error('Angles de naissance invalides');
  if(system==='placidus')return {...tropical,requestedSystem:system};
  const asc=tropical.ascendant;
  return {ascendant:asc,midheaven:tropical.midheaven,system:HOUSE_SYSTEMS[system],
    requestedSystem:system,polarFallback:false,approximateSidereal:!!tropical.approximateSidereal,
    cusps:activeProvider().houseCusps(asc,system)};
}
