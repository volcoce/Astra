#!/usr/bin/env python3
"""Behavioural browser suite for the five-tab shell.

Runs the shipped bundles with the real engine and a fixed clock. Every scenario
opens its own context with synthetic data. Pass scenario names to run a subset.
"""
import functools
import json
import os
import re
import sys
import traceback
from pathlib import Path

from playwright.sync_api import sync_playwright

from ui_harness import (JOURNAL, KEY, PROFILE, REPO, STATES, TODAY, UNKNOWN, do, geometry_failures, GEOMETRY,
                        launch, open_app, open_screen, reset, scale_text, serve, settle, stored, tab)

SHOTS = Path(os.environ.get('ASTRA_SCREENSHOT_DIR', REPO / 'tests/artifacts/screenshots'))
REPORT = REPO / 'tests/artifacts/ui-smoke.json'
SCENARIOS = []


def scenario(function):
    SCENARIOS.append(function)
    return function


def dialog_title(page):
    return page.locator('dialog[open] #titre').inner_text()


def drag(page, selector, dx, dy, release=True):
    box = page.locator(selector).bounding_box()
    x, y = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x + dx / 2, y + dy / 2)
    page.mouse.move(x + dx, y + dy)
    if release:
        page.mouse.up()


# --- Navigation -----------------------------------------------------------

@scenario
def five_tabs_are_the_only_primary_navigation(app):
    page = app()
    names = page.locator('nav button').evaluate_all('e=>e.map(x=>x.getAttribute("aria-label"))')
    assert names == ['Mon ciel', 'Calendrier', 'Ce jour', 'Journal', 'Explorer'], names
    assert page.get_attribute('nav', 'aria-label') == 'Navigation principale'
    assert page.title() == 'ASTRA' and page.get_attribute('html', 'lang') == 'fr'
    for view in ('theme', 'cal', 'jour', 'journal', 'explore'):
        page.locator(f'nav [data-do="go:{view}"]').focus()
        page.keyboard.press('Enter')
        page.locator(f'main article.{view}').wait_for()
        assert page.locator('nav [aria-current="page"]').count() == 1
        assert page.evaluate('document.activeElement.dataset.do') == 'go:' + view
        assert page.locator('main h1').count() == 1


@scenario
def android_back_unwinds_one_level_at_a_time(app):
    page = app()
    tab(page, 'explore')
    do(page, 'room:1', 'main')
    page.locator('#gear').click()
    steps = []
    for _ in range(4):
        handled = page.evaluate('window.ASTRA_HANDLE_BACK()')
        steps.append((handled, page.locator('dialog[open]').count(), page.locator('main article').get_attribute('class').split()[0],
                      page.locator('.xgrid').count()))
    assert steps == [(True, 0, 'explore', 0), (True, 0, 'explore', 1), (True, 0, 'jour', 0), (False, 0, 'jour', 0)], steps


# --- Ce jour --------------------------------------------------------------

@scenario
def today_leads_with_the_moon_and_its_next_sign(app):
    page = app()
    assert page.inner_text('.jourTitle') == 'Lune en Taureau'
    assert page.inner_text('.phase') == 'Pleine lune · 98 % éclairée'
    assert page.inner_text('.events').startswith('Ensuite : Gémeaux · 24 novembre à ')
    assert page.locator('.week [aria-pressed="true"]').get_attribute('data-do') == 'day:' + TODAY
    assert page.locator('.week button').count() == 7
    page.screenshot(path=str(SHOTS / 'today-light-393.png'))


@scenario
def today_moves_by_one_civil_day_across_week_and_month(app):
    page = app(now='2026-11-30T12:00:00Z')
    page.keyboard.press('ArrowRight')
    assert 'Mardi 1 décembre' in page.inner_text('.grip')
    page.keyboard.press('ArrowLeft')
    page.keyboard.press('ArrowLeft')
    assert 'Dimanche 29 novembre' in page.inner_text('.grip')
    assert page.inner_text('.skybox h2') == 'Le ciel à midi'
    drag(page, '.phase', -120, 0)
    assert 'Lundi 30 novembre' in page.inner_text('.grip')
    drag(page, '.phase', -25, 0)
    drag(page, '.phase', 80, 80)
    assert 'Lundi 30 novembre' in page.inner_text('.grip'), 'short or diagonal gestures must not navigate'
    page.keyboard.press('ArrowRight')
    do(page, 'go:jour', 'nav')
    assert 'Lundi 30 novembre' in page.inner_text('.grip'), 'the active tab returns to the present'


