import {build} from 'esbuild'
import {readFileSync} from 'node:fs'
import {CSS_SOURCES} from './css-sources.mjs'

const outfile = 'app/src/main/assets/astra.bundle.css'
await build({
  stdin: {contents: CSS_SOURCES.map(path => `@import "./${path}";`).join('\n'),
    resolveDir: process.cwd(), loader: 'css'},
  outfile, bundle:true, minify:true, charset:'utf8', legalComments:'inline',
  target:['chrome110','safari16.4']
})
const css = readFileSync(outfile, 'utf8')
for (const selector of ['@font-face', '#gear', '.skybox', '#birthForm', 'nav .selection']) {
  if (!css.includes(selector)) throw Error('Missing style: ' + selector)
}
