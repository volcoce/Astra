import test from 'node:test';
import assert from 'node:assert/strict';
import './engine.mjs';
import { ASPECTS } from '../astro/core.mjs';
import { ASPECT_BODIES, ASPECT_MODES, ASPECT_NAMES } from '../astro/aspect-readings.mjs';
import { BODIES, BODY_FR, NATAL_ASPECT_FILTERS, natalDistribution } from '../astro/runtime.mjs';

const bodies = ['Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto'];
const aspects = [
  ['Conjonction', 0, '☌'],
  ['Sextile', 60, '⚹'],
  ['Carré', 90, '□'],
  ['Trigone', 120, '△'],
  ['Opposition', 180, '☍'],
];

test('body order is stable across runtime, readings and natal distribution', () => {
  assert.deepEqual(BODIES, bodies);
  assert.deepEqual(ASPECT_BODIES, bodies);
  assert.equal(Object.isFrozen(BODIES), false);
  assert.ok(Object.isFrozen(ASPECT_BODIES));
  assert.deepEqual(Object.keys(BODY_FR), bodies);
  const positions = Object.fromEntries([...bodies].reverse().map(body => [body, 0]));
  const distribution = natalDistribution({ ...positions, Ascendant: 0, Midheaven: 0 });
  assert.equal(distribution.total, 10);
  assert.deepEqual(distribution.members.elements.fire.map(item => item.body), bodies);
});

test('aspect measurements, readings and natal filters agree in display order', () => {
  const names = aspects.map(([name]) => name);
  assert.deepEqual(ASPECTS.map(({ name, angle, glyph }) => [name, angle, glyph]), aspects);
  assert.deepEqual(ASPECT_NAMES, names);
  assert.deepEqual(Object.keys(ASPECT_MODES), names);
  for (const [name, angle] of aspects) assert.equal(ASPECT_MODES[name].angle, angle);
  assert.deepEqual(NATAL_ASPECT_FILTERS, ['all', ...names]);
  for (const list of [ASPECT_NAMES, ASPECT_MODES, NATAL_ASPECT_FILTERS]) assert.ok(Object.isFrozen(list));
});
