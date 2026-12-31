import test from 'node:test'
import assert from 'node:assert/strict'
import {loadJournal, updateState, clearJournal, readState} from '../ui/hybrid/storage.mjs'

test('merge once, preserve drafts and avoid resurrecting deleted notes', () => {
  const d = '2026-12-30'
  const state = {profile:{timeKnown:false}, journalDrafts:{[d]:{note:'draft'}},
    journal:{[d]:{note:'A',tags:['repos'],energy:5,mood:2}}}
  const map = new Map([['astra-public-v1',JSON.stringify(state)],
    ['astra-hybrid-journal-v1',JSON.stringify({[d]:{note:'B',tags:['repos','travail'],mood:4}})]])
  globalThis.localStorage = {getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)}
  const clean = data => structuredClone(data)
  const journal = loadJournal(clean)
  assert.deepEqual(journal[d],{note:'A\n\nB',tags:['repos','travail'],mood:4,energy:2})
  assert.deepEqual(loadJournal(clean),journal)
  assert.deepEqual(readState().journalArchive,state.journal)
  assert.deepEqual(readState().journalDrafts,state.journalDrafts)
  updateState({journal:{}})
  assert.deepEqual(loadJournal(clean),{})
  clearJournal()
  assert.deepEqual(readState().journalArchive,{})
  assert.deepEqual(readState().profile,state.profile)
  map.set('astra-public-v1','invalid')
  assert.throws(()=>loadJournal(clean))
  assert.equal(map.get('astra-public-v1'),'invalid')
})
