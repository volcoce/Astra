(() => {
  const engine = window.ASTRA_ENGINE
  const start = () => {
    try {
      window.startAstra(engine)
    } catch (error) {
      // If Rust fails, the former engine starts instead for this session.
      if (window.ASTRA_ENGINE_OPTION?.abandon(engine, error)) return start()
      console.error(error)
      document.body.textContent = 'Démarrage impossible. Tes données restent sur cet appareil.'
      const retry = document.createElement('button')
      retry.textContent = 'Réessayer'
      retry.onclick = () => location.reload()
      document.body.append(retry)
    }
  }
  const loading = window.ASTRA_ENGINE_OPTION?.restore(engine)
  if (loading) loading.then(start)
  else start()
})()