@scenario
def sky_panel_opens_by_button_keyboard_and_drag(app):
    page = app()
    grip = page.locator('main .grip')
    assert grip.get_attribute('aria-expanded') == 'false'
    assert page.locator('.skybox').evaluate('e=>e.inert'), 'collapsed controls must leave the tab order'
    grip.click()
    assert grip.get_attribute('aria-expanded') == 'true'
    assert page.locator('.skygrid button').count() == 10
    page.screenshot(path=str(SHOTS / 'sky-light-393.png'))
    page.keyboard.press('Escape')
    assert grip.get_attribute('aria-expanded') == 'false'
    drag(page, 'main .grip', 0, 150)
    assert grip.get_attribute('aria-expanded') == 'true'
    drag(page, 'main .grip', 0, -150)
    assert grip.get_attribute('aria-expanded') == 'false'


@scenario
def planet_panel_separates_sky_from_natal_aspects(app):
    page = app()
    open_screen(page, 'planet')
    assert 'Soleil en Sagittaire' in dialog_title(page)
    headings = page.locator('dialog .who').all_inner_texts()
    assert headings == ['● Dans le ciel', '◆ Pour moi'], headings
    summary = page.locator('dialog summary').first
    summary.focus()
    page.keyboard.press('Enter')
    assert summary.evaluate('e=>e.parentElement.open')
    page.keyboard.press('Escape')
    assert page.evaluate('document.activeElement.dataset.do') == 'ciel:0', 'focus returns to the trigger'


@scenario
def exact_times_agree_between_screens(app):
    """One physical instant must not be displayed with two different minutes."""
    page = app()
    differences = []
    for _ in range(12):
        day = re.search(r'· (.+) à (\d+) h (\d+)', page.inner_text('.events')).groups()
        tab(page, 'cal')
        if page.locator('[data-do="lunar:1"][aria-pressed="false"]').count():
            do(page, 'lunar:1', 'main')
        ingress = re.search(r'· (.+) à (\d+) h (\d+)', page.inner_text('.eventLine')).groups()
        # Skip days whose monthly line names an ingress already past at noon.
        if day[0].split()[0] == ingress[0].split()[0] and day[1:] != ingress[1:]:
            differences.append(('Moon ingress', day, ingress))
        do(page, 'go:jour', 'main')
        marks = page.locator('.aspDots i:not(.me):not(.more)').evaluate_all('e=>e.map(x=>x.getAttribute("aria-label"))')
        exact = {re.sub(r' à \d.*', '', label): label.rsplit(' à ', 1)[1] for label in marks}
        page.evaluate('document.activeElement.blur()')
        page.keyboard.press('ArrowDown')
        for index in range(10):
            do(page, f'ciel:{index}', 'main')
            for card in page.locator('dialog .sep').all_inner_texts():
                title = re.sub(r'^\S+ ', '', card.split('\n')[0])
                hour = re.search(r'Exact le .+ à (\d+ h \d+)', card)
                if title in exact and hour and hour[1] != exact[title]:
                    differences.append((title, exact[title], hour[1]))
            page.keyboard.press('Escape')
        page.evaluate('document.activeElement.blur()')
        page.keyboard.press('ArrowRight')
    assert not differences, differences


# --- Calendrier -----------------------------------------------------------

@scenario
def calendar_keeps_whole_weeks_and_names_every_day(app):
    page = app(journal=JOURNAL)
    tab(page, 'cal')
    days = page.locator('.weekline button').evaluate_all('e=>e.map(x=>x.dataset.do.slice(4))')
    assert (len(days), days[0], days[-1]) == (42, '2026-10-26', '2026-12-06')
    assert page.locator('.weekline .outside').count() == 12
    assert page.locator('.weekline .band').count() == 6
    assert page.locator('.weekline [aria-pressed="true"]').count() == 1
    label = page.locator(f'main [data-do="day:{TODAY}"]').get_attribute('aria-label')
    assert label == 'Lundi 23 novembre · Sagittaire · Bien · Note', label
    ingress = page.locator('main [data-do="day:2026-11-22"]').get_attribute('aria-label')
    assert re.search(r'Scorpion vers Sagittaire à 0?8 h 2\d', ingress), ingress
    full = page.locator('main [data-do="day:2026-11-24"]').get_attribute('aria-label')
    assert 'Pleine lune' in full, full
    page.screenshot(path=str(SHOTS / 'calendar-light-393.png'))
    do(page, 'lunar:1', 'main')
    full = page.locator('main [data-do="day:2026-11-24"]').get_attribute('aria-label')
    assert 'À midi en Taureau' in full or 'À midi en Gémeaux' in full, full
    assert 'Taureau vers Gémeaux' in full and 'Pleine lune' in full, full


