import {recoveryBackup} from './storage.mjs'
import {saveFile} from './files.mjs'

// Blocking screens for the encrypted vault. They work before and after the shell starts.
function block(id, title, paragraphs, actions) {
  const dialog = document.createElement('dialog')
  dialog.id = id
  dialog.className = 'recovery'
  dialog.setAttribute('aria-label', title)
  const add = (tag, text) => {
    const element = document.createElement(tag)
    element.textContent = text
    dialog.append(element)
    return element
  }
  add('h2', title)
  for (const text of paragraphs) add('p', text)
  for (const [label, run] of actions) {
    const button = add('button', label)
    button.type = 'button'
    button.onclick = run
  }
  dialog.addEventListener('cancel', event => event.preventDefault())
  document.body.append(dialog)
  dialog.showModal()
  window.ASTRA_HANDLE_BACK = () => true
}

export function showStorageFailure() {
  const backup = recoveryBackup()
  const actions = [['Relire le stockage', () => {
    if (confirm('Les modifications non confirmées seront perdues. Relire le stockage ?')) location.reload()
  }]]
  if (backup !== null) actions.unshift(['Exporter une copie de récupération', () => saveFile('astra.json', backup)])
  block('storageFailure', 'Stockage indisponible', [
    'ASTRA a arrêté les écritures. Tes derniers changements ne sont peut-être pas enregistrés.',
    backup === null ? 'Aucune copie lisible n’est disponible. Les données chiffrées restent intactes.'
      : 'La copie exportée n’est pas chiffrée. Garde-la en lieu sûr.'
  ], actions)
}

export function showMigrationPending() {
  const settings = window.ASTRA_NATIVE_RESTART
  block('migrationPending', 'Redémarrage requis', [
    'Ta copie chiffrée est enregistrée. Pour terminer, il faut arrêter ASTRA complètement, puis la rouvrir.',
    'Dans les informations de l’application, choisis « Forcer l’arrêt », puis rouvre ASTRA depuis son icône. Ne choisis jamais « Effacer les données ». Si ce message revient, recommence.'
  ], settings ? [['Ouvrir les paramètres Android', () => settings.postMessage('open-app-settings')]] : [])
}
