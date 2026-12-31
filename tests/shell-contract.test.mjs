import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync, readdirSync} from 'node:fs'
import vm from 'node:vm'
import {BODIES, BODY_FR} from '../astro/runtime.mjs'
import {signNames} from '../astro/core.mjs'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const html = read('app/src/main/assets/index.html')
const main = read('ui/hybrid/main.mjs')

function initialTheme(raw, prefersDark) {
  const root = {dataset:{}, style:{}}, meta = {}, native = []
  vm.runInNewContext(read('app/src/main/assets/theme-bootstrap.js'), {
    document:{documentElement:root, querySelector:() => ({setAttribute:(_, value) => { meta.color = value }})},
    window:{matchMedia:() => ({matches:prefersDark}), ASTRA_NATIVE_UI:{postMessage:theme => native.push(theme)}},
    localStorage:{getItem:() => raw}
  })
  return {theme:root.dataset.astraTheme, color:meta.color, native}
}

test('saved appearance applies before the stylesheet and reaches Android', () => {
  const saved = appearance => JSON.stringify({appearance, profile:{date:'2000-01-01'}})
  for (const [raw, dark, expected] of [
    [saved('dark'), false, 'dark'], [saved('light'), true, 'light'], [saved('system'), true, 'dark'],
    [saved('system'), false, 'light'], [saved('invalid'), false, 'light'], [null, true, 'dark'], ['{', true, 'light']
  ]) {
    const result = initialTheme(raw, dark)
    assert.equal(result.theme, expected, raw)
    assert.deepEqual(result.native, [expected])
  }
  assert.ok(html.indexOf('theme-bootstrap.js') < html.indexOf('astra.bundle.css'))
})

test('startup backgrounds match the paper color of each theme', () => {
  const css = read('ui/hybrid/screen.css')
  const paper = selector => [...css.matchAll(new RegExp('^' + selector + '\\{[^}]*--paper:(#[0-9a-f]{6})', 'gm'))].at(-1)[1]
  const light = paper('#app'), dark = paper('#app\\.night')
  assert.equal(initialTheme('{"appearance":"light"}', false).color, light)
  assert.equal(initialTheme('{"appearance":"dark"}', false).color, dark)
  assert.ok(html.includes(`name="theme-color" content="${light}"`))
  const rgb = hex => `Color.rgb(${hex.slice(1).match(/../g).map(part => parseInt(part, 16)).join(', ')})`
  assert.ok(read('app/src/main/java/org/astra/publicapp/MainActivity.java')
    .includes(`dark ? ${rgb(dark)} : ${rgb(light)}`))
})

test('the page loads only the compiled style, engine and shell', () => {
  assert.deepEqual([...html.matchAll(/<script src="([^"]+)"/g)].map(match => match[1]),
    ['theme-bootstrap.js', 'runtime.bundle.js', 'app.js'])
  assert.deepEqual([...html.matchAll(/rel="stylesheet" href="([^"]+)"/g)].map(match => match[1]), ['astra.bundle.css'])
  assert.doesNotMatch(html, /https?:/)
})

test('retired shell assets cannot return to the package folder', () => {
  const allowed = [...read('app/runtime-assets.txt').trim().split(/\r?\n/),
    ...read('app/preview-runtime-assets.txt').trim().split(/\r?\n/), 'manifest.webmanifest'].sort()
  for (const name of readdirSync(new URL('../app/src/main/assets/', import.meta.url)))
    assert.ok(allowed.includes(name), 'Unexpected asset: ' + name)
})

test('glyphs, signs and bodies keep one canonical order', () => {
  const list = name => Array.from(main.match(new RegExp('\\b' + name + "=Array\\.from\\('([^']+)'\\)"))[1])
  assert.deepEqual(list('zod'), Array.from({length:12}, (_, index) => String.fromCodePoint(0x2648 + index)))
  assert.equal(signNames.length, 12)
  assert.deepEqual(Object.fromEntries(BODIES.map((body, index) => [body, list('glyphs')[index]])),
    {Sun:'☉', Moon:'☽', Mercury:'☿', Venus:'♀', Mars:'♂', Jupiter:'♃', Saturn:'♄', Uranus:'♅', Neptune:'♆', Pluto:'♇'})
  assert.deepEqual(Object.keys(BODY_FR).filter(body => BODIES.includes(body)), BODIES)
  assert.match(main, /planets=E\.BODIES, titles=E\.BODY_FR/)
})

// For apps targeting API 33+, WebView derives prefers-color-scheme from the
// activity theme (isLightTheme), not from the device setting.
test('Android gives the WebView a light and a night activity theme', () => {
  const theme = read('app/src/main/AndroidManifest.xml').match(/android:theme="@style\/([^"]+)"/)?.[1]
  assert.ok(theme, 'The activity theme must be an app style with a night variant')
  const parent = folder => read(`app/src/main/res/${folder}/themes.xml`)
    .match(new RegExp(`<style name="${theme}" parent="([^"]+)"`))?.[1]
  assert.equal(parent('values'), 'android:Theme.Material.Light.NoActionBar')
  assert.equal(parent('values-night'), 'android:Theme.Material.NoActionBar')
})

