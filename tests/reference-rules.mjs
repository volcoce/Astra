/**
 * Former JavaScript rules, never shipped: the reference for the Rust rules in
 * rust/astra-core/src/sky_rules.rs. Every function takes the longitudes of the
 * reference engine, so a difference comes from the rule or from the position.
 */
import {ASPECTS, BODY_IDS, angularDistance, mod, signed} from '../astro/core.mjs';
const HOUR=3600000, DAY=24*HOUR;
export function lahiriApprox(date) {
  // Polynomial interpolated against Swiss Ephemeris Lahiri at 1900, J2000, 2050.
  // APPROXIMATE: not authoritative for a publishable sidereal ephemeris.
  const years=(date.getTime()-Date.UTC(2000,0,1,12))/(365.2425*86400000);
  return 23.857092353708822 + 0.0139690072*years + 3.58069391e-8*years*years;
}
export const zodiacLongitude=(tropical,date,mode)=>mod(tropical-(mode==='sidereal'?lahiriApprox(date):0));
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
export const signIndex=longitude=>Math.floor(mod(longitude)/30);
export function wholeOrEqualCusps(ascendant,system) {
  const start=system==='whole'?Math.floor(mod(ascendant)/30)*30:ascendant;
  return Array.from({length:12},(_,i)=>mod(start+i*30));
}
export function closestAspect(first,second) {
  const d=signed(first-second);
  const index=ASPECTS.reduce((m,{angle},i)=>Math.abs(Math.abs(d)-angle)<Math.abs(Math.abs(d)-ASPECTS[m].angle)?i:m,0);
  return {index,orb:Math.abs(Math.abs(d)-ASPECTS[index].angle),ahead:!(d<0)};
}
/** Rules that need positions. longitude(body,date) is tropical, in degrees. */
export function referenceRules(longitude) {
  const at=(body,t)=>longitude(body,new Date(t));
  return {
    isRetrograde:(body,date)=>signed(at(body,date.getTime()+HOUR)-at(body,date.getTime()-HOUR))<0,
    nextSignChange(body,from,until,mode='tropical') {
      const sign=t=>signIndex(zodiacLongitude(at(body,t),new Date(t),mode));
      const first=sign(from.getTime());
      for(let left=from.getTime();left<until.getTime();left+=6*HOUR) {
        let l=left,r=Math.min(left+6*HOUR,until.getTime());
        if(sign(r)===first)continue;
        while(r-l>1){const mid=Math.floor((l+r)/2);if(sign(mid)===first)l=mid;else r=mid;}
        return new Date(r);
      }
      return null;
    },
    exactAspects(from,until) {
      const out=[],times=[],angles=[0,60,90,120,180,240,270,300];
      for(let t=from.getTime();t<until.getTime();t+=HOUR)times.push(t);
      times.push(until.getTime());
      const lon=BODY_IDS.map(body=>times.map(t=>at(body,t)));
      for(let i=0;i<10;i++)for(let j=i+1;j<10;j++)for(const angle of angles)for(let n=1;n<times.length;n++) {
        const gap=t=>signed(at(BODY_IDS[i],t)-at(BODY_IDS[j],t)-angle);
        const x=signed(lon[i][n-1]-lon[j][n-1]-angle),y=signed(lon[i][n]-lon[j][n]-angle);
        if((x<0)===(y<0)||Math.abs(x-y)>180)continue;
        let l=times[n-1],r=times[n];
        while(r-l>10){const mid=(l+r)/2;if((gap(mid)<0)===(x<0))l=mid;else r=mid;}
        out.push({a:BODY_IDS[i],b:BODY_IDS[j],angle,at:new Date(r)});
      }
      return out.sort((p,q)=>p.at-q.at);
    },
    nearestExactAspect(body,other,{index,ahead},date) {
      const t=date.getTime(),point=typeof other==='number'?()=>other:x=>at(other,x);
      const f=x=>signed(at(body,x)-point(x)-(ahead?1:-1)*ASPECTS[index].angle),step=body==='Moon'?6*HOUR:DAY;
      for(let n=1;n<=60;n++)for(const dir of [1,-1]) {
        const x=t+dir*n*step,y=t+dir*(n-1)*step,fx=f(x),fy=f(y);
        if((fx<0)!==(fy<0)&&Math.abs(fx-fy)<180) {
          let l=Math.min(x,y),r=Math.max(x,y);const negative=f(l)<0;
          while(r-l>10){const mid=(l+r)/2;if((f(mid)<0)===negative)l=mid;else r=mid;}
          return new Date(r);
        }
      }
      return null;
    }
  };
}
