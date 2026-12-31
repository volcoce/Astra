import test from 'node:test';import assert from 'node:assert/strict';
import './engine.mjs';
import {BODY_FR,natalChart,moonPhase,upcomingMoonPhases,dailySky,sunSignIngress,moonSignChanges,longitude,tropicalLongitude} from '../astro/runtime.mjs';
import {isoDay} from '../astro/core.mjs';
const p={date:'1994-05-12',time:'18:40',timezone:'Europe/Paris',latitude:48.85,longitude:2.35,fold:null};
const november=Array.from({length:30},(_,i)=>`2026-11-${String(i+1).padStart(2,'0')}`);
test('dynamic natal uses input rather than static ephemeris',()=>{const a=natalChart(p,'tropical');const b=natalChart({...p,date:'1985-05-12'},'tropical');assert.notEqual(a.positions.Moon,b.positions.Moon);assert.equal(Object.keys(a.positions).length,10);assert.equal(a.houses.system,'Placidus');assert.equal(a.houses.cusps.length,12);});
test('lunar phase is calculated at runtime',()=>assert.ok(moonPhase(new Date('2026-11-19T12:00:00Z'))>=0));

test('daily sky uses real local noon, both zodiac modes and no natal-data dependence',()=>{
  const paris=dailySky('2026-11-20','Europe/Paris','tropical');
  assert.equal(paris.at,'2026-11-20T11:00:00.000Z');
  assert.equal(paris.day,'2026-11-20');
  assert.equal(paris.timezone,'Europe/Paris');
  assert.equal(paris.mode,'tropical');
  assert.ok(paris.sunLongitude>=0&&paris.sunLongitude<360);
  assert.ok(paris.moonLongitude>=0&&paris.moonLongitude<360);
  assert.ok(paris.moonPhase>=0&&paris.moonPhase<360);
  assert.ok(Math.abs(paris.moonLongitude-tropicalLongitude('Moon',new Date(paris.at)))<1e-9);
  assert.ok(Math.abs(paris.sunLongitude-tropicalLongitude('Sun',new Date(paris.at)))<1e-9);
  const ny=dailySky('2026-11-20','America/New_York','tropical');
  assert.notEqual(paris.at,ny.at);
  const sidereal=dailySky('2026-11-20','Europe/Paris','sidereal');
  assert.equal(sidereal.at,paris.at);
  assert.notEqual(sidereal.moonLongitude,paris.moonLongitude);
  assert.equal(sidereal.moonPhase,paris.moonPhase);
  assert.throws(()=>dailySky('2026/11/20','Europe/Paris'));
  assert.throws(()=>dailySky('2026-11-20','Europe/Paris','not-a-zodiac'));
});

test('solar ingress is timed astronomically on the actual local day, even when noon differs',()=>{
  const entries=november.map(day=>[day,sunSignIngress(day,'Europe/Paris','tropical')]).filter(([,change])=>change);
  assert.equal(entries.length,1);
  const [day,change]=entries[0];
  assert.equal(change.fromIndex,7); // Scorpion
  assert.equal(change.toIndex,8);   // Sagittaire
  assert.equal(change.fromSign,'Scorpion');
  assert.equal(change.toSign,'Sagittaire');
  assert.equal(change.mode,'tropical');
  const instant=new Date(change.at),before=new Date(instant.getTime()-60000);
  const after=new Date(instant.getTime()+60000);
  assert.equal(Math.floor(longitude('Sun',before,'tropical')/30),7);
  assert.equal(Math.floor(longitude('Sun',after,'tropical')/30),8);
  assert.equal(isoDay(instant,'Europe/Paris'),day);
  assert.equal(sunSignIngress('2026-11-10','Europe/Paris','tropical'),null);
  assert.equal(sunSignIngress('2026-03-29','Europe/Paris','tropical'),null);
  assert.throws(()=>sunSignIngress('2026/11/22','Europe/Paris','tropical'));
  assert.throws(()=>sunSignIngress(day,'Europe/Paris','unsupported'));
});

test('sidereal natal houses use shifted cusps and keep their geometry',()=>{
  const tropical=natalChart(p,'tropical');
  const sidereal=natalChart(p,'sidereal');
  assert.equal(sidereal.houses.cusps.length,12);
  assert.equal(sidereal.houses.system,tropical.houses.system);
  assert.equal(sidereal.houses.approximateSidereal,true);
  const norm=x=>(x+360)%360;
  const delta=norm(tropical.houses.cusps[0]-sidereal.houses.cusps[0]);
  assert.ok(delta>20 && delta<27);
  for(let i=1;i<12;i++){
    assert.ok(Math.abs(norm(tropical.houses.cusps[i]-sidereal.houses.cusps[i])-delta)<1e-6);
  }
});


test('date-only birth uses local noon without inventing houses or lunar aspects',()=>{
  const pUnknown={...p,time:null,timeKnown:false,fold:null};
  const c=natalChart(pUnknown,'tropical');
  assert.equal(c.timeKnown,false);
  assert.equal(c.approximateNoon,true);
  assert.equal(c.houses,null);
  assert.ok(c.uncertainBodies.includes('Moon'));
  assert.equal(Object.keys(c.positions).length,10);
  assert.ok(c.aspects.every(a=>a.a!=='Moon'&&a.b!=='Moon'));
  assert.equal(c.birth,'1994-05-12T10:00:00.000Z');
  const s=natalChart(pUnknown,'sidereal');
  assert.equal(s.houses,null);
});

