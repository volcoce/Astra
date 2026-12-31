(() => {
  const engine = window.ASTRA_ENGINE
  const fail = error => {
    // A failing test engine is dropped for good; the usual one starts instead.
    if (window.ASTRA_ENGINE_OPTION?.abandon(engine, error)) return start()
    console.error(error)
    document.body.textContent = 'Démarrage impossible. Tes données restent sur cet appareil.'
    const retry = document.createElement('button')
    retry.textContent = 'Réessayer'
    retry.onclick = () => location.reload()
    document.body.append(retry)
  }
  const start = () => {
    try {
      // Asynchronous only when the encrypted vault owns the data.
      window.startAstra(engine)?.catch(fail)
    } catch (error) {
      fail(error)
    }
  }
  const loading = window.ASTRA_ENGINE_OPTION?.restore(engine)
  if (loading) loading.then(start)
  else start()
})()
