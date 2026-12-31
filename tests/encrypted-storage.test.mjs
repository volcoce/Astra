import test from 'node:test'
import assert from 'node:assert/strict'
import {createNativeStorageClient} from '../ui/hybrid/native-storage.mjs'

function nativeFixture(timeoutMs=1000){
  let counter=0;
  const port={sent:[],onmessage:null,postMessage(message){this.sent.push(message);}};
  globalThis.crypto.getRandomValues=a=>{a.fill(++counter);return a;};
  const client=createNativeStorageClient(port,{timeoutMs});
  const reply=(kind,revision,payload='',index=port.sent.length-1,version='v2')=>{
    const id=port.sent[index].split('|')[1];
    port.onmessage({data:version+'|'+id+'|'+kind+'|'+revision+'|'+payload});
  };
  return {port,client,reply};
}

const rev='a'.repeat(64);
test('native transport preserves exact raw snapshots, phase and revision acknowledgements',async()=>{
  const {client,port,reply}=nativeFixture();
  const raw='{"note":"étoile|fixture"}';
  const opening=client.open(true,false,raw);
  assert.ok(port.sent[0].endsWith('|open|L0|'+raw));
  reply('opened',rev,'pending|'+raw);
  const loaded=await opening;
  assert.equal(loaded.raw,raw);
  assert.equal(loaded.status,'pending');
  assert.equal(loaded.revision,rev);
  const save=client.replace(rev,raw);
  assert.ok(port.sent[1].endsWith('|replace|'+rev+'|'+raw));
  reply('saved','b'.repeat(64));
  assert.equal((await save).revision,'b'.repeat(64));
  client.close();
});

test('native client rejects concurrent writes and ignores stale/wrong-version replies',async()=>{
  const {client,reply}=nativeFixture();
  const first=client.open(false,false,'{}');
  await assert.rejects(client.replace(rev,'{}'),/busy/);
  reply('opened',rev,'ready|{}');
  await first;
  const second=client.replace(rev,'{}');
  reply('opened',rev,'ready|{}',0);
  reply('saved','b'.repeat(64),'',1,'v1');
  reply('saved','b'.repeat(64));
  assert.equal((await second).revision,'b'.repeat(64));
  client.close();
});

test('native failure and timeout never turn into defaults or retry writes',async()=>{
  const {client,port,reply}=nativeFixture();
  const first=client.open(false,false,'{}');
  reply('error','storage-failed');
  await assert.rejects(first,/storage-failed/);
  await assert.rejects(client.replace(rev,'{}'),/recovery/);
  assert.equal(port.sent.length,1);
  client.close();
  const timed=nativeFixture(5);
  await assert.rejects(timed.client.replace(rev,'{}'),/outcome unknown/);
  await assert.rejects(timed.client.open(false,false,'{}'),/recovery/);
  assert.equal(timed.port.sent.length,1);
  timed.client.close();
});

test('native conflict, malformed reply and invalid payload cannot be treated as saved',async()=>{
  const {client,port,reply}=nativeFixture();
  await assert.rejects(client.replace('bad','{}'),/revision/);
  await assert.rejects(client.open(false,false,'[]'),/snapshot/);
  assert.equal(port.sent.length,0);
  const save=client.replace(rev,'{}');
  reply('error','conflict');
  await assert.rejects(save,/conflict/);
  const load=client.open(false,false,'{}');
  reply('opened',rev,'ready|not JSON');
  await assert.rejects(load,/snapshot invalid/);
  await assert.rejects(client.open(false,false,'{}'),/recovery/);
  client.close();
});

test('native transport rejects unknown ownership phase',async()=>{
  const {client,reply}=nativeFixture();
  const opening=client.open(false,false,'{}');
  reply('opened',rev,'unknown|{}');
  await assert.rejects(opening,/snapshot invalid/);
});

const key = 'astra-public-v1', marker = 'astra-native-storage-v1', previewKey = 'astra-hybrid-journal-v1'
const day = '2000-01-02'
const V1 = JSON.stringify({appearance:'dark', profile:null, unknownField:{kept:true},
  journal:{[day]:{mood:3, energy:4, note:'Synthetic'}}, journalDrafts:{[day]:{note:'Draft'}}})
const clean = data => structuredClone(data)
const pendingRestart = error => error.code === 'migration-pending'

const newVault = () => ({raw:null, original:null, epoch:null, revision:null, count:0})
let launches = 0

