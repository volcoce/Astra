import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import postcss from 'postcss'
import {CSS_SOURCES} from '../scripts/css-sources.mjs'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')
const parsed = new Map(CSS_SOURCES.map(path => [path, postcss.parse(read(path), {from:path})]))
const markup = ['main.mjs', 'profile.mjs', 'storage-recovery.mjs', 'shell.html'].map(name => read('ui/hybrid/' + name)).join('\n')
const word = (text, name) => new RegExp('(?<![\\w-])' + name + '(?![\\w-])').test(text)

test('the shell has two stylesheets with separate responsibilities', () => {
  assert.deepEqual([...CSS_SOURCES], ['ui/hybrid/screen.css', 'ui/hybrid/profile.css'])
  parsed.get('ui/hybrid/profile.css').walkRules(rule => {
    for (const selector of rule.selectors) assert.match(selector, /^(#birthForm|#places)/, selector)
  })
  parsed.get('ui/hybrid/screen.css').walkRules(rule => assert.doesNotMatch(rule.selector, /#birthForm|#places/))
})

test('every styled class, id and custom property is used by the shell', () => {
  const css = CSS_SOURCES.map(read).join('\n')
  const unused = new Set()
  for (const root of parsed.values()) {
    root.walkRules(rule => {
      for (const [, name] of rule.selector.replace(/\[[^\]]*\]/g, '').matchAll(/[.#]([A-Za-z][\w-]*)/g))
        if (!word(markup, name)) unused.add(rule.selector)
    })
    root.walkDecls(/^--/, declaration => {
      // main.mjs builds the five mood colors as var(--p1) to var(--p5).
      if (/^--p[1-5]$/.test(declaration.prop)) return
      if (!css.includes('var(' + declaration.prop) && !markup.includes('var(' + declaration.prop) &&
          !markup.includes("'" + declaration.prop + "'")) unused.add(declaration.prop)
    })
  }
  assert.deepEqual([...unused], [])
})

test('shipped styles stay offline and contain no retired component', () => {
  for (const [path, root] of parsed) {
    root.walkDecls(declaration => {
      for (const [, url] of declaration.value.matchAll(/url\(["']?([^"')]+)/g))
        assert.match(url, /^(data:|#)/, path + ' loads ' + url.slice(0, 80))
    })
    root.walkRules(rule => assert.doesNotMatch(rule.selector,
      /\.astra-|\.natal-|\.bottom-nav|\.wheel-|\[data-astra-(?:theme|palette)/, path + ': ' + rule.selector))
  }
})