@scenario
def calendar_navigation_clamps_dates_and_opens_the_day(app):
    page = app(now='2027-01-31T12:00:00Z')
    tab(page, 'cal')
    do(page, 'month:1', 'main')
    assert page.inner_text('main h1') == 'Février 2027'
    assert page.locator('.weekline [aria-pressed="true"]').get_attribute('data-do') == 'day:2027-02-28'
    do(page, 'month:-1', 'main')
    do(page, 'month:-1', 'main')
    assert page.inner_text('main h1') == 'Décembre 2026'
    do(page, 'day:2026-12-24', 'main')
    do(page, 'go:jour', 'main')
    assert 'Jeudi 24 décembre' in page.inner_text('.grip')
    tab(page, 'cal')
    do(page, 'today', 'main')
    assert page.inner_text('main h1') == 'Janvier 2027'


# --- Journal --------------------------------------------------------------

@scenario
def journal_entry_survives_navigation_and_reload(app):
    page = app()
    tab(page, 'journal')
    do(page, 'mood:4', 'main')
    do(page, 'energy:2', 'main')
    page.fill('#note', 'Note <b>synthétique</b>')
    do(page, 'jTags', 'main')
    do(page, 'tag:repos', 'dialog')
    do(page, 'close', 'dialog .between')
    tab(page, 'cal')
    tab(page, 'journal')
    assert page.input_value('#note') == 'Note <b>synthétique</b>'
    page.wait_for_function("key=>JSON.parse(localStorage.getItem(key)).journal['2026-11-23']?.note", arg=KEY)
    page.reload()
    tab(page, 'journal')
    entry = stored(page)['journal'][TODAY]
    assert entry == {'mood': 4, 'shade': None, 'energy': 2, 'note': 'Note <b>synthétique</b>', 'tags': ['repos']} or \
        {k: v for k, v in entry.items() if k != 'shade'} == {'mood': 4, 'energy': 2, 'note': 'Note <b>synthétique</b>', 'tags': ['repos']}, entry
    assert page.locator('main [data-do="mood:4"]').get_attribute('aria-pressed') == 'true'
    assert page.locator('main [data-do="energy:2"]').get_attribute('aria-pressed') == 'true'
    do(page, 'tab:1', 'main')
    assert '<b>synthétique</b>' in page.inner_text('#results') and not page.locator('#results small b').count()
    page.screenshot(path=str(SHOTS / 'journal-history-light-393.png'))


@scenario
def pending_note_is_flushed_when_the_page_is_hidden(app):
    page = app()
    tab(page, 'journal')
    page.fill('#note', 'Before backgrounding')
    page.evaluate("window.dispatchEvent(new PageTransitionEvent('pagehide'))")
    assert stored(page)['journal'][TODAY]['note'] == 'Before backgrounding'


@scenario
def mood_nuances_and_observations_are_editable(app):
    page = app()
    tab(page, 'journal')
    do(page, 'mood:2', 'main')
    do(page, 'nuance', 'main')
    assert 'Quelle nuance' in dialog_title(page)
    do(page, 'shade:1', 'dialog')
    assert stored_after(page)['shade'] == 1
    do(page, 'mirrors', 'main')
    field = page.locator('dialog form input')
    field.fill('25:00')
    field.press('Enter')
    assert page.locator('dialog[open]').count() and not field.evaluate('e=>e.checkValidity()')
    field.fill('1111')
    field.press('Enter')
    assert stored(page)['journal'][TODAY]['mirrors'] == ['11:11']
    do(page, 'mirrors', 'main')
    page.locator('dialog [data-do="removeHour:0"]').click()
    assert not stored(page)['journal'][TODAY].get('mirrors')
    do(page, 'close', 'dialog .between')
    do(page, 'numbers', 'main')
    page.locator('dialog form input').fill('222')
    page.keyboard.press('Enter')
    do(page, 'numbers', 'main')
    do(page, 'addNumber:222', 'dialog')
    assert page.inner_text('dialog output') == '2'
    assert stored(page)['journal'][TODAY]['numbers'] == {'222': 2}


