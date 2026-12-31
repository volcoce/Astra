/**
 * Independent JavaScript reference for the Rust engine, never shipped: the
 * astronomy-engine package and the former Placidus geometry. Same interface as
 * the provider in astro/ephemeris-provider.mjs.
 */
import * as Astronomy from 'astronomy-engine';
import {mod} from '../astro/core.mjs';
import {closestAspect,houseOf,lahiriApprox,natalAspects,referenceRules,signIndex,wholeOrEqualCusps,zodiacLongitude} from './reference-rules.mjs';
const RAD=Math.PI/180;
const DEG=180/Math.PI;

function epsilon(date) {
  const jd=date.getTime()/86400000+2440587.5;
  const t=(jd-2451545)/36525;
  return (84381.448-46.8150*t-0.00059*t*t+0.001813*t*t*t)/3600;
}
function equatorial(lon, eps) {
  const l=lon*RAD, e=eps*RAD;
  return {ra:mod(Math.atan2(Math.sin(l)*Math.cos(e),Math.cos(l))*DEG),dec:Math.asin(Math.sin(e)*Math.sin(l))*DEG};
}
function bisect(fn,first,last) {
  let a=first+0.000001,b=last-0.000001, fa=fn(a),fb=fn(b);
  if(!Number.isFinite(fa)||!Number.isFinite(fb)||fa*fb>0)throw Error('Cusp Placidus indéfinie');
  for(let i=0;i<55;i++){
    const m=(a+b)/2, fm=fn(m);
    if(!Number.isFinite(fm))throw Error('Cusp Placidus indéfinie');
    if(fm*fa<=0){b=m;fb=fm;}else{a=m;fa=fm;}
  }
  return mod((a+b)/2);
}
export function tropicalHouses(date,latitude,longitude,greenwichSiderealHours) {
  const lat=Number(latitude),lon=Number(longitude),gast=Number(greenwichSiderealHours);
  if(!(date instanceof Date)||!Number.isFinite(date.getTime())||!Number.isFinite(lat)||Math.abs(lat)>90||!Number.isFinite(lon)||Math.abs(lon)>180||!Number.isFinite(gast))throw Error('Paramètres des maisons invalides');
  const eps=epsilon(date), lst=mod(gast*15+lon), t=lst*RAD, phi=lat*RAD, e=eps*RAD;
  const mc=mod(Math.atan2(Math.sin(t),Math.cos(t)*Math.cos(e))*DEG);
  const a=Math.cos(phi)*Math.cos(t);
  const b=Math.cos(phi)*Math.sin(t)*Math.cos(e)+Math.sin(phi)*Math.sin(e);
  let asc=mod(Math.atan2(-a,b)*DEG);
  const east=-Math.sin(t)*Math.cos(asc*RAD)+Math.cos(t)*Math.cos(e)*Math.sin(asc*RAD);
  if(east<0)asc=mod(asc+180);
  if(Math.abs(lat)>89.999)throw Error('Ascendant indéfini aux pôles géographiques');
  let firstAsc=asc;if(firstAsc<mc)firstAsc+=360;
  const ic=mc+180,desc=firstAsc+180;
  const fallback=()=>({ascendant:asc,midheaven:mc,system:'Maisons égales',
    cusps:Array.from({length:12},(_,i)=>mod(asc+30*i)),polarFallback:true});
  if(Math.abs(lat)>=66.56 || !(mc<firstAsc&&firstAsc<ic&&ic<desc&&desc<mc+360))return fallback();
  const ra0=equatorial(mc,eps).ra;
  const equation=(l,house)=>{
    const {ra,dec}=equatorial(l,eps);
    const cosArc=-Math.tan(phi)*Math.tan(dec*RAD);
    if(Math.abs(cosArc)>1)throw Error('Circumpolaire');
    const semi=Math.acos(cosArc)*DEG;
    const ha=-mod(ra-ra0);
    const target={
      11:-semi/3, 12:-2*semi/3,
      2:-semi-(180-semi)/3, 3:-semi-2*(180-semi)/3,
      5:-180-(180-semi)/3, 6:-180-2*(180-semi)/3,
      8:-360+2*semi/3, 9:-360+semi/3
    }[house];
    return ha-target;
  };
  try {
    const result={1:asc,4:mod(mc+180),7:mod(asc+180),10:mc};
    for(const [house,start,finish] of [
      [11,mc,firstAsc],[12,mc,firstAsc],
      [2,firstAsc,ic],[3,firstAsc,ic],
      [5,ic,desc],[6,ic,desc],
      [8,desc,mc+360],[9,desc,mc+360]
    ])result[house]=bisect(l=>equation(l,house),start,finish);
    const cusps=Array.from({length:12},(_,i)=>result[i+1]);
    if(cusps.some(x=>!Number.isFinite(x)))return fallback();
    return {ascendant:asc,midheaven:mc,system:'Placidus',cusps,polarFallback:false};
  }catch{return fallback();}
}
const observer=({latitude,longitude,height})=>new Astronomy.Observer(latitude,longitude,height);
function tropicalLongitude(body,date) {
  if(body==='Moon') return Astronomy.EclipticGeoMoon(date).lon;
  // IMPORTANT: EclipticLongitude() is heliocentric! We need GeoVector -> Ecliptic().
  return Astronomy.Ecliptic(Astronomy.GeoVector(body,date,true)).elon;
}
export const referenceEngine=Object.freeze({
  id:'astronomy-engine@2.1.19',
  ...referenceRules(tropicalLongitude),
  longitude:(body,date,mode)=>zodiacLongitude(tropicalLongitude(body,date),date,mode),
  ayanamsa:lahiriApprox,
  signIndex,
  closestAspect,
  houseCusps:wholeOrEqualCusps,
  natalAspect(first,second,maxOrb) {
    const [match]=natalAspects({first,second},maxOrb);
    return match?{index:['Conjonction','Sextile','Carré','Trigone','Opposition'].indexOf(match.aspect),orb:match.orb}:null;
  },
  inHouse(longitude,cusp,next) {
    // The former rule reads twelve cusps; the others are empty houses elsewhere.
    return houseOf(longitude,[cusp,...Array(11).fill(next)])===1;
  },
  moonPhase:date=>Astronomy.MoonPhase(date),
  moonIlluminatedFraction:date=>Astronomy.Illumination('Moon',date).phase_fraction,
  nextMoonQuarter(date) {
    const {quarter,time}=Astronomy.SearchMoonQuarter(date);
    return {quarter,at:time.date};
  },
  nextCrossing:(body,place,event,date,limitDays)=>
    Astronomy.SearchRiseSet(body,observer(place),event==='rise'?1:-1,date,limitDays)?.date??null,
  nextCulmination:(body,place,date)=>Astronomy.SearchHourAngle(body,observer(place),0,date).time.date,
  houses:(date,latitude,longitude)=>tropicalHouses(date,latitude,longitude,Astronomy.SiderealTime(date))
});

