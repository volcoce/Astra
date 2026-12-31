import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CSS_SOURCES} from '../scripts/css-sources.mjs';
const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8');
const baseline=JSON.parse(readFileSync(new URL('./css-debt-baseline.json',import.meta.url),'utf8'));
function scan(source){
  const clean=source.replace(/\/\*[\s\S]*?\*\//g,'');
  const colors={};
  for(const m of clean.matchAll(/#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{4}|[0-9a-f]{3})\b|(?:rgba?|hsla?)\([^)]*\)/gi)){
    const value=m[0].toLowerCase().replace(/\s+/g,'');
    colors[value]=(colors[value]||0)+1;
  }
  return {important:(clean.match(/!\s*important\b/gi)||[]).length,colors};
}
test('CSS debt cannot grow per source or raw color literal',()=>{
  for(const name of CSS_SOURCES){
    const actual=scan(read(name)),limit=baseline[name];
    assert.ok(actual.important<=limit.important,name+' !important '+actual.important+' > '+limit.important);
    for(const [color,count] of Object.entries(actual.colors))
      assert.ok(count<=(limit.colors[color]||0),name+' new raw color '+color+' ('+count+')');
  }
});
test('CSS debt baseline remains aligned with the CSS manifest',()=>{
  assert.deepEqual(Object.keys(baseline).sort(),[...CSS_SOURCES].sort());
});