def stored_after(page):
    page.wait_for_function("key=>JSON.parse(localStorage.getItem(key)).journal['2026-11-23']?.shade!=null", arg=KEY)
    return stored(page)['journal'][TODAY]


@scenario
def history_search_filter_and_summary_use_saved_days(app):
    page = app(journal={**JOURNAL, '2026-10-01': {'mood': 5, 'note': 'Été à la mer', 'tags': ['creation']}})
    tab(page, 'journal')
    do(page, 'tab:1', 'main')
    assert page.locator('#results button').count() == 3
    page.fill('#search', 'ete a la')
    assert page.locator('#results button').count() == 1
    page.fill('#search', '')
    do(page, 'jFilter', 'main')
    do(page, 'filter:repos', 'dialog')
    assert page.locator('#results button').evaluate_all('e=>e.map(x=>x.dataset.do)') == ['entry:' + TODAY]
    do(page, 'jFilter', 'main')
    do(page, 'tab:2', 'main')
    assert '2 jours' in page.inner_text('main'), 'the default summary covers 30 days'
    do(page, 'freqPeriod:2', 'main')
    assert '3 jours' in page.inner_text('main')
    do(page, 'tab:1', 'main')
    do(page, 'entry:2026-10-01', 'main')
    assert page.input_value('#note') == 'Été à la mer'


@scenario
def deleting_one_day_keeps_the_others(app):
    page = app(journal=JOURNAL)
    tab(page, 'journal')
    do(page, 'reset', 'main')
    do(page, 'close', 'dialog .between')
    assert TODAY in stored(page)['journal']
    do(page, 'reset', 'main')
    do(page, 'yes', 'dialog')
    assert list(stored(page)['journal']) == ['2026-11-20']


# --- Mon ciel -------------------------------------------------------------

@scenario
def natal_chart_links_wheel_controls_and_panes(app):
    page = app()
    tab(page, 'theme')
    assert page.locator('.trio b').all_inner_texts() == ['Taureau', 'Gémeaux', 'Balance']
    title = page.locator('main .head h3')
    assert title.inner_text().startswith('Soleil en Taureau')
    do(page, 'trio:2', 'main')
    assert title.inner_text() == 'Ascendant en Balance'
    page.locator('main [data-do=wheel]').focus()
    page.keyboard.press('Enter')
    assert title.inner_text().startswith('Maison II'), title.inner_text()
    assert page.evaluate('document.activeElement.dataset.do') == 'wheel'
    page.screenshot(path=str(SHOTS / 'natal-light-393.png'))
    do(page, 'pane:1', 'main')
    assert '10 astres · Sans pondération' in page.inner_text('main')
    page.locator('main .token').first.click()
    assert page.locator('main [data-do="pane:0"]').get_attribute('aria-pressed') == 'true'
    do(page, 'pane:2', 'main')
    assert 'Orbe' in page.inner_text('main .head')


@scenario
def unknown_birth_time_never_invents_angles(app):
    page = app(profile=UNKNOWN)
    tab(page, 'theme')
    body = page.inner_text('main')
    assert 'Heure inconnue. Positions calculées à midi, sans Ascendant ni maisons.' in body
    assert not page.locator('main [data-do=wheel], main .trio').count()
    assert 'Maison ' not in body
    reset(page)
    open_screen(page, 'planet')
    assert 'Lune natale et maisons exclues' in page.inner_text('dialog')


@scenario
def unknown_birth_time_works_when_midnight_is_skipped_or_repeated(app):
    """Some zones change clocks at midnight, so 00:00 may not exist or may be ambiguous."""
    for day, zone in (('2017-10-15', 'America/Sao_Paulo'), ('2018-02-17', 'America/Sao_Paulo'),
                      ('2003-10-26', 'America/St_Johns'), ('2026-11-23', 'Europe/Paris')):
        page = app(profile={**UNKNOWN, 'date': day, 'timezone': zone, 'latitude': -23.5, 'longitude': -46.6})
        tab(page, 'theme')
        assert 'Heure inconnue' in page.inner_text('main'), (day, zone)
        do(page, 'move:1', 'main')
        assert 'Lune' in page.inner_text('main .head'), (day, zone)


@scenario
def example_profile_is_labelled_until_birth_data_is_saved(app):
    page = app(profile=None)
    tab(page, 'theme')
    assert 'Profil d’exemple' in page.inner_text('main')
    tab(page, 'explore')
    assert 'Chemin de vie · Exemple' in page.inner_text('main')


