const key = 'astra-public-v1'
const previewKey = 'astra-hybrid-journal-v1'

export function readState() {
  const state = JSON.parse(localStorage.getItem(key) ?? '{}')
  if (!state || typeof state !== 'object' || Array.isArray(state)) throw Error('Sauvegarde illisible')
  return state
}

export function updateState(patch) {
  localStorage.setItem(key, JSON.stringify({...readState(), ...patch}))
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
  if (state.journalVersion === 2) return clean(state.journal)
  const preview = JSON.parse(localStorage.getItem(previewKey) ?? '{}')
  for (const value of [state.journal, preview]) {
    if (value !== undefined && (!value || typeof value !== 'object' || Array.isArray(value)))
      throw Error('Journal illisible')
  }
  const journal = mergeJournal(state, preview, clean)
  // Commit notes and marker together. Keep the original five-level energy values in the backup.
  updateState({journal, journalVersion:2, journalArchive:state.journal || {}})
  localStorage.removeItem(previewKey)
  return journal
}

export function clearJournal() {
  localStorage.removeItem(previewKey)
  updateState({journalVersion:2, journal:{}, journalArchive:{}, journalDrafts:{}})
}
