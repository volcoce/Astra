#!/usr/bin/env python3
"""Catalog test: exercise the loopback preview server, production CSS and shared components."""
import json
import os
import re
import socket
import subprocess
import time
from urllib.request import urlopen

from playwright.sync_api import expect, sync_playwright

from ui_harness import AXE, REPO, TARGET, axe_violations, launch, scale_text

OUT = REPO / 'tests/artifacts/ui-catalog'
WIDTHS = (320, 393, 768, 1440)
GEOMETRY = """()=>({
  overflow:document.documentElement.scrollWidth-innerWidth,
  mainOverflow:document.querySelector('main').scrollWidth-document.querySelector('main').clientWidth,
  nav:document.querySelector('nav').getBoundingClientRect().bottom-innerHeight,
  targets:[...document.querySelectorAll('main button,main input,main textarea,nav button')].map(e=>{
    const r=(e.type==='checkbox'?e.closest('label'):e).getBoundingClientRect();
    return {label:e.getAttribute('aria-label')||e.textContent||e.type,week:!!e.closest('.weekline'),w:r.width,h:r.height}})
})"""


def run():
    OUT.mkdir(parents=True, exist_ok=True)
    report = []
    with socket.socket() as probe:
        probe.bind(('127.0.0.1', 0))
        port = probe.getsockname()[1]
    server = subprocess.Popen(['node', 'scripts/dev-server.mjs'], cwd=REPO, env={**os.environ, 'PORT': str(port)})
    url = f'http://127.0.0.1:{port}/ui-catalog/'
    try:
        for _ in range(50):
            try:
                with urlopen(url, timeout=1) as response:
                    if response.status == 200:
                        break
            except OSError:
                time.sleep(.1)
        else:
            raise RuntimeError('Preview server did not start')
        with sync_playwright() as playwright:
            browser = launch(playwright)
            page = browser.new_page(viewport={'width': 393, 'height': 844}, reduced_motion='reduce')
            errors = []
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.goto(url)
            page.add_script_tag(path=str(AXE))
            expect(page.locator('nav button')).to_have_count(5)
            expect(page.locator('#swatches>div')).to_have_count(14)

            page.get_by_role('button', name='Action principale').click()
            expect(page.locator('#demo-status')).to_have_text('Action principale')
            page.get_by_role('button', name='Haute').click()
            expect(page.get_by_role('button', name='Haute')).to_have_attribute('aria-pressed', 'true')
            expect(page.get_by_role('button', name='Moyenne')).to_have_attribute('aria-pressed', 'false')
            page.get_by_role('button', name='26 novembre').click()
            expect(page.locator('.weekline .pick')).to_have_text('26')
            opener = page.locator('#open-dialog')
            opener.click()
            assert page.locator('dialog').evaluate('e=>e.open')
            page.keyboard.press('Escape')
            expect(page.locator('dialog')).not_to_be_visible()
            expect(opener).to_be_focused()

            for theme, name in (('light', 'Clair'), ('dark', 'Sombre')):
                page.get_by_role('button', name=name).click()
                dark = theme == 'dark'
                expect(page.locator('#app')).to_have_class(re.compile('night') if dark else re.compile('^$'))
                for width in WIDTHS:
                    page.set_viewport_size({'width': width, 'height': 844})
                    geometry = page.evaluate(GEOMETRY)
                    assert geometry['overflow'] <= 0 and geometry['mainOverflow'] <= 0, (theme, width, geometry)
                    assert abs(geometry['nav']) <= 1, geometry
                    small = [item for item in geometry['targets']
                             if item['h'] < TARGET - .01 or item['w'] < (24 if item['week'] else TARGET) - .01]
                    assert not small, (theme, width, small)
                    violations = axe_violations(page)
                    assert not violations, (theme, width, violations)
                    page.locator('main').evaluate('e=>e.scrollTo(0,0)')
                    page.screenshot(path=str(OUT / f'{theme}-{width}.png'), animations='disabled')
                    report.append({'case': f'{theme}-{width}', **geometry})

            page.set_viewport_size({'width': 393, 'height': 844})
            page.get_by_role('button', name='Encoche').click()
            assert page.locator('article').evaluate('e=>parseFloat(getComputedStyle(e).paddingTop)') == 32
            assert page.locator('nav').evaluate('e=>parseFloat(getComputedStyle(e).paddingBottom)') == 35
            page.get_by_role('button', name='Aucune').click()
            scale_text(page, 1.5)
            assert page.evaluate(GEOMETRY)['mainOverflow'] <= 0
            assert not errors, errors
            browser.close()
    finally:
        server.terminate()
        server.wait(timeout=10)
        (OUT / 'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    print(f'Component catalog: {len(report)} theme and width combinations and interaction checks passed')


if __name__ == '__main__':
    run()
