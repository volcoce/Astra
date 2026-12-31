"""Shared Chromium harness for the five-tab shell.

Loads the shipped HTML, CSS and JavaScript bundles over loopback, with the real
astronomical engine, a fixed clock and synthetic profiles. Nothing is mocked
except the remote city search, which each scenario routes explicitly.
"""
import contextlib
import datetime
import functools
import http.server
import os
import threading
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
ROOT = REPO / 'app/src/main/assets'
AXE = REPO / 'node_modules/axe-core/axe.min.js'
KEY = 'astra-public-v1'
TODAY = '2026-11-23'
NOW = datetime.datetime(2026, 11, 23, 12, 0, tzinfo=datetime.timezone.utc)
TARGET = 48
PLACE = {'name': 'Paris', 'label': 'Paris · France', 'latitude': 48.8534,
         'longitude': 2.3488, 'timezone': 'Europe/Paris'}
PROFILE = {'date': '1994-05-12', 'time': '18:40', 'timeKnown': True, 'timezone': 'Europe/Paris',
           'latitude': 48.8534, 'longitude': 2.3488, 'place': PLACE}
UNKNOWN = {**PROFILE, 'time': None, 'timeKnown': False}
JOURNAL = {
    TODAY: {'mood': 4, 'note': 'Synthetic note', 'tags': ['repos'], 'mirrors': ['11:11'],
            'numbers': {'222': 2}, 'energy': 1},
    '2026-11-20': {'mood': 2, 'shade': 1, 'note': 'Earlier synthetic note'},
}


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


@contextlib.contextmanager
def serve():
    handler = functools.partial(QuietHandler, directory=str(ROOT))
    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        yield f'http://127.0.0.1:{server.server_port}/'
    finally:
        server.shutdown()
        server.server_close()


def launch(playwright):
    return playwright.chromium.launch(headless=True, args=['--no-sandbox'],
                                      executable_path=os.getenv('CHROMIUM_PATH'))


def open_app(browser, url, *, theme='light', state=None, profile=PROFILE, journal=None,
             width=393, height=844, now=NOW, timeout=5000, **context_options):
    """Open the app with a stored state. state may be raw text for corruption tests."""
    options = {'color_scheme': theme, 'reduced_motion': 'reduce', **context_options}
    context = browser.new_context(viewport={'width': width, 'height': height}, **options)
    page = context.new_page()
    page.set_default_timeout(timeout)
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.clock.set_fixed_time(now)
    page.goto(url)
    if state is None:
        state = {'appearance': theme, 'profile': profile, 'journal': journal or {}, 'journalVersion': 2}
    page.evaluate("""([key,state])=>{localStorage.clear();
      localStorage.setItem(key,typeof state==='string'?state:JSON.stringify(state))}""", [KEY, state])
    page.reload()
    page.locator('nav [data-do="go:jour"][aria-current="page"]').wait_for()
    return context, page, errors


def stored(page):
    return page.evaluate('key=>JSON.parse(localStorage.getItem(key))', KEY)


def do(page, action, scope=''):
    page.locator(f'{scope} [data-do="{action}"]').click()


def tab(page, view):
    do(page, 'go:' + view, 'nav')
    page.locator(f'main article.{view}').wait_for()
    page.locator(f'nav [data-do="go:{view}"][aria-current="page"]').wait_for()


def reset(page):
    """Return to a settled Ce jour using real controls only."""
    if page.locator('dialog[open]').count():
        do(page, 'close', 'dialog .between')
        page.locator('dialog[open]').wait_for(state='detached')
    tab(page, 'jour')


# Every state reachable from the five tabs. Matrices select a stable subset.
STATES = {
    'today': ('jour',), 'sky': ('jour', 'sky'), 'planet': ('jour', 'sky', 'ciel:0'),
    'daily-numbers': ('jour', 'dailyNum'),
    'calendar': ('cal',), 'calendar-moon': ('cal', 'lunar:1'),
    'journal': ('journal',), 'journal-history': ('journal', 'tab:1'), 'journal-summary': ('journal', 'tab:2'),
    'nuance': ('journal', 'nuance'), 'journal-themes': ('journal', 'jTags'),
    'mirror-hours': ('journal', 'mirrors'), 'recurring-numbers': ('journal', 'numbers'),
    'natal': ('theme',), 'natal-balance': ('theme', 'pane:1'), 'natal-aspects': ('theme', 'pane:2'),
    'explore': ('explore',), 'explore-numerology': ('explore', 'room:1'),
}


def open_screen(page, screen):
    if screen in ('settings', 'birth'):
        page.locator('#gear').click()
        if screen == 'birth':
            do(page, 'profile', 'dialog')
        return
    view, *actions = STATES[screen]
    if page.locator(f'main article.{view}').count() == 0:
        tab(page, view)
    for action in actions:
        scope = 'main .grip' if action == 'sky' else 'main'
        if action == 'sky':
            page.locator(scope).click()
        else:
            do(page, action, scope)


def settle(page):
    page.evaluate('()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))')


def scale_text(page, factor):
    """Mirror WebView text zoom: font sizes and absolute line heights scale, layout does not."""
    page.evaluate("""factor=>{
      const sizes=[...document.querySelectorAll('#app *')].filter(e=>e instanceof HTMLElement).map(e=>{
        const s=getComputedStyle(e);return [e,parseFloat(s.fontSize),parseFloat(s.lineHeight)]});
      for(const [e,font,line] of sizes){
        e.style.fontSize=font*factor+'px';
        if(line)e.style.lineHeight=line*factor+'px';
      }}""", factor)


