(async () => {
  try {
    const engine = window.ASTRA_ENGINE
    const response = await fetch('astra_core.wasm')
    if (!response.ok) throw Error('Moteur de calcul absent')
    await engine.loadEngine(await response.arrayBuffer())
    window.startAstra(engine)
  } catch (error) {
    console.error(error)
    document.body.dataset.start = 'failed'
    document.body.textContent = 'Démarrage impossible. Tes données restent sur cet appareil.'
    const retry = document.createElement('button')
    retry.textContent = 'Réessayer'
    retry.onclick = () => location.reload()
    document.body.append(retry)
  }
})()