@scenario
def polar_latitude_discloses_the_house_fallback(app):
    page = app(profile={**PROFILE, 'latitude': 78.2, 'longitude': 15.6})
    tab(page, 'theme')
    assert 'Latitude polaire · Maisons égales' in page.inner_text('main')


# --- Birth data and settings ---------------------------------------------

@scenario
def birth_form_validates_and_sends_only_the_city(app):
    page = app(profile=None)
    requests = []

    def answer(route):
        requests.append(route.request.url)
        route.fulfill(json={'results': [{'name': 'Test', 'latitude': 48, 'longitude': 2, 'timezone': 'Europe/Paris'}]})
    page.route('**/v1/search**', answer)
    open_screen(page, 'birth')
    page.fill('[name=birth]', '1994-09-25')
    page.fill('[name=clock]', '02:30')
    page.fill('[name=city]', 'Test')
    page.click('#lookup')
    page.click('#places button')
    page.click('#birthForm [type=submit]')
    assert 'ambiguë' in page.inner_text('#birthForm [role=status]')
    assert stored(page)['profile'] is None
    page.select_option('[name=fold]', '1')
    page.click('#birthForm [type=submit]')
    page.locator('dialog[open]').wait_for(state='detached')
    assert stored(page)['profile']['fold'] == 1
    assert len(requests) == 1 and '1994' not in requests[0] and '02' not in requests[0].split('?')[1].replace('%', ''), requests


@scenario
def city_search_failure_keeps_the_form(app):
    page = app(profile=None)
    page.route('**/v1/search**', lambda route: route.abort())
    open_screen(page, 'birth')
    page.fill('[name=birth]', '2000-08-03')
    page.fill('[name=city]', 'Test')
    page.click('#lookup')
    page.get_by_text('Recherche impossible').wait_for()
    assert page.input_value('[name=birth]') == '2000-08-03'


@scenario
def settings_apply_themes_scenes_and_restore_focus(app):
    page = app(theme='light')
    page.locator('#gear').focus()
    page.keyboard.press('Enter')
    page.screenshot(path=str(SHOTS / 'settings-light-393.png'))
    do(page, 'paper:2', 'dialog')
    assert page.locator('#app.night').count() and stored(page)['appearance'] == 'dark'
    assert page.evaluate('document.activeElement.dataset.do') == 'paper:2'
    dark = page.get_attribute('meta[name="theme-color"]', 'content')
    do(page, 'paper:1', 'dialog')
    assert page.get_attribute('meta[name="theme-color"]', 'content') != dark
    do(page, 'paper:0', 'dialog')
    page.emulate_media(color_scheme='dark')
    page.locator('#app.night').wait_for()
    assert page.get_attribute('meta[name="theme-color"]', 'content') == dark
    do(page, 'scene:4', 'dialog')
    assert page.locator('dialog [data-do="scene:4"]').get_attribute('aria-pressed') == 'true'
    page.keyboard.press('Escape')
    assert page.evaluate('document.activeElement.id') == 'gear'
    page.reload()
    assert page.locator('#app.night').count() and stored(page)['appearance'] == 'system'


def engine_drawings(page):
    """Texts and coordinates drawn from the engine: sky times, both calendars and the birth chart."""
    drawn = {}
    # The interface remembers opened panes, so only the second visit is comparable.
    for screen in ('sky', 'planet', 'calendar', 'calendar-moon', 'natal', 'natal-aspects') * 2:
        reset(page)
        open_screen(page, screen)
        settle(page)
        html = page.locator('main').evaluate('e=>e.outerHTML')
        html = re.sub(r'\bwater\d+', 'water', html)  # gradient ids count redraws
        # Only the edge of the lit Moon differs, by about 1e-12 pixel. Everything else must be identical.
        drawn[screen] = re.sub(r'(?<=A)\d+\.\d+(?= (\d+) 0 0 [01] 0 -\1Z)', lambda edge: f'{float(edge[0]):.6f}', html)
    reset(page)
    return drawn


