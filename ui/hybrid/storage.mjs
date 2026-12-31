import {createNativeStorageClient} from './native-storage.mjs'

const key = 'astra-public-v1'
const previewKey = 'astra-hybrid-journal-v1'
// Set once the Android vault owns the state. Its absence proves nothing: the native record decides.
const vaultMarker = 'astra-native-storage-v1'
const maxPendingWrites = 32

// One owner at a time: localStorage by default, or the encrypted vault once it is open.
let vault = null, failure = null, pending = 0, tail = Promise.resolve(), reportFailure = () => {}

function parse(raw) {
  const state = JSON.parse(raw)
  if (!state || typeof state !== 'object' || Array.isArray(state)) throw Error('Sauvegarde illisible')
  return state
}

export function readState() {
  if (vault) return parse(vault.raw)
  if (localStorage.getItem(vaultMarker) != null) throw Error('Stockage chiffré requis')
  return parse(localStorage.getItem(key) ?? '{}')
}

function fail(error) {
  if (!failure) {
    failure = error
    reportFailure(error)
  }
  throw failure
}

/** Replace the whole state. In the vault, wait for settled() before leaving the page. */
export function replaceState(state) {
  const raw = JSON.stringify(state)
  if (failure) throw failure
  if (!vault) return localStorage.setItem(key, raw)
  if (pending >= maxPendingWrites) fail(Error('Storage queue full'))
  vault.raw = raw
  pending++
  tail = tail.then(async () => {
    if (failure) throw failure
    vault.revision = (await vault.client.replace(vault.revision, raw)).revision
  }).catch(fail).finally(() => { pending-- })
  tail.catch(() => {})
}

export function updateState(patch) {
  replaceState({...readState(), ...patch})
}

export const hasPendingWrites = () => pending > 0
export const settled = () => tail

export const usesVault = () => window.ASTRA_ENCRYPTED_REQUIRED === true || Boolean(window.ASTRA_NATIVE_STORAGE)

/** Open the vault, moving the exact v1 bytes into it on the first run. onFailure reports later lost writes. */
export async function openVault(onFailure, client = createNativeStorageClient(window.ASTRA_NATIVE_STORAGE)) {
  if (vault || failure) throw Error('Storage already selected')
  try {
    const legacy = localStorage.getItem(key)
    if (legacy !== null) parse(legacy)
    // The native side authenticates its record and compares the legacy bytes with their original fingerprint.
    const stored = await client.open(legacy !== null, localStorage.getItem(vaultMarker) !== null, legacy ?? '{}')
    parse(stored.raw)
    if (legacy !== null && stored.status !== 'pending') throw Error('Legacy cleanup was not authorized')
    if (localStorage.getItem(key) !== legacy) throw Error('Legacy state changed')
    localStorage.setItem(vaultMarker, '1')
    if (localStorage.getItem(vaultMarker) !== '1') throw Error('Ownership marker unavailable')
    if (legacy !== null) {
      localStorage.removeItem(key)
      if (localStorage.getItem(key) !== null) throw Error('Legacy cleanup incomplete')
    }
    // Reading localStorage back does not prove that the removal reached the disk.
    // The record stays pending until another process sees that the old copy is gone.
    if (stored.status !== 'ready') throw Object.assign(Error('Migration awaiting restart'), {code: 'migration-pending'})
    vault = {client, raw: stored.raw, revision: stored.revision}
    reportFailure = onFailure
  } catch (error) {
    failure = error
    client.close()
    throw error
  }
}

/** Backup text for the recovery screen, or null when nothing readable remains. */
export function recoveryBackup() {
  const raw = vault ? vault.raw : localStorage.getItem(key)
  if (raw === null) return null
  try {
    return JSON.stringify({...parse(raw), format: key})
  } catch {
    return raw
  }
}

export function clearAll() {
  localStorage.removeItem(previewKey)
  if (vault) replaceState({})
  else localStorage.removeItem(key)
}

export function mergeJournal(state, preview, clean) {
  if (state.journalVersion === 2) return clean(state.journal)
  const previous = structuredClone(state.journal || {})
  for (const entry of Object.values(previous)) {
    if (entry && typeof entry === 'object' && [1,2,3,4,5].includes(entry.energy))
      entry.energy = Math.round((entry.energy-1)/2)
  }
  const combined = clean(previous)
  for (const [date, entry] of Object.entries(clean(preview))) {
    const old = combined[date] || {}
    const next = {...old, ...entry}
    if (old.note && entry.note && old.note !== entry.note)
      next.note = old.note + '\n\n' + entry.note
    if (old.tags || entry.tags) next.tags = [...new Set([...(old.tags || []), ...(entry.tags || [])])]
    combined[date] = next
  }
  return combined
}

export function loadJournal(clean) {
  const state = readState()
  const forgetPreview = () => localStorage.removeItem(previewKey)
  if (state.journalVersion === 2) {
    // Already merged into the vault: a copy that survived an abrupt stop is only plaintext residue.
    if (vault) forgetPreview()
    return clean(state.journal)
  }
  const preview = JSON.parse(localStorage.getItem(previewKey) ?? '{}')
  for (const value of [state.journal, preview]) {
    if (value !== undefined && (!value || typeof value !== 'object' || Array.isArray(value)))
      throw Error('Journal illisible')
  }
  const journal = mergeJournal(state, preview, clean)
  // Commit notes and marker together. Keep the original five-level energy values in the backup.
  updateState({journal, journalVersion:2, journalArchive:state.journal || {}})
  if (vault) settled().then(forgetPreview, () => {})
  else forgetPreview()
  return journal
}

export function clearJournal() {
  localStorage.removeItem(previewKey)
  updateState({journalVersion:2, journal:{}, journalArchive:{}, journalDrafts:{}})
}
