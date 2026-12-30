"""Run against npm run dev with Playwright and Chromium."""
import os
from playwright.sync_api import sync_playwright

URL = os.getenv("ASTRA_URL", "http://127.0.0.1:4173/")


def check(browser, width, known):
    page = browser.new_page(viewport={"width": width, "height": 800}, reduced_motion="reduce")
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.set_default_timeout(7000)
    page.clock.set_fixed_time("2026-12-30T12:00:00Z")
    page.goto(URL)
    page.evaluate("""known => {
      const profile = known === null ? null : {
        date:'2000-08-03', time:'09:30', timeKnown:known, timezone:'Europe/Paris',
        latitude:48.8566, longitude:2.3522, place:{label:'Ville fictive',name:'Ville fictive',latitude:48.8566,longitude:2.3522,timezone:'Europe/Paris'}
      };
      localStorage.setItem('astra-public-v1', JSON.stringify({
        profile, journal:{'2026-12-30':{mood:3,note:'Original'}}
      }));
    }""", known)
    page.reload()
    assert not page.locator("#settingsButton, [data-do=classic], [data-hybrid]").count()
    assert page.evaluate("window.ASTRA_HANDLE_BACK()") is False
    page.wait_for_selector("#gear")
    for view in ["cal", "explore", "jour", "journal", "theme"]:
        page.click(f'[data-do="go:{view}"]')
        page.wait_for_selector("main article." + view)
        assert page.evaluate("document.body.scrollWidth <= innerWidth")
        if view == "journal":
            assert page.input_value("#note") == "Original"
            page.fill("#note", "Hybrid")
    assert not errors, errors
    body = page.inner_text("main")
    assert ("Profil d’exemple" if known is None else "Ville fictive") in body, body[:150]
    if known is False:
        assert "sans Ascendant ni maisons" in body
        assert not page.locator('[data-do="wheel"]').count()
    page.click("#gear")
    for mode in [1, 2]:
        page.click(f'[data-do="paper:{mode}"]')
        for scene in range(1, 5):
            selector = f'[data-do="scene:{scene}"]'
            page.click(selector)
            assert page.get_attribute(selector, "aria-pressed") == "true"
            assert page.evaluate("document.querySelector('#app').classList.contains('night')") == (mode == 2)
    page.keyboard.press("Escape")
    page.click('[data-do="profile"]')
    page.wait_for_selector("#birthForm")
    assert page.evaluate("document.querySelector('dialog').scrollWidth <= document.querySelector('dialog').clientWidth")
    if known is None:
        page.route("**/v1/search**", lambda route: route.fulfill(json={"results":[{
            "name":"Test","latitude":48,"longitude":2,"timezone":"Europe/Paris"}]}))
        page.fill('[name=birth]', '2000-08-03')
        page.fill('[name=clock]', '09:30')
        page.fill('[name=city]', 'Test')
        page.click('#lookup')
        page.click('#places button')
    else:
        page.fill('[name=birth]', '2000-08-04')
    page.click('#birthForm [type=submit]')
    page.wait_for_selector('dialog', state='hidden')
    page.reload()
    page.wait_for_selector("#gear")
    data = page.evaluate("JSON.parse(localStorage.getItem('astra-public-v1'))")
    assert data["profile"]["date"] == ("2000-08-03" if known is None else "2000-08-04")
    assert data["journalArchive"]["2026-12-30"]["note"] == "Original"
    assert data["journal"]["2026-12-30"]["note"] == "Hybrid"
    assert data["appearance"] == "dark"
    assert page.locator("#app.night").count()
    assert not errors, errors
    page.close()
    print("PASS", width, known)


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
    for size, time_known in [(320, None), (360, False), (393, True)]:
        check(browser, size, time_known)
    browser.close()
