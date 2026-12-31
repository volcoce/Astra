#!/usr/bin/env python3
"""Final matrix: 11 interface states × 7 widths × 2 themes, with WCAG A/AA rules.

Runs the shipped app.js, runtime.bundle.js and astra.bundle.css with the real engine and a fixed clock.
Timing is diagnostic Chromium state-entry latency, not Android performance.
Every case has an explicit result; a missing case is a CI failure.
"""
import json
import time

from playwright.sync_api import sync_playwright

from ui_harness import (AXE, GEOMETRY, JOURNAL, REPO, geometry_failures, launch, open_app, open_screen, reset, serve,
                        settle)

ART = REPO / 'tests/artifacts/p4-final'
WIDTHS = ((320,730),(360,780),(393,844),(768,1024),(1280,800),(1440,900),(1920,1080))
THEMES = ('light','dark')
SCREENS = (
    ('today','main article.jour'),
    ('sky','main .grip'),
    ('planet','dialog[open]'),
    ('calendar','main article.cal'),
    ('journal','main article.journal'),
    ('journal-summary','main article.journal'),
    ('natal','main article.theme .wheel'),
    ('natal-balance','main article.theme'),
    ('explore','main article.explore'),
    ('birth','#birthForm'),
    ('settings','dialog[open]'),
)
EXPECTED = len(WIDTHS)*len(THEMES)*len(SCREENS)

AXE_RUN = """async()=>await axe.run(document,{runOnly:{type:'tag',
  values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}})"""


def run():
    shots = ART / 'screenshots'
    shots.mkdir(parents=True, exist_ok=True)
    report = {'expected': EXPECTED, 'cases': [], 'failures': [],
              'fixture': 'real engine, fixed clock, synthetic profile, production bundles, Chromium',
              'timing': 'state entry to visible selector and two animation frames; diagnostic only'}
    try:
        with serve() as url, sync_playwright() as playwright:
            browser = launch(playwright)
            report['browser'] = browser.version
            for theme in THEMES:
                for width, height in WIDTHS:
                    context, page, errors = open_app(browser, url, theme=theme, journal=JOURNAL,
                                                     width=width, height=height)
                    report['failures'].extend(f'{theme}-{width} startup JavaScript: {error}' for error in errors)
                    page.add_script_tag(path=str(AXE))
                    reference = None
                    for screen, selector in SCREENS:
                        label = f'{theme}-{width}-{screen}'
                        entry = {'case': label, 'theme': theme, 'width': width, 'height': height,
                                 'screen': screen, 'failures': []}
                        report['cases'].append(entry)
                        error_start = len(errors)
                        try:
                            reset(page)
                            began = time.perf_counter()
                            open_screen(page, screen)
                            page.locator(selector).first.wait_for()
                            settle(page)
                            entry['state_ms'] = round((time.perf_counter() - began) * 1000, 1)
                            g = page.evaluate(GEOMETRY)
                            entry['geometry'] = g
                            if screen == 'today':
                                reference = g['main']
                            entry['failures'] += geometry_failures(g, reference)
                            if not (g['overflow']==0 and g['bodyOverflow']==0):
                                entry['failures'].append('viewport is horizontally scrollable')
                            page.screenshot(path=str(shots / (label + '.png')), animations='disabled')
                            entry['screenshot'] = 'screenshots/' + label + '.png'
                            result = page.evaluate(AXE_RUN)
                            for kind in ('violations', 'incomplete'):
                                entry['axe_' + kind] = [
                                    {'id': rule['id'], 'impact': rule['impact'],
                                     'nodes': [{'target': node['target'], 'summary': node.get('failureSummary')}
                                               for node in rule['nodes']]} for rule in result[kind]]
                            entry['failures'] += [f"axe {rule['id']} ({rule['impact']}): {rule['nodes']}"
                                                  for rule in entry['axe_violations']]
                        except Exception as error:
                            entry['failures'].append(str(error))
                        finally:
                            entry['failures'] += ['JavaScript: ' + error for error in errors[error_start:]]
                            entry['passed'] = not entry['failures']
                            report['failures'] += [label + ': ' + message for message in entry['failures']]
                            print(label + (': PASS' if entry['passed'] else ': FAIL'), flush=True)
                    context.close()
            browser.close()
    except Exception as error:
        report['failures'].append(str(error))
    finally:
        expected = {f'{theme}-{width}-{screen}' for theme in THEMES for width, _ in WIDTHS for screen, _ in SCREENS}
        actual = [entry['case'] for entry in report['cases']]
        if set(actual)!=expected or len(actual)!=EXPECTED:
            report['failures'].append('Incomplete or duplicate matrix: ' + str(sorted(expected - set(actual))))
        report['executed'] = len(actual)
        report['passed'] = sum(entry.get('passed', False) for entry in report['cases'])
        (ART / 'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    print(f"Final matrix: {report['passed']}/{EXPECTED} configurations passed")
    if report['failures']:
        raise AssertionError('\n'.join(report['failures']))


if __name__ == '__main__':
    run()