@scenario
def rust_is_the_default_engine_and_the_former_one_stays_available(app):
    page = app()
    engine = lambda: page.evaluate('window.ASTRA_ENGINE.engineId()')
    rust, before, data = engine(), engine_drawings(page), stored(page)
    assert rust.startswith('astra-core')
    page.locator('#gear').click()
    option = page.locator('#engineOption')
    assert option.locator('[data-do="engine:0"]').get_attribute('aria-pressed') == 'true'
    assert 'moins d’un millionième' in option.locator('[role=status]').inner_text()
    option.scroll_into_view_if_needed()
    page.screenshot(path=str(SHOTS / 'settings-rust-engine-393.png'))
    option.locator('[data-do="engine:1"]').click()
    assert page.evaluate('document.activeElement.dataset.do') == 'engine:1'
    page.keyboard.press('Escape')
    assert engine().startswith('astronomy-engine') and engine_drawings(page) == before
    page.reload()
    page.locator('nav [data-do="go:jour"][aria-current="page"]').wait_for()
    assert engine().startswith('astronomy-engine') and engine_drawings(page) == before and stored(page) == data
    page.locator('#gear').click()
    option.locator('[data-do="engine:0"]').click()
    page.reload()
    page.locator('nav [data-do="go:jour"][aria-current="page"]').wait_for()
    assert engine() == rust


@scenario
def missing_or_broken_rust_engine_leaves_the_former_one_running(app):
    page = app()
    engine = lambda: page.evaluate('window.ASTRA_ENGINE.engineId()')
    for answer in ({'status': 404}, {'status': 403}, {'body': 'broken'}):
        page.route('**/astra_core.wasm', functools.partial(lambda reply, route: route.fulfill(**reply), answer))
        page.reload()
        page.locator('nav [data-do="go:jour"][aria-current="page"]').wait_for()
        assert engine().startswith('astronomy-engine')
        page.locator('#gear').click()
        assert 'n’a pas pu être chargé' in page.locator('#engineOption [role=status]').inner_text()
        assert not page.locator('[data-do^="engine:"]').count()
        page.unroute('**/astra_core.wasm')
        # A temporary failure must not decide for the next start.
        page.reload()
        page.locator('nav [data-do="go:jour"][aria-current="page"]').wait_for()
        assert engine().startswith('astra-core')


@scenario
def rust_failure_while_starting_falls_back_once(app):
    page = app()
    page.add_init_script("""addEventListener('DOMContentLoaded', () => {
      const engine = window.ASTRA_ENGINE, chart = engine.natalChart
      engine.natalChart = (...args) => {
        if (engine.engineId().startsWith('astra-core')) throw Error('Calcul Rust indisponible')
        return chart(...args)
      }
    })""")
    page.reload()
    page.locator('nav [data-do="go:jour"][aria-current="page"]').wait_for()
    assert page.evaluate('window.ASTRA_ENGINE.engineId()').startswith('astronomy-engine')
    page.locator('#gear').click()
    assert 'a échoué' in page.locator('#engineOption [role=status]').inner_text()


@scenario
def sky_preview_can_be_stopped(app):
    page = app()
    page.locator('#gear').click()
    do(page, 'sim', 'dialog')
    stop = page.locator('#stopSky')
    assert stop.bounding_box()['height'] >= 48
    stop.click()
    assert not stop.count() and page.evaluate('document.activeElement.id') == 'gear'


# --- Local data -----------------------------------------------------------

@scenario
def full_backup_round_trip_preserves_every_field(app):
    state = {'appearance': 'dark', 'profile': UNKNOWN, 'journal': JOURNAL, 'journalVersion': 2,
             'journalArchive': {TODAY: {'energy': 5}}, 'journalDrafts': {TODAY: {'note': 'Draft'}},
             'calendarEvents': [{'id': 'one', 'title': 'Event', 'start': TODAY, 'end': TODAY}], 'elementPalette': 'classic'}
    page = app(state=state)
    page.on('dialog', lambda dialog: dialog.accept())
    page.locator('#gear').click()
    with page.expect_download() as download:
        do(page, 'backup', 'dialog')
    text = Path(download.value.path()).read_text()
    assert json.loads(text) == {**state, 'format': KEY}
    with page.expect_navigation():
        do(page, 'resetAll', 'dialog')
    page.locator('#gear').wait_for()
    assert page.evaluate('localStorage.length') <= 1 and 'profile' not in (stored(page) or {})
    page.locator('#gear').click()
    with page.expect_file_chooser() as chooser:
        do(page, 'restore', 'dialog')
    with page.expect_navigation():
        chooser.value.set_files({'name': 'astra.json', 'mimeType': 'application/json', 'buffer': text.encode()})
    page.locator('#gear').wait_for()
    assert {k: stored(page)[k] for k in state} == state


