/** Save a text file. Returns false when this Android WebView is too old to do it. */
export function saveFile(name, text) {
  // Android WebView ignores blob downloads: the shell opens the system picker and reports the result.
  if (window.ASTRA_NATIVE_FILES) {
    window.ASTRA_NATIVE_FILES.postMessage(name + '\n' + text)
    return true
  }
  if (document.documentElement.classList.contains('astra-native-webview')) return false
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([text], {type:'application/json'}))
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  return true
}