/** One app process: fresh modules, its own view of localStorage, and a vault that follows the native contract. */
async function launch({local = {}, vault = newVault()} = {}) {
  const values = new Map(Object.entries(local)), process = ++launches, failures = []
  globalThis.window = {ASTRA_ENCRYPTED_REQUIRED:true}
  globalThis.localStorage = {getItem:k => values.get(k) ?? null, setItem:(k, v) => values.set(k, v), removeItem:k => values.delete(k)}
  const store = await import('../ui/hybrid/storage.mjs?launch=' + process)
  const bump = () => { vault.revision = (++vault.count).toString(16).padStart(64, '0') }
  const client = {
    async open(hasLegacy, hasMarker, next) {
      if (vault.raw === null) {
        if (hasMarker) throw Error('Previously owned vault missing')
        Object.assign(vault, {raw:next, original:hasLegacy ? next : null, epoch:hasLegacy ? process : null})
        bump()
      } else if (hasLegacy) {
        if (vault.original !== next) throw Error('Conflicting state copies')
        if (vault.epoch !== process) { vault.epoch = process; bump() }
      } else if (vault.epoch !== null && vault.epoch !== process) {
        vault.epoch = null
        bump()
      }
      return {raw:vault.raw, revision:vault.revision, status:vault.epoch === null ? 'ready' : 'pending'}
    },
    async replace(expected, next) {
      if (vault.epoch !== null) throw Error('not-ready')
      if (expected !== vault.revision) throw Error('conflict')
      vault.raw = next
      bump()
      return {revision:vault.revision}
    },
    close() {}
  }
  return {store, client, values, vault, failures, open:() => store.openVault(error => failures.push(error), client)}
}

/** Migrate, stop, restart: the state a user reaches on the second launch. */
async function migrated(raw = V1, extra = {}) {
  const first = await launch({local:{[key]:raw, ...extra}})
  await assert.rejects(first.open(), pendingRestart)
  const second = await launch({local:Object.fromEntries(first.values), vault:first.vault})
  await second.open()
  return second
}

test('the first launch moves the exact bytes and blocks writes until a second process', async () => {
  const first = await launch({local:{[key]:V1}})
  await assert.rejects(first.open(), pendingRestart)
  assert.equal(first.vault.raw, V1)
  assert.equal(first.values.has(key), false)
  assert.equal(first.values.get(marker), '1')
  assert.throws(() => first.store.replaceState({}), pendingRestart)
  const second = await launch({local:Object.fromEntries(first.values), vault:first.vault})
  await second.open()
  assert.deepEqual(second.store.readState(), JSON.parse(V1))
  second.store.updateState({appearance:'light'})
  assert.equal(second.store.readState().appearance, 'light')
  await second.store.settled()
  assert.deepEqual(JSON.parse(second.vault.raw), {...JSON.parse(V1), appearance:'light'})
  assert.equal(second.values.has(key), false)
})

test('a four-tab journal and the preview journal merge inside the vault', async () => {
  const preview = JSON.stringify({[day]:{note:'Preview', mood:5}})
  const app = await migrated(V1, {[previewKey]:preview})
  const journal = app.store.loadJournal(clean)
  assert.deepEqual(journal, {[day]:{mood:5, energy:2, note:'Synthetic\n\nPreview'}})
  assert.equal(app.values.get(previewKey), preview, 'keep the source until the vault confirms')
  await app.store.settled()
  await null
  assert.equal(app.values.has(previewKey), false)
  assert.deepEqual(JSON.parse(app.vault.raw).journalArchive, JSON.parse(V1).journal)
  const again = await launch({local:{[marker]:'1', [previewKey]:preview}, vault:app.vault})
  await again.open()
  assert.deepEqual(again.store.loadJournal(clean), journal)
  assert.equal(again.values.has(previewKey), false)
})

test('a failed merge keeps the preview journal', async () => {
  const app = await migrated(V1, {[previewKey]:'{}'})
  app.client.replace = async () => { throw Error('disk full') }
  app.store.loadJournal(clean)
  await assert.rejects(app.store.settled(), /disk full/)
  assert.equal(app.values.get(previewKey), '{}')
  assert.equal(app.vault.raw, V1)
})

test('unreadable or conflicting legacy data is never removed', async () => {
  for (const raw of ['{bad', '[]', 'null']) {
    const app = await launch({local:{[key]:raw}})
    await assert.rejects(app.open())
    assert.equal(app.values.get(key), raw)
    assert.equal(app.vault.raw, null)
    assert.equal(app.store.recoveryBackup(), raw)
  }
  const conflict = await launch({local:{[key]:V1}, vault:{...newVault(), raw:'{}', revision:'a'.repeat(64), count:1}})
  await assert.rejects(conflict.open(), /Conflicting/)
  assert.equal(conflict.values.get(key), V1)
  assert.equal(conflict.vault.raw, '{}')
})

