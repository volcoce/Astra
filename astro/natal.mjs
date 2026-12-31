/**
 * House membership, equal and whole-sign divisions and natal aspects. Angles
 * and Placidus cusps come from the Rust engine; see ephemeris-provider.mjs.
 */
import {ASPECTS, angularDistance, mod} from './core.mjs';
export function houseOf(longitude,cusps) {
  if(!Array.isArray(cusps)||cusps.length!==12||!Number.isFinite(longitude))return null;
  for(let i=0;i<12;i++){
    const start=mod(cusps[i]),end=mod(cusps[(i+1)%12]);
    const distance=mod(longitude-start),width=mod(end-start);
    if(distance<width || (width===0 && distance===0))return i+1;
  }
  return null;
}
export function natalAspects(positions,maxOrb=5) {
  const entries=Object.entries(positions).filter(([,v])=>Number.isFinite(v));
  const result=[];
  for(let i=0;i<entries.length;i++)for(let j=i+1;j<entries.length;j++){
    const [a,x]=entries[i],[b,y]=entries[j],sep=angularDistance(x,y);
    const closest=ASPECTS.map(v=>({...v,delta:Math.abs(sep-v.angle)})).sort((u,v)=>u.delta-v.delta)[0];
    if(closest.delta<=maxOrb)result.push({a,b,aspect:closest.name,glyph:closest.glyph,orb:Math.round(100*closest.delta)/100});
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
  const start=system==='whole'?Math.floor(mod(asc)/30)*30:asc;
  return {ascendant:asc,midheaven:tropical.midheaven,system:HOUSE_SYSTEMS[system],
    requestedSystem:system,polarFallback:false,approximateSidereal:!!tropical.approximateSidereal,
    cusps:Array.from({length:12},(_,i)=>mod(start+i*30))};
}