GEOMETRY = """() => {
  const nav=document.querySelector('nav'),main=document.querySelector('main'),app=document.querySelector('#app');
  const modal=document.querySelector('dialog[open]');
  const bounds=e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height}};
  const visible=e=>e.getClientRects().length&&getComputedStyle(e).visibility==='visible'&&!e.closest('[inert]');
  const name=e=>e.getAttribute('aria-label')||e.dataset.do||e.name||e.textContent.trim().slice(0,40);
  const surface=modal||app;
  return {
    width:innerWidth,height:innerHeight,
    overflow:Math.max(0,document.documentElement.scrollWidth-document.documentElement.clientWidth),
    bodyOverflow:Math.max(0,document.body.scrollWidth-document.documentElement.clientWidth),
    mainOverflow:Math.max(0,main.scrollWidth-main.clientWidth),
    modalOverflow:modal?Math.max(0,modal.scrollWidth-modal.clientWidth):0,
    app:bounds(app),main:bounds(main),nav:bounds(nav),modal:modal?bounds(modal):null,
    tabs:nav.querySelectorAll('button').length,
    current:[...nav.querySelectorAll('[aria-current="page"]')].map(name),
    column:[...main.querySelectorAll('article>*')].filter(visible).map(e=>({classes:e.getAttribute('class'),...bounds(e)})),
    wheel:[...main.querySelectorAll('.wheel')].filter(visible).map(e=>({client:e.clientWidth,scroll:e.scrollWidth,svg:e.querySelector('svg').getBoundingClientRect().width})),
    headings:[...surface.querySelectorAll('h1')].filter(visible).map(e=>e.textContent),
    focusInModal:!modal||modal.contains(document.activeElement),
    dialogs:document.querySelectorAll('dialog[open]').length,
    // A native label extends the hit area of its checkbox.
    targets:[...surface.querySelectorAll('button,input,select,textarea,summary')].filter(visible).map(e=>{
      const box=bounds(e.type==='checkbox'?e.closest('label')||e:e);
      return {label:name(e),action:e.dataset.do||'',columns:e.closest('.week,.weekline')?7:e.closest('.faces')?5:0,...box}})
  };
}"""


def target_failures(geometry):
    """Apply the 48 px contract with its two documented exceptions.

    Seven-day rows and the five-mood row cannot fit 48 px columns at 320 px: their
    cells keep the full height. Balance tokens repeat the planets reachable with the
    48 px arrows of the Positions pane, so the WCAG 2.2 AA minimum of 24 px applies.
    """
    failures = []
    for item in geometry['targets']:
        token = item['action'].startswith('astre:')
        height = 24 if token else TARGET
        width = 24 if token or item['columns'] else TARGET
        if item['width'] < width - .01 or item['height'] < height - .01:
            failures.append(f"undersized target {item['label']}: {item['width']:.1f}×{item['height']:.1f}")
    return failures


def geometry_failures(g, reference=None):
    failures = []

    def check(ok, message):
        if not ok:
            failures.append(message)
    check(g['overflow'] == 0 and g['bodyOverflow'] == 0, 'document/body horizontal overflow')
    check(g['mainOverflow'] == 0, f"main horizontal overflow: {g['mainOverflow']}")
    check(g['modalOverflow'] == 0, f"dialog horizontal overflow: {g['modalOverflow']}")
    check(g['tabs'] == 5 and len(g['current']) == 1, f"navigation state: {g['tabs']} tabs, current {g['current']}")
    check(abs(g['nav']['bottom'] - g['app']['bottom']) <= 1, 'navigation not anchored to the shell')
    check(g['app']['top'] >= -1 and g['app']['bottom'] <= g['height'] + 1, 'shell exceeds the viewport')
    check(g['dialogs'] <= 1, 'overlapping modal dialogs')
    check(g['focusInModal'], 'focus outside open modal')
    if not g['dialogs']:
        check(len(g['headings']) == 1, f"expected one page title: {g['headings']}")
    for item in g['column']:
        check(item['left'] >= g['main']['left'] - 1 and item['right'] <= g['main']['right'] + 1,
              f'panel outside main column: {item}')
    for wheel in g['wheel']:
        check(wheel['scroll'] <= wheel['client'] + 1 and wheel['svg'] <= wheel['client'] + 1, f'wheel overflow: {wheel}')
    if reference:
        check(abs(g['main']['left'] - reference['left']) <= 1 and abs(g['main']['right'] - reference['right']) <= 1,
              'inconsistent main gutters')
    if g['modal']:
        b = g['modal']
        check(b['left'] >= -1 and b['right'] <= g['width'] + 1, 'modal outside horizontal viewport')
        check(b['top'] >= -1 and b['bottom'] <= g['height'] + 1, 'modal outside vertical viewport')
    return failures + target_failures(g)


def axe_violations(page):
    result = page.evaluate("""async()=>await axe.run(document,{runOnly:{type:'tag',
      values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}})""")
    return [{'id': v['id'], 'impact': v['impact'],
             'nodes': [{'target': n['target'], 'summary': n.get('failureSummary')} for n in v['nodes']]}
            for v in result['violations']]
