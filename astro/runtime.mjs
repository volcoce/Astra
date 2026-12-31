import {describeEvent, DISCLAIMER} from './interpretations.mjs';
import {describeAspectPair,PLANET_ROLES} from './aspect-readings.mjs';
import {searchCities, normalizePlace} from './places.mjs';
import {activeProvider,engineId,loadEngine} from './ephemeris-provider.mjs';
import {selectHouseSystem,HOUSE_SYSTEMS,houseOf,natalAspects} from './natal.mjs';
import {layoutPlanetLabels,MIN_LABEL_SPACING_DEGREES,groupWheelPlanets} from './chart-layout.mjs';
import {formatSignExact,formatOrbExact,filterNatalAspects,natalDistribution,natalDignities,describeNatalPillar,describeNatalPlanet,describeNatalHouse,describeNatalAspect,NATAL_ASPECT_FILTERS} from './natal-learning.mjs';
import {ASPECTS,BODY_IDS,mod,angularDistance,formatSign,signNames,localToUtc,isoDay,validateProfile} from './core.mjs';
export {ASPECTS,formatSign,localToUtc,validateProfile,describeEvent,describeAspectPair,PLANET_ROLES,DISCLAIMER,searchCities,normalizePlace,houseOf,layoutPlanetLabels,MIN_LABEL_SPACING_DEGREES,groupWheelPlanets,formatSignExact,formatOrbExact,filterNatalAspects,natalDistribution,natalDignities,describeNatalPillar,describeNatalPlanet,describeNatalHouse,describeNatalAspect,NATAL_ASPECT_FILTERS,selectHouseSystem,HOUSE_SYSTEMS};
// Keep the mutable browser export independent of the shared body order.
export const BODIES = [...BODY_IDS];
export const BODY_FR={Sun:'Soleil',Moon:'Lune',Mercury:'Mercure',Venus:'Vénus',Mars:'Mars',Jupiter:'Jupiter',Saturn:'Saturne',Uranus:'Uranus',Neptune:'Neptune',Pluto:'Pluton'};
const DAY=86400000;
export function longitude(body,date,mode='tropical') {return activeProvider().longitude(body,date,mode);}
export function tropicalLongitude(body,date) {return longitude(body,date);}
/** Sign of a longitude, from 0 Aries to 11 Pisces. */
export function signIndex(value) {return activeProvider().signIndex(value);}
/** First instant in another sign, up to and including until, or null. */
export function nextSignChange(body,from,until,mode='tropical') {return activeProvider().nextSignChange(body,from,until,mode);}
/** Aspects that become exact between two bodies, in order. angle is directed, 0 to 300. */
export function exactAspects(from,until) {return activeProvider().exactAspects(from,until);}
/** Aspect nearest to the angle between two longitudes: index in ASPECTS, orb, ahead. */
export function closestAspect(first,second) {return activeProvider().closestAspect(first,second);}
/** Exact instant nearest to a date, or null. other is a body or a fixed longitude. */
export function nearestExactAspect(body,other,aspect,date) {return activeProvider().nearestExactAspect(body,other,aspect,date);}
export function natalChart(profile,mode='tropical',houseSystem='placidus') {
  if(!['tropical','sidereal'].includes(mode))throw Error('Zodiaque inconnu');
  if(!Object.hasOwn(HOUSE_SYSTEMS,houseSystem))throw Error('Système de maisons inconnu');
  const birth=validateProfile(profile);
  const positions=Object.fromEntries(BODIES.map(body=>[body,longitude(body,birth,mode)]));
  // The noon estimate is indicative when the birth time is unknown.
  const retrogrades=Object.fromEntries(BODIES.map(body=>[body,activeProvider().isRetrograde(body,birth)]));
  const timeKnown=profile.timeKnown!==false;
  const tropical=timeKnown?activeProvider().houses(birth,profile.latitude,profile.longitude):null;
  // Sidereal cusps use the same local horizon and Placidus geometry, with longitudes
  // shifted by the approximate Lahiri ayanamsa. No saved profile or lookup tables.
  const shift=mode==='sidereal'?activeProvider().ayanamsa(birth):0;
  const zodiacBase=!timeKnown?null:shift===0?tropical:{
    ...tropical,ascendant:mod(tropical.ascendant-shift),
    midheaven:mod(tropical.midheaven-shift),
    cusps:tropical.cusps.map(value=>mod(value-shift)),
    approximateSidereal:true
  };
  // For whole-sign houses, partition at a zodiac sign boundary AFTER the
  // sidereal conversion. Shifting tropical whole-sign cusps would be wrong.
  const houses=zodiacBase?selectHouseSystem(zodiacBase,houseSystem):null;
  const preciseBodies=timeKnown?positions:Object.fromEntries(Object.entries(positions).filter(([body])=>body!=='Moon'));
  return {birth:birth.toISOString(),positions,retrogrades,houses,aspects:natalAspects(preciseBodies),
    timeKnown,approximateNoon:!timeKnown,uncertainBodies:timeKnown?[]:['Moon'],
    zodiac:mode,houseSystem,engine:engineId()};
}

