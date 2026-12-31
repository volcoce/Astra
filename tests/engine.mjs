/** Node tests calculate with the module that the application ships. */
import {readFile} from 'node:fs/promises'
import {loadEngine} from '../astro/ephemeris-provider.mjs'

const file = new URL('../app/src/main/assets/astra_core.wasm', import.meta.url)
await loadEngine(await readFile(file).catch(cause => {
  throw Error('Build the Rust engine first: bash scripts/validate.sh rust-assets', {cause})
}))
