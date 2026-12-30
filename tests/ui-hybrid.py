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
    page.click("#settingsButton")
    page.click("[data-settings-section=appearance]")
    original = page.evaluate("localStorage.getItem('astra-public-v1')")
    page.click("[data-hybrid]")
    page.wait_for_selector("#gear")
    for view in ["cal", "explore", "jour", "journal", "theme"]:
        page.click(f'[data-do="go:{view}"]')
        page.wait_for_selector("main article." + view)
        assert page.evaluate("document.body.scrollWidth <= innerWidth")
        if view == "journal":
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
    if known is None:
        page.click('[data-do="classic"]')
        page.wait_for_selector("#settingsButton")
    else:
        page.keyboard.press("Escape")
        page.click('[data-do="profile"]')
        page.wait_for_selector("#birthForm")
    assert page.evaluate("localStorage.getItem('astra-public-v1')") == original
    assert "Hybrid" in page.evaluate("localStorage.getItem('astra-hybrid-journal-v1')")
    assert not errors, errors
    page.close()
    print("PASS", width, known)


with sync_playwright() as playwright:
    browser = playwright.chromium.launch(executable_path=os.getenv("CHROMIUM_PATH"))
    for size, time_known in [(320, None), (360, False), (393, True)]:
        check(browser, size, time_known)
    browser.close()