@scenario
def android_shell_saves_through_the_system_picker(app):
    page = app(journal=JOURNAL)
    page.evaluate("""()=>{window.sent=[];window.ASTRA_NATIVE_FILES={postMessage:text=>window.sent.push(text)}}""")
    page.locator('#gear').click()
    do(page, 'backup', 'dialog')
    page.keyboard.press('Escape')
    tab(page, 'journal')
    do(page, 'tab:1', 'main')
    do(page, 'export', 'main')
    (backup, notes) = [message.split('\n', 1) for message in page.evaluate('window.sent')]
    assert backup[0] == 'astra.json' and json.loads(backup[1])['journal'] == JOURNAL
    assert notes[0] == 'astra-journal.json' and json.loads(notes[1]) == JOURNAL


@scenario
def outdated_android_webview_reports_that_nothing_was_saved(app):
    page = app(journal=JOURNAL)
    page.evaluate("document.documentElement.classList.add('astra-native-webview')")
    page.locator('#gear').click()
    do(page, 'backup', 'dialog')
    page.get_by_text('Sauvegarde impossible').wait_for()


@scenario
def malformed_files_never_replace_local_data(app):
    page = app(journal=JOURNAL)
    before = stored(page)
    page.on('dialog', lambda dialog: dialog.accept())
    for action, text in (('restore', '{'), ('restore', '{}'), ('import', '[]'),
                         ('restore', json.dumps({'format': KEY, 'journal': {}, 'profile': {}}))):
        reset(page)
        if action == 'restore':
            page.locator('#gear').click()
        else:
            tab(page, 'journal')
            do(page, 'tab:1', 'main')
        with page.expect_file_chooser() as chooser:
            page.locator(f'[data-do="{action}"]').click()
        chooser.value.set_files({'name': 'x.json', 'mimeType': 'application/json', 'buffer': text.encode()})
        page.get_by_text('Import impossible').wait_for()
        assert stored(page) == before, (action, text)


@scenario
def unreadable_storage_is_left_untouched(app):
    page = app(state='{bad')
    tab(page, 'journal')
    page.fill('#note', 'Not saved')
    page.wait_for_timeout(450)
    assert page.evaluate('key=>localStorage.getItem(key)', KEY) == '{bad'
    assert 'Non sauvegardé' in page.inner_text('main')
    page = app(state={'profile': {}, 'journal': JOURNAL, 'journalVersion': 2})
    tab(page, 'journal')
    assert page.input_value('#note') == 'Synthetic note', 'an invalid profile must not hide notes'


@scenario
def full_storage_reports_an_unsaved_journal(app):
    page = app()
    page.evaluate("()=>{Storage.prototype.setItem=()=>{throw new DOMException('full','QuotaExceededError')}}")
    tab(page, 'journal')
    page.fill('#note', 'Too much')
    page.locator('#status', has_text='Journal non sauvegardé').wait_for(state='attached')


@scenario
def erasing_the_journal_requires_confirmation_and_keeps_the_profile(app):
    page = app(journal=JOURNAL)
    answers = [False, True]
    page.on('dialog', lambda dialog: dialog.accept() if answers.pop(0) else dialog.dismiss())
    tab(page, 'journal')
    do(page, 'tab:1', 'main')
    do(page, 'eraseJournal', 'main')
    assert stored(page)['journal'] == JOURNAL
    do(page, 'eraseJournal', 'main')
    assert stored(page)['journal'] == {} and stored(page)['profile'] == PROFILE


# --- Explorer -------------------------------------------------------------

@scenario
def explorer_opens_each_room_and_marks_previews(app):
    page = app()
    tab(page, 'explore')
    page.screenshot(path=str(SHOTS / 'explore-light-393.png'))
    assert page.locator('.xtile').count() == 3
    do(page, 'room:1', 'main')
    assert '12/05/1994 → 31 → 4' in page.inner_text('main')
    for room in (2, 3):
        do(page, 'room', 'main')
        do(page, f'room:{room}', 'main')
        assert 'Module à venir' in page.inner_text('main')


# --- Layout resilience ----------------------------------------------------

