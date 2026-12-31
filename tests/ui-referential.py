#!/usr/bin/env python3
"""Reference contract: every shell state, 6 widths × 2 themes, geometry, axe and calendar contrast."""
import io
import json

from PIL import Image
from playwright.sync_api import sync_playwright

from ui_harness import (AXE, GEOMETRY, JOURNAL, REPO, STATES, axe_violations, geometry_failures, launch, open_app,
                        open_screen, reset, serve, settle)

ART = REPO / 'tests/artifacts'
SHOTS = ART / 'p1-screenshots'
WIDTHS = (320, 360, 393, 768, 1280, 1440)
AXE_WIDTHS = (393, 1280)
SCREENS = (*STATES, 'settings', 'birth')
# The line box is taller than the band, so only the digit height is sampled.
LABELS = """()=>[...document.querySelectorAll('.weekline>button>b')].map(e=>{
  const r=e.getBoundingClientRect(),digits=parseFloat(getComputedStyle(e).fontSize)*.8,color=getComputedStyle(e).color.match(/[\\d.]+/g).map(Number);
  let opacity=1;for(let node=e;node;node=node.parentElement)opacity*=getComputedStyle(node).opacity;
  return {day:e.parentElement.dataset.do.slice(4),color,opacity,x:r.x,y:r.y+(r.height-digits)/2,width:r.width,height:digits}})"""


def luminance(color):
    channels = [value / 255 for value in color[:3]]
    linear = [value / 12.92 if value <= .04045 else ((value + .055) / 1.055) ** 2.4 for value in channels]
    return .2126 * linear[0] + .7152 * linear[1] + .0722 * linear[2]


def calendar_contrast(page):
    """Compare each date with the painted band behind it, not with a declared token."""
    labels = page.evaluate(LABELS)
    page.evaluate("()=>{for(const e of document.querySelectorAll('.weekline>button>b'))e.style.color='transparent'}")
    image = Image.open(io.BytesIO(page.screenshot(animations='disabled'))).convert('RGB')
    page.evaluate("()=>{for(const e of document.querySelectorAll('.weekline>button>b'))e.style.color=''}")
    results = []
    for label in labels:
        box = (round(label['x']), round(label['y']), round(label['x'] + label['width']),
               round(label['y'] + label['height']))
        if box[3] > image.height:
            continue
        ratios = []
        for pixel in image.crop(box).getdata():
            alpha = label['opacity'] * (label['color'][3] if len(label['color']) > 3 else 1)
            ink = [alpha * value + (1 - alpha) * behind for value, behind in zip(label['color'], pixel)]
            low, high = sorted((luminance(ink), luminance(pixel)))
            ratios.append((high + .05) / (low + .05))
        ratios.sort()
        # Skip the thinnest 5%: the dashed ingress line can cross the box between two digits.
        results.append({'day': label['day'], 'ratio': round(ratios[len(ratios) // 20], 2)})
    return results


def run():
    SHOTS.mkdir(parents=True, exist_ok=True)
    report = {'geometry': [], 'calendar': [], 'axe': [], 'failures': []}
    failures = report['failures']
    try:
        with serve() as url, sync_playwright() as playwright:
            browser = launch(playwright)
            for theme in ('light', 'dark'):
                for width in WIDTHS:
                    context, page, errors = open_app(browser, url, theme=theme, journal=JOURNAL,
                                                     width=width, height=900)
                    page.add_script_tag(path=str(AXE))
                    reference = None
                    for screen in SCREENS:
                        label = f'{theme}-{width}-{screen}'
                        reset(page)
                        open_screen(page, screen)
                        settle(page)
                        geometry = page.evaluate(GEOMETRY)
                        reference = reference or geometry['main']
                        report['geometry'].append({'case': label, **geometry})
                        failures += [f'{label}: {message}' for message in geometry_failures(geometry, reference)]
                        page.screenshot(path=str(SHOTS / (label + '.png')), animations='disabled')
                        if width in AXE_WIDTHS:
                            violations = axe_violations(page)
                            report['axe'].append({'case': label, 'violations': violations})
                            failures += [f"{label}: axe {item['id']} {item['nodes']}" for item in violations]
                        if screen == 'calendar':
                            contrast = calendar_contrast(page)
                            report['calendar'].append({'case': label, 'labels': contrast})
                            if len(contrast) < 28:
                                failures.append(f'{label}: only {len(contrast)} calendar labels sampled')
                            failures += [f'{label}: calendar contrast {item}' for item in contrast
                                         if item['ratio'] < 4.5]
                    failures += [f'{theme}-{width} JavaScript: {error}' for error in errors]
                    context.close()
            browser.close()
    except Exception as error:
        failures.append(str(error))
    finally:
        expected = 2 * len(WIDTHS) * len(SCREENS)
        if len(report['geometry']) != expected:
            failures.append(f"Incomplete run: {len(report['geometry'])}/{expected} states")
        (ART / 'ui-referential.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    if failures:
        raise AssertionError('\n'.join(failures))
    print(f"Reference contract: {len(report['geometry'])} states, {len(report['axe'])} axe runs, "
          f"{sum(len(item['labels']) for item in report['calendar'])} calendar labels passed")


if __name__ == '__main__':
    run()