test('an interrupted cleanup resumes, and a legacy copy changed meanwhile is kept', async () => {
  const first = await launch({local:{[key]:V1}})
  globalThis.localStorage.removeItem = () => { throw Error('interrupted') }
  await assert.rejects(first.open(), /interrupted/)
  assert.equal(first.values.get(key), V1)
  const second = await launch({local:Object.fromEntries(first.values), vault:first.vault})
  await assert.rejects(second.open(), pendingRestart)
  assert.equal(second.values.has(key), false)
  assert.equal(second.vault.raw, V1)
  const changed = await launch({local:{[key]:V1}}), open = changed.client.open
  changed.client.open = async (...args) => { const result = await open(...args); changed.values.set(key, '{}'); return result }
  await assert.rejects(changed.open(), /Legacy state changed/)
  assert.equal(changed.values.get(key), '{}')
})

test('an old copy that reappears never replaces newer encrypted data', async () => {
  const app = await migrated()
  app.store.updateState({appearance:'light'})
  await app.store.settled()
  const saved = app.vault.raw
  const stale = await launch({local:{[marker]:'1', [key]:V1}, vault:app.vault})
  await assert.rejects(stale.open(), pendingRestart)
  assert.equal(stale.values.has(key), false)
  const next = await launch({local:Object.fromEntries(stale.values), vault:app.vault})
  await next.open()
  assert.equal(next.store.readState().appearance, 'light')
  assert.equal(next.vault.raw, saved)
})

test('a missing vault stops the app instead of starting empty', async () => {
  const app = await launch({local:{[marker]:'1'}})
  await assert.rejects(app.open(), /missing/)
  assert.equal(app.vault.raw, null)
  assert.equal(app.store.recoveryBackup(), null)
  const downgraded = await launch({local:{[marker]:'1'}})
  assert.throws(() => downgraded.store.readState(), /chiffré/)
})

test('writes keep their order and the first failure stops the rest', async () => {
  const app = await migrated()
  for (const appearance of ['light', 'system', 'dark']) app.store.updateState({appearance})
  assert.equal(app.store.hasPendingWrites(), true)
  await app.store.settled()
  assert.equal(app.store.hasPendingWrites(), false)
  assert.equal(app.vault.count, 5)
  const saved = app.vault.raw
  let attempts = 0
  app.client.replace = async () => { attempts++; throw Error('disk full') }
  app.store.updateState({appearance:'light'})
  app.store.updateState({appearance:'system'})
  await assert.rejects(app.store.settled(), /disk full/)
  assert.equal(attempts, 1)
  assert.equal(app.failures.length, 1)
  assert.equal(app.vault.raw, saved)
  assert.throws(() => app.store.updateState({appearance:'light'}), /disk full/)
  assert.equal(JSON.parse(app.store.recoveryBackup()).appearance, 'system', 'export the unconfirmed state')
})

test('backup, reset and restore work with the vault', async () => {
  const app = await migrated()
  app.store.loadJournal(clean)
  const backup = app.store.recoveryBackup()
  app.store.clearAll()
  await app.store.settled()
  assert.equal(app.vault.raw, '{}')
  app.store.replaceState(JSON.parse(backup))
  await app.store.settled()
  assert.deepEqual(JSON.parse(app.vault.raw), JSON.parse(backup))
  assert.equal(JSON.parse(backup).format, key)
  assert.equal(app.values.has(key), false)
})

test('a failing test engine is dropped even when the vault makes the start asynchronous', async () => {
  const {runInNewContext} = await import('node:vm')
  const {readFileSync} = await import('node:fs')
  const page = readFileSync(new URL('../app/src/main/assets/app.js', import.meta.url), 'utf8')
  const run = async rust => {
    const body = {textContent: '', append() {}}
    let starts = 0
    const window = {
      ASTRA_ENGINE: {},
      ASTRA_ENGINE_OPTION: {restore: () => null, abandon: () => rust && !(rust = false)},
      startAstra: async () => { if (++starts === 1) throw Error('synthetic failure') },
    }
    runInNewContext(page, {window, document: {body, createElement: () => ({})}, console: {error() {}}})
    await new Promise(setImmediate)
    return [starts, body.textContent]
  }
  assert.deepEqual(await run(true), [2, ''])
  const [starts, text] = await run(false)
  assert.equal(starts, 1)
  assert.match(text, /Démarrage impossible/)
})
