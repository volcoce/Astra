import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import postcss from 'postcss'
import {CSS_SOURCES} from '../scripts/css-sources.mjs'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const css = CSS_SOURCES.map(read).join('\n')
const root = postcss.parse(css)

test('responsive rules use the documented thresholds', () => {
  const widths = new Set(), heights = new Set()
  root.walkAtRules('media', rule => {
    for (const [, value] of rule.params.matchAll(/width:\s*(\d+)px/g)) widths.add(+value)
    for (const [, value] of rule.params.matchAll(/height:\s*(\d+)px/g)) heights.add(+value)
  })
  assert.deepEqual([...widths].sort((a, b) => a - b), [350, 355, 540])
  assert.deepEqual([...heights].sort((a, b) => a - b), [630, 740, 741, 755, 790, 820, 900])
})

test('light and dark text roles reach AA on every opaque reading surface', () => {
  const tokens = selector => {
    const values = {}
    root.walkRules(rule => {
      if (rule.parent.type === 'root' && (rule.selector === '#app' || rule.selector === selector))
        rule.walkDecls(/^--/, declaration => { values[declaration.prop.slice(2)] = declaration.value })
    })
    return values
  }
  const luminance = hex => hex.slice(1).match(/../g).map(part => parseInt(part, 16) / 255)
    .reduce((sum, value, index) => sum + [.2126, .7152, .0722][index] *
      (value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4), 0)
  for (const selector of ['#app', '#app.night']) {
    const color = tokens(selector)
    for (const ink of ['fg', 'muted', 'berry']) for (const surface of ['paper', 'base', 'soft', 'active']) {
      const pair = [luminance(color[ink]), luminance(color[surface])].sort((a, b) => b - a)
      const ratio = (pair[0] + .05) / (pair[1] + .05)
      assert.ok(ratio >= 4.5, `${selector} ${ink} on ${surface}: ${ratio.toFixed(2)}`)
    }
  }
})

test('reduced motion disables every transition and animation', () => {
  let found = false
  root.walkAtRules('media', rule => {
    if (!/prefers-reduced-motion:\s*reduce/.test(rule.params)) return
    rule.walkRules('*', item => { found ||= /transition:none!important/.test(item.toString()) && /animation:none!important/.test(item.toString()) })
  })
  assert.ok(found)
})
