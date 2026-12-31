#!/usr/bin/env python3
"""Responsive matrix: 11 interface states × 29 viewports × 2 themes.

Runs the shipped bundles with the real engine and a fixed clock.
Timing is diagnostic Chromium state-entry latency, not Android performance.
Every case has an explicit result; a missing case is a CI failure.
"""
import json
import time

from playwright.sync_api import sync_playwright

from ui_harness import (GEOMETRY, JOURNAL, REPO, geometry_failures, launch, open_app, open_screen, reset, serve,
                        settle)

ART = REPO / 'tests/artifacts/responsive'
WIDTHS = (
    (320,730),(359,780),(360,780),(361,780),(393,844),
    (399,844),(400,844),(401,844),(412,915),
    (479,844),(480,844),(481,844),
    (599,640),(600,640),(601,640),(768,1024),
    (798,900),(799,900),(800,900),(801,900),(844,390),
    (1024,768),(1099,900),(1100,900),(1101,900),
    (1280,800),(1440,900),(1600,900),(1920,1080),
)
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


def run():
    shots = ART / 'screenshots'
    shots.mkdir(parents=True, exist_ok=True)
    report = {'expected': EXPECTED, 'cases': [], 'failures': [],
              'scope': 'CSS viewport pixels, representative widths and breakpoint edges; not every browser or physical device',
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
    print(f"Responsive matrix: {report['passed']}/{EXPECTED} configurations passed")
    if report['failures']:
        raise AssertionError('\n'.join(report['failures']))


if __name__ == '__main__':
    run()
