export function editBirth({E, profile, popup, dialog, save}) {
  popup('Ma naissance', `<form id="birthForm">
    <label>Date de naissance<input type="date" name="birth" min="1900-01-01" max="2100-12-31" required></label>
    <label>Heure locale<input type="time" name="clock" required></label>
    <label class="unknown"><input type="checkbox" name="unknown">Heure inconnue</label>
    <label hidden>Heure répétée<select name="fold"><option value="">Choisir</option>
      <option value="0">Première occurrence</option><option value="1">Deuxième occurrence</option></select></label>
    <label>Ville de naissance<input name="city" required autocomplete="off"></label>
    <button type="button" class="outline" id="lookup">Rechercher la ville</button>
    <small>Recherche en ligne via Open-Meteo et GeoNames. Seule la ville est envoyée.</small>
    <div id="places"></div><p role="status"></p>
    <button type="submit" class="solid">Enregistrer</button>
  </form>`)
  const form = dialog.querySelector('form')
  const {birth, clock, unknown, city, fold} = form.elements
  const info = form.querySelector('p')
  const results = form.querySelector('#places')
  let place = profile?.place || (profile && {label:'Mon lieu', latitude:profile.latitude,
    longitude:profile.longitude, timezone:profile.timezone})
  let request
  birth.value = profile?.date || ''
  clock.value = profile?.time || ''
  unknown.checked = clock.disabled = profile?.timeKnown === false
  city.value = place?.label || ''
  fold.value = profile?.fold ?? ''
  fold.parentNode.hidden = fold.value === ''
  form.oninput = ({target}) => {
    info.textContent = ''
    if (target === fold) return
    fold.value = ''
    fold.parentNode.hidden = true
    clock.disabled = unknown.checked
    if (target === city) {
      request?.abort()
      place = null
      results.replaceChildren()
    }
  }
  form.querySelector('#lookup').onclick = async () => {
    request?.abort()
    request = new AbortController()
    const {signal} = request
    results.replaceChildren()
    info.textContent = 'Recherche…'
    try {
      const places = await E.searchCities(city.value.trim(), {signal})
      if (signal.aborted) return
      info.textContent = places.length ? 'Choisis ta ville.' : 'Aucune ville trouvée.'
      for (const item of places) {
        const button = document.createElement('button')
        button.type = 'button'
        button.className = 'outline'
        button.textContent = item.label
        button.onclick = () => {
          place = item
          city.value = item.label
          results.replaceChildren()
          info.textContent = item.timezone
        }
        results.append(button)
      }
    } catch (error) {
      if (!signal.aborted) info.textContent = 'Recherche impossible. Vérifie la ville et la connexion.'
    }
  }
  form.onsubmit = event => {
    event.preventDefault()
    if (!place) return form.querySelector('#lookup').click()
    try {
      const next = {date:birth.value, timeKnown:!unknown.checked, time:unknown.checked ? null : clock.value,
        fold:unknown.checked || !fold.value ? null : Number(fold.value),
        latitude:place.latitude, longitude:place.longitude, timezone:place.timezone, place}
      E.validateProfile(next)
      save(next)
    } catch (error) {
      if (/ambiguë/.test(error.message)) fold.parentNode.hidden = false
      info.textContent = error.message
    }
  }
}
