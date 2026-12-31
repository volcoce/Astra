import test from 'node:test'
import assert from 'node:assert/strict'
import * as core from '../astro/core.mjs'
import {civilDayEdges} from '../ui/hybrid/civil-day.mjs'

test('civil day edges survive missing, repeated and ordinary midnights', () => {
  for (const [day, zone, first, last] of [
    ['2026-11-23', 'Europe/Paris', '2026-11-22T23:00:00.000Z', '2026-11-23T22:59:59.999Z'],
    // Clocks jump from 00:00 to 01:00: the day starts at 01:00 local time.
    ['2017-10-15', 'America/Sao_Paulo', '2017-10-15T03:00:00.000Z', '2017-10-16T01:59:59.999Z'],
    // Clocks return from 00:00 to 23:00: the day lasts 25 hours.
    ['2018-02-17', 'America/Sao_Paulo', '2018-02-17T02:00:00.000Z', '2018-02-18T02:59:59.999Z'],
    ['2026-03-29', 'Europe/Paris', '2026-03-28T23:00:00.000Z', '2026-03-29T21:59:59.999Z']
  ]) assert.deepEqual(civilDayEdges(core, day, zone).map(at => at.toISOString()), [first, last], day + ' ' + zone)
})
