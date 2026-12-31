/**
 * Rust is the default engine. The former JavaScript engine stays available
 * during the transition: as a choice kept on this device, outside the user's
 * data and backups, and for the current session when Rust fails.
 */
const KEY = 'astra-engine-test', FILE = 'astra_core.wasm'
let loading, failure = ''

/** Part of erasing every setting from this device: back to the default engine. */
export const forgetEngine = () => remember('rust')

const remember = name => {
  try {
    if (name === 'javascript') localStorage.setItem(KEY, name)
    else localStorage.removeItem(KEY)
  } catch { /* The choice then lasts until the app closes. */ }
}
const choseJavaScript = () => {
  try { return localStorage.getItem(KEY) === 'javascript' } catch { return false }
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

/** Use the former engine until the app restarts, and keep the reason for settings. */
export function abandonRust(E, error) {
  if (!usingRust(E)) return false
  console.error(error)
  failure = 'Le moteur Rust a échoué. L’ancien moteur le remplace jusqu’au prochain démarrage.'
  E.selectEngine('javascript')
  return true
}

export const usingRust = E => E.engineId() !== 'astronomy-engine@2.1.19'

/** Load Rust before the first screen. Null when the former engine was chosen. */
export function restoreEngine(E) {
  if (choseJavaScript()) return null
  return activate(E).catch(error => {
    console.error(error)
    failure = 'Le moteur Rust n’a pas pu être chargé. L’ancien moteur le remplace.'
  })
}

/** Append the engine choice to the open settings. Without a usable module, say so instead. */
export async function showEngineOption({E, dialog, seg, dates, refresh}) {
  const anchor = dialog.querySelector('#engineOption')
  let available = false
  try { available = await load(E) } catch (error) {
    console.error(error)
    failure ||= 'Le moteur Rust ne peut pas fonctionner sur cet appareil.'
  }
  if (!anchor?.isConnected || (!available && !failure)) return
  const render = () => {
    const rust = usingRust(E)
    let note = failure
    if (rust) {
      const gap = E.compareEngines(dates())
      note = gap < 1e-6 ? 'Rust calcule le ciel. Écart avec l’ancien moteur : moins d’un millionième de degré.'
        : 'Écart avec l’ancien moteur : ' + gap.toFixed(6).replace('.', ',') + '°. Signale cette valeur.'
    }
    anchor.innerHTML = '<h3 class="sep">Moteur de calcul</h3>' + (available ? seg('engine', ['Rust', 'Ancien'], +!rust) : '')
      + '<p class="muted" role="status">' + (note || 'L’ancien moteur reste disponible pendant la transition. Tes données ne changent pas.') + '</p>'
  }
  anchor.onclick = event => {
    const button = event.target.closest('[data-do^="engine:"]')
    if (!button) return
    event.stopPropagation()
    const name = button.dataset.do === 'engine:0' ? 'rust' : 'javascript'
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