test('Android publishes insets and theme only when they change', () => {
  const java = read('app/src/main/java/org/astra/publicapp/MainActivity.java')
  assert.match(java, /if \(signature\.equals\(publishedSafeArea\)\) return;/)
  assert.match(java, /publishedSafeArea = null;\s*publishSafeArea\(\);/)
  assert.match(java, /if \(appliedDarkMode != null && appliedDarkMode == dark\) return;/)
  assert.match(java, /if \(root\.getPaddingBottom\(\) != imeBottom\)/)
})

test('edge-to-edge chrome uses transparent bars and one safe-area source', () => {
  const java = read('app/src/main/java/org/astra/publicapp/MainActivity.java')
  for (const expected of ['setDecorFitsSystemWindows(false)', 'View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN',
    'View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION', 'setStatusBarColor(Color.TRANSPARENT)',
    'setNavigationBarColor(Color.TRANSPARENT)', 'setNavigationBarContrastEnforced(false)',
    'LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES', '.setInsets(WindowInsets.Type.systemBars()',
    '| WindowInsets.Type.displayCutout(), Insets.NONE)', 'replaceSystemWindowInsets(0, 0, 0, 0)',
    'WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout()',
    "setProperty('--astra-native-inset-top'", "setProperty('--astra-native-inset-bottom'",
    "setProperty('--astra-native-inset-left'", "setProperty('--astra-native-inset-right'",
    'setSystemBarsAppearance(dark ? 0 : LIGHT_BAR_FLAGS'])
    assert.ok(java.includes(expected), 'Missing native edge-to-edge contract: ' + expected)
  const css = read('ui/hybrid/screen.css')
  for (const edge of ['top', 'bottom'])
    assert.equal(css.split(`var(--astra-native-inset-${edge},env(safe-area-inset-${edge},0px))`).length, 2, edge)
  assert.match(html, /viewport-fit=cover/)
  assert.match(main, /window\.ASTRA_NATIVE_UI\?\.postMessage\?\.\(dark\?'dark':'light'\)/)
})

test('native channels are message listeners limited to the app origin', () => {
  const java = read('app/src/main/java/org/astra/publicapp/MainActivity.java')
  assert.doesNotMatch(java, /addJavascriptInterface/)
  const channels = [...java.matchAll(/addWebMessageListener\(webView, "(\w+)",\s*Collections\.singleton\(ORIGIN\)/g)].map(match => match[1])
  assert.deepEqual(channels.sort(), ['ASTRA_NATIVE_FILES', 'ASTRA_NATIVE_RESTART', 'ASTRA_NATIVE_UI'])
  assert.match(java, /ENCRYPTED_STORAGE_ENABLED = BuildConfig\.ENCRYPTED_STORAGE_TEST;/)
  assert.match(read('app/build.gradle.kts'), /defaultConfig \{[^}]*buildConfigField\("boolean", "ENCRYPTED_STORAGE_TEST", "false"\)/s)
})
