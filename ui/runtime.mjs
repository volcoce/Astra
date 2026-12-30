// Keep the Android and desktop entry point identical. The hybrid view
// mounts only on request, after app.js has validated the local profile.
import '../astro/runtime.mjs'
import './hybrid/main.mjs'
