'use strict'
const app = document.querySelector('#app'), dialog = document.querySelector('dialog')
const status = document.querySelector('#demo-status')
const roles = ['paper', 'fg', 'muted', 'berry', 'soft', 'line', 'rule', 'on', 'active', 'p1', 'p2', 'p3', 'p4', 'p5']

// Tokens are inherited, so each swatch follows the previewed theme.
for (const role of roles) {
  const cell = document.createElement('div'), sample = document.createElement('span')
  sample.style.background = `var(--${role})`
  sample.setAttribute('aria-hidden', 'true')
  cell.append(sample, role)
  document.querySelector('#swatches').append(cell)
}

function press(button) {
  for (const item of button.parentElement.querySelectorAll('button')) item.setAttribute('aria-pressed', String(item === button))
}

for (let day = 23; day <= 29; day++) {
  const button = document.createElement('button'), number = document.createElement('b')
  button.type = 'button'
  number.textContent = day
  button.append(number)
  button.setAttribute('aria-label', `${day} novembre`)
  button.setAttribute('aria-pressed', String(day === 23))
  if (day === 23) button.classList.add('pick')
  button.addEventListener('click', () => {
    press(button)
    for (const item of button.parentElement.children) item.classList.toggle('pick', item === button)
  })
  document.querySelector('#week').append(button)
}

for (const [index, label] of ['Mon ciel', 'Calendrier', 'Ce jour', 'Journal', 'Explorer'].entries()) {
  const button = document.createElement('button'), icon = document.createElement('span')
  button.type = 'button'
  icon.setAttribute('aria-hidden', 'true')
  icon.textContent = '✦'
  button.append(icon, label)
  if (index === 2) button.setAttribute('aria-current', 'page')
  document.querySelector('#tabs').append(button)
}

document.addEventListener('click', event => {
  const button = event.target.closest('button')
  if (!button) return
  if (button.dataset.theme) {
    app.classList.toggle('night', button.dataset.theme === 'dark')
    press(button)
  }
  if (button.dataset.inset) {
    const [top, bottom] = button.dataset.inset === 'portrait' ? [32, 30] : [0, 0]
    document.documentElement.style.setProperty('--astra-native-inset-top', top + 'px')
    document.documentElement.style.setProperty('--astra-native-inset-bottom', bottom + 'px')
    press(button)
  }
  if ('choice' in button.dataset) press(button)
  if (button.dataset.demo) status.textContent = button.dataset.demo
})
document.querySelector('#birthForm').addEventListener('submit', event => {
  event.preventDefault()
  status.textContent = 'Formulaire valide'
})
document.querySelector('#open-dialog').addEventListener('click', () => dialog.showModal())
document.querySelector('#close-dialog').addEventListener('click', () => dialog.close())
