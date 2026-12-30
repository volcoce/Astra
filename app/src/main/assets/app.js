(() => {
  try {
    window.startAstra(window.ASTRA_ENGINE)
  } catch (error) {
    console.error(error)
    document.body.textContent = 'Démarrage impossible. Tes données restent sur cet appareil.'
    const retry = document.createElement('button')
    retry.textContent = 'Réessayer'
    retry.onclick = () => location.reload()
    document.body.append(retry)
  }
})()