test('sidereal Whole Sign houses start at a sign boundary after ayanamsa shift',()=>{
  const t=natalChart(p,'tropical','whole'),s=natalChart(p,'sidereal','whole');
  assert.equal(s.houses.cusps[0]%30,0);
  assert.equal(t.houses.cusps[0]%30,0);
  assert.ok(s.houses.approximateSidereal);
});

test('four exact upcoming lunar quarters have ordered instants and correct local dates',()=>{
  const a=upcomingMoonPhases(new Date('2026-11-20T00:00:00Z'),'Europe/Paris');
  assert.equal(a.length,4);
  for(let i=0;i<a.length;i++){
    assert.ok(Number.isFinite(a[i].moonLongitude));
    assert.match(a[i].day,/^\d{4}-\d{2}-\d{2}$/);
    if(i)assert.ok(new Date(a[i].at)>new Date(a[i-1].at));
  }
  assert.deepEqual(a.map(x=>x.quarter).sort(),[0,1,2,3]);
  assert.throws(()=>upcomingMoonPhases('invalid'));
});

test('Moon sign ingress and Full Moon have distinct exact instants and zodiac signs',()=>{
  const zone='Europe/Paris',day='2026-11-24',mode='tropical';
  const sky=dailySky(day,zone,mode);
  assert.ok(sky.moonLongitude>=30&&sky.moonLongitude<60,
    'Moon is in Taurus at noon local time');
  const changes=moonSignChanges(day,zone,mode);
  const ingress=changes.find(e=>e.fromSign==='Taureau'&&e.toSign==='Gémeaux');
  assert.ok(ingress,'Moon enters Gemini later that civil day');
  const time=new Date(ingress.at).getTime();
  assert.ok(time>new Date(sky.at).getTime());
  const before=longitude('Moon',new Date(time-120000),mode);
  const after=longitude('Moon',new Date(time+120000),mode);
  assert.ok(before<60&&before>58.5,{before,at:ingress.at});
  assert.ok(after>=60&&after<61.5,{after,at:ingress.at});
  const full=upcomingMoonPhases(new Date(sky.at),zone,mode).find(e=>e.name==='Pleine Lune');
  assert.equal(full.day,day);
  assert.ok(Number.isFinite(full.moonLongitude));
  assert.ok(full.moonLongitude>=60&&full.moonLongitude<90,
    'Full Moon occurs in Gemini, regardless of the noon sign');
  assert.ok(new Date(full.at)>new Date(ingress.at));
  assert.ok(new Date(full.at).getTime()-time<8*3600000);
});

test('Moon ingress uses actual civil-day bounds in timezone and handles DST',()=>{
  for(const day of ['2026-03-29','2026-10-25','2026-11-24']){
    const changes=moonSignChanges(day,'Europe/Paris');
    assert.ok(changes.length<=2);
    for(const change of changes){
      const parts=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Paris',
        year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(change.at))
        .map(x=>[x.type,x.value]));
      assert.equal([parts.year,parts.month,parts.day].join('-'),day);
      assert.ok(change.fromSign!==change.toSign);
    }
  }
  const sidereal=moonSignChanges('2026-11-24','Europe/Paris','sidereal');
  assert.ok(Array.isArray(sidereal));
  assert.throws(()=>moonSignChanges('2026-02-30','Europe/Paris'));
  assert.throws(()=>moonSignChanges('2026-11-24','Europe/Paris','unrecognized'));
});

test('lunar phase at local noon goes through the month and ignores the zodiac',()=>{
  const indices=new Set();
  for(const day of november){
    const phase=dailySky(day,p.timezone,'tropical').moonPhase;
    assert.ok(Number.isFinite(phase)&&phase>=0&&phase<360);
    assert.equal(dailySky(day,p.timezone,'sidereal').moonPhase,phase);
    indices.add(Math.floor((phase+22.5)/45)%8);
  }
  assert.ok(indices.size>=7,'Month actually moves through nearly all eight phases');
});

 test('Natal retrograde flags describe geocentric motion at birth',()=>{
 const chart=natalChart(p),birth=Date.parse(chart.birth);
 assert.equal(Object.keys(chart.retrogrades).length,10);
 assert.equal(chart.retrogrades.Sun,false);
 assert.equal(chart.retrogrades.Moon,false);
 for(const body of Object.keys(chart.positions)){
   const delta=tropicalLongitude(body,new Date(birth+3600000))-tropicalLongitude(body,new Date(birth-3600000));
   assert.equal(chart.retrogrades[body],((delta+540)%360)-180<0);
 }
 assert.deepEqual(natalChart(p,'sidereal').retrogrades,chart.retrogrades);
});

 test('canonical French planet labels preserve order and spelling',()=>{
  assert.deepEqual(Object.entries(BODY_FR),Object.entries({Sun:'Soleil',Moon:'Lune',Mercury:'Mercure',Venus:'Vénus',Mars:'Mars',Jupiter:'Jupiter',Saturn:'Saturne',Uranus:'Uranus',Neptune:'Neptune',Pluto:'Pluton'}));
});