@scenario
def enlarged_text_keeps_every_control_readable(app):
    """UI_ARCHITECTURE requires 200% text without overlapping navigation or cut buttons."""
    clipped = """()=>{const root=document.querySelector('dialog[open]')||document.querySelector('#app');
      return [...root.querySelectorAll('button,summary,label,h1,h2,h3,.times div')]
        .filter(e=>e.getClientRects().length&&!e.closest('[inert]')&&!e.matches('.weekline button,.week button,.xtile,.token,.art'))
        .filter(e=>getComputedStyle(e).display!=='inline'&&(e.scrollWidth>e.clientWidth+1||e.scrollHeight>e.clientHeight+3))
        .map(e=>[e.dataset.do||e.className||e.tagName,e.textContent.trim().slice(0,30),e.scrollWidth,e.clientWidth,e.scrollHeight,e.clientHeight])}"""
    failures = []
    for factor in (1.3, 2):
        for screen in ('today', 'calendar', 'journal', 'journal-summary', 'natal', 'explore', 'settings', 'birth'):
            page = app(width=360, height=780, journal=JOURNAL)
            open_screen(page, screen)
            scale_text(page, factor)
            settle(page)
            page.screenshot(path=str(SHOTS / f'text-{factor}-{screen}-360.png'))
            g = page.evaluate(GEOMETRY)
            for key in ('overflow', 'bodyOverflow', 'mainOverflow', 'modalOverflow'):
                if g[key]:
                    failures.append((factor, screen, key, g[key]))
            failures += [(factor, screen, *item) for item in page.evaluate(clipped)]
    assert not failures, '\n'.join(map(str, failures))


@scenario
def system_insets_and_landscape_keep_controls_reachable(app):
    for width, height, top, bottom in ((360, 780, 32, 48), (844, 390, 0, 24)):
        page = app(width=width, height=height)
        page.evaluate("""([top,bottom])=>{const s=document.documentElement.style;
          s.setProperty('--astra-native-inset-top',top+'px');s.setProperty('--astra-native-inset-bottom',bottom+'px')}""",
                      [top, bottom])
        for screen in ('today', 'calendar', 'natal', 'settings'):
            reset(page)
            open_screen(page, screen)
            settle(page)
            assert not geometry_failures(page.evaluate(GEOMETRY)), (width, screen, geometry_failures(page.evaluate(GEOMETRY)))
            buttons = page.locator('nav button').evaluate_all('e=>e.map(x=>x.getBoundingClientRect().bottom)')
            assert max(buttons) <= height - bottom + 1, (width, screen, buttons)
            assert page.locator('#gear').bounding_box()['y'] >= top


@scenario
def every_state_renders_in_both_themes(app):
    for theme in ('light', 'dark'):
        page = app(theme=theme, journal=JOURNAL)
        for screen in (*STATES, 'settings', 'birth'):
            reset(page)
            open_screen(page, screen)
            settle(page)
            failures = geometry_failures(page.evaluate(GEOMETRY))
            assert not failures, (theme, screen, failures)
            if theme == 'dark':
                page.screenshot(path=str(SHOTS / f'{screen}-dark-393.png'))


@scenario
def removal_buttons_share_the_compact_label_size(app):
    page = app(journal=JOURNAL)
    open_screen(page, 'mirror-hours')
    size = page.locator('dialog [data-do="removeHour:0"]').evaluate('e=>getComputedStyle(e).fontSize')
    assert size == '14px', size


def run(names):
    SHOTS.mkdir(parents=True, exist_ok=True)
    selected = [s for s in SCENARIOS if not names or s.__name__ in names]
    assert selected and (not names or len(selected) == len(names)), 'Unknown scenario'
    report, failures = [], []
    with serve() as url, sync_playwright() as playwright:
        browser = launch(playwright)
        for check in selected:
            opened = []

            def app(**options):
                context, page, errors = open_app(browser, url, **options)
                opened.append((context, page, errors))
                return page
            message = ''
            try:
                check(app)
                assert not any(errors for *_, errors in opened), [e for *_, errors in opened for e in errors]
            except Exception:
                message = traceback.format_exc(limit=3)
                failures.append(f'{check.__name__}: {message}')
                if opened:
                    try:
                        opened[-1][1].screenshot(path=str(SHOTS / f'failed-{check.__name__}.png'))
                    except Exception as error:
                        message += f'\nNo failure screenshot: {error}'
            for context, *_ in opened:
                context.close()
            report.append({'scenario': check.__name__, 'passed': not message, 'error': message})
            print(('PASS ' if not message else 'FAIL ') + check.__name__, flush=True)
        browser.close()
    REPORT.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    print(f'UI smoke: {len(selected) - len(failures)}/{len(selected)} scenarios passed')
    if failures:
        raise SystemExit('\n\n'.join(failures))


if __name__ == '__main__':
    run(sys.argv[1:])
