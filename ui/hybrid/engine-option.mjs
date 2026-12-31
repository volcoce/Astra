/**
 * Test-only engine choice. The module is packaged in preview builds only, so
 * the option does not appear when the file is absent. The choice stays on this
 * device, outside the user's data and backups.
 */
const KEY = 'astra-engine-test', FILE = 'astra_core.wasm'
let loading, failure = ''

/** Part of erasing every setting from this device. */
export const forgetEngine = () => remember('javascript')

const remember = name => {
  try {
    if (name === 'rust') localStorage.setItem(KEY, name)
    else localStorage.removeItem(KEY)
  } catch { /* The choice then lasts until the app closes. */ }
}
const remembered = () => {
  try { return localStorage.getItem(KEY) === 'rust' } catch { return false }
}

function load(E) {
  loading ??= (async () => {
    const response = await fetch(FILE)
    if (!response.ok) return false
    await E.loadRustEngine(await response.arrayBuffer())
    return true
  })()
  return loading
}

async function activate(E) {
  if (!await load(E)) throw Error('Moteur Rust absent de cette version')
  E.selectEngine('rust')
}

/** Return to the usual engine, for good, and keep the reason for settings. */
export function abandonRust(E, error) {
  if (!usingRust(E)) return false
  console.error(error)
  failure = 'Le moteur Rust a échoué. Le moteur habituel est de nouveau utilisé.'
  E.selectEngine('javascript')
  remember('javascript')
  return true
}

export const usingRust = E => E.engineId() !== 'astronomy-engine@2.1.19'

/** Promise only when a saved test choice needs loading; otherwise start now. */
export function restoreEngine(E) {
  if (!remembered()) return null
  return activate(E).catch(error => {
    console.error(error)
    remember('javascript')
    failure = 'Le moteur Rust n’a pas pu être chargé. Le moteur habituel est utilisé.'
  })
}

/** Append the option to the open settings once the module is known to exist. */
export async function showEngineOption({E, dialog, seg, dates, refresh}) {
  const anchor = dialog.querySelector('#engineOption')
  let available = false
  try { available = await load(E) } catch (error) {
    console.error(error)
    failure = 'Le moteur Rust ne peut pas fonctionner sur cet appareil.'
  }
  if (!anchor?.isConnected || (!available && !failure)) return
  const render = () => {
    const rust = usingRust(E)
    let note = failure
    if (rust) {
      const gap = E.compareEngines(dates())
      note = gap < 1e-6 ? 'Rust calcule les positions et les maisons. Écart avec le moteur habituel : moins d’un millionième de degré.'
        : 'Écart avec le moteur habituel : ' + gap.toFixed(6).replace('.', ',') + '°. Signale cette valeur.'
    }
    anchor.innerHTML = '<h3 class="sep">Moteur de calcul · test</h3>' + (available ? seg('engine', ['Habituel', 'Rust'], +rust) : '')
      + '<p class="muted" role="status">' + (note || 'Compare le nouveau moteur Rust au moteur habituel. Tes données ne changent pas.') + '</p>'
  }
  anchor.onclick = event => {
    const button = event.target.closest('[data-do^="engine:"]')
    if (!button) return
    event.stopPropagation()
    const name = button.dataset.do === 'engine:1' ? 'rust' : 'javascript'
    failure = ''
    try {
      E.selectEngine(name)
      refresh()
      remember(name)
      render()
    } catch (error) {
      if (!abandonRust(E, error)) throw error
      refresh()
      render()
    }
    anchor.querySelector('[aria-pressed=true]').focus()
  }
  render()
}