export function moonPhase(date) {return activeProvider().moonPhase(date);}
/** Lit part of the lunar disc, from 0 to 1. */
export function moonIlluminatedFraction(date) {return activeProvider().moonIlluminatedFraction(date);}
/** Next quarter: 0 new, 1 first quarter, 2 full, 3 last quarter. */
export function nextMoonQuarter(date) {return activeProvider().nextMoonQuarter(date);}
/** Quarters from a date, in order. Six days are always less than the gap between two of them. */
export function moonQuarters(date,count) {
  const quarters=[];
  for(let from=date;quarters.length<count;from=new Date(quarters.at(-1).at.getTime()+6*DAY))quarters.push(nextMoonQuarter(from));
  return quarters;
}
/** First 'rise' or 'set' of the upper edge at a place, or null within limitDays. */
export function nextCrossing(body,place,event,date,limitDays) {return activeProvider().nextCrossing(body,place,event,date,limitDays);}
/** Next passage at the highest point for a place (latitude, longitude, height in metres). */
export function nextCulmination(body,place,date) {return activeProvider().nextCulmination(body,place,date);}

/** Daily, glanceable sky at noon in the device's selected civil timezone.
 * Natal location and hour do not change today's physical sky.
 * Noon is labelled so sign changes occurring later that day are not hidden.
 */
export function dailySky(day,zone='UTC',mode='tropical'){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day))throw new Error('Date du jour invalide');
  if(!['tropical','sidereal'].includes(mode))throw new Error('Zodiaque invalide');
  const instant=localToUtc(day,'12:00',zone);
  if(isoDay(instant,zone)!==day)throw new Error('Date du jour invalide');
  return {day,timezone:zone,mode,at:instant.toISOString(),
    sunLongitude:longitude('Sun',instant,mode),
    moonLongitude:longitude('Moon',instant,mode),
    moonPhase:moonPhase(instant)};
}

/** Exact solar sign boundary within a local civil day, if any.
 * The calendar may DRAW this day half-and-half, but this instant gives the
 * astronomical changeover (not necessarily local noon).
 */
export function sunSignIngress(day,zone='UTC',mode='tropical'){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day))throw new Error('Date solaire invalide');
  if(!['tropical','sidereal'].includes(mode))throw new Error('Zodiaque invalide');
  const next=new Date(day+'T12:00:00Z');
  if(!Number.isFinite(next.getTime())||next.toISOString().slice(0,10)!==day)
    throw new Error('Date solaire invalide');
  next.setUTCDate(next.getUTCDate()+1);
  const start=localToUtc(day,'00:00',zone).getTime();
  const end=localToUtc(next.toISOString().slice(0,10),'00:00',zone).getTime();
  const change=nextSignChange('Sun',new Date(start),new Date(end-1),mode);
  if(!change)return null;
  const at=change.toISOString(),toIndex=signIndex(longitude('Sun',change,mode)),fromIndex=(toIndex+11)%12;
  return {at,fromIndex,toIndex,
    fromSign:signNames[fromIndex],toSign:signNames[toIndex],mode};
}

/** Determine each lunar zodiac-sign ingress within one civil day.
 * The engine finds each boundary; the result is rounded to the minute.
 * Day bounds use midnight in the supplied IANA timezone, including DST.
 * A daily noon snapshot may therefore have another sign than the Full Moon
 * occurring later the same day.
 */
export function moonSignChanges(day,zone='UTC',mode='tropical'){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day))throw new Error('Date du jour invalide');
  if(!['tropical','sidereal'].includes(mode))throw new Error('Zodiaque invalide');
  const next=new Date(day+'T12:00:00Z');
  if(!Number.isFinite(next.getTime())||next.toISOString().slice(0,10)!==day)
    throw new Error('Date du jour invalide');
  next.setUTCDate(next.getUTCDate()+1);
  const start=localToUtc(day,'00:00',zone).getTime();
  const end=localToUtc(next.toISOString().slice(0,10),'00:00',zone).getTime();
  const result=[];
  for(let from=new Date(start),change;(change=nextSignChange('Moon',from,new Date(end),mode));from=change){
    const toIndex=signIndex(longitude('Moon',change,mode)),fromIndex=(toIndex+11)%12;
    result.push({at:new Date(Math.round(change.getTime()/60000)*60000).toISOString(),
      fromSign:signNames[fromIndex],toSign:signNames[toIndex],fromIndex,toIndex,mode});
  }
  return result;
}

/** Four actual lunar-quarter instants following the chosen day.
 * Events are local-calendar labelled, not inferred from the phase at noon.
 */
export function upcomingMoonPhases(start,zone='UTC',mode='tropical'){
  const date=start instanceof Date?start:new Date(String(start));
  if(!Number.isFinite(date.getTime()))throw new Error('Date lunaire invalide');
  if(!['tropical','sidereal'].includes(mode))throw new Error('Zodiaque invalide');
  const names=['Nouvelle Lune','Premier quartier','Pleine Lune','Dernier quartier'];
  return moonQuarters(date,4).map(({quarter,at})=>({name:names[quarter],quarter,
    at:at.toISOString(),day:isoDay(at,zone),moonLongitude:longitude('Moon',at,mode)}));
}

if(typeof window!=='undefined')window.ASTRA_ENGINE={moonIlluminatedFraction,moonQuarters,nextCrossing,nextCulmination,engineId,loadEngine,signIndex,nextSignChange,exactAspects,closestAspect,nearestExactAspect,angularDistance,mod,longitude,signNames,isoDay,BODIES,BODY_FR,describeAspectPair,PLANET_ROLES,natalChart,moonPhase,dailySky,sunSignIngress,moonSignChanges,upcomingMoonPhases,formatSign,validateProfile,localToUtc,describeEvent,DISCLAIMER,searchCities,normalizePlace,houseOf,layoutPlanetLabels,MIN_LABEL_SPACING_DEGREES,groupWheelPlanets,formatSignExact,formatOrbExact,filterNatalAspects,natalDistribution,natalDignities,describeNatalPillar,describeNatalPlanet,describeNatalHouse,describeNatalAspect,NATAL_ASPECT_FILTERS,HOUSE_SYSTEMS};
