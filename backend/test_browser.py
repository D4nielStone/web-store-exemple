"""Run explicitly with Playwright installed and a seeded storefront running."""
import os
import unittest

from playwright.sync_api import expect, sync_playwright


class CatalogBrowserTest(unittest.TestCase):
    def setUp(self):
        runtime = sync_playwright().start()
        self.addCleanup(runtime.stop)
        browser = runtime.chromium.launch(executable_path=os.getenv("CHROME_BIN"))
        self.addCleanup(browser.close)
        self.page = browser.new_page()
        self.page.goto(os.getenv("STORE_URL", "http://127.0.0.1:8413"))
        expect(self.page.locator(".book")).to_have_count(4)

    def tab_to(self, selector):
        for _ in range(80):
            if self.page.locator(selector).evaluate_all("(els) => els.includes(document.activeElement)"):
                return
            self.page.keyboard.press("Tab")
        self.fail(f"Could not reach {selector} by keyboard")

    def test_keyboard_flow(self):
        page = self.page
        self.tab_to("#search")
        page.keyboard.type("Moss")
        expect(page.locator(".book")).to_have_count(1)
        self.tab_to(".book")
        page.keyboard.press("Enter")
        expect(page.locator("dialog")).to_be_visible()
        expect(page.locator("#book-title")).to_have_text("The Fern Archive")
        page.keyboard.press("Escape")
        self.tab_to("#search")
        page.keyboard.press("ControlOrMeta+a")
        page.keyboard.type("Horizon")
        expect(page.locator(".book h3")).to_have_text("The Quiet Horizon")
        page.keyboard.press("ControlOrMeta+a")
        page.keyboard.type("zzzz")
        self.tab_to(".empty button")
        page.keyboard.press("Enter")
        expect(page.locator("#search")).to_be_focused()
        self.tab_to('[data-genre="Fiction"]')
        page.keyboard.press("Enter")
        expect(page.locator(".book")).to_have_count(2)
        self.tab_to('[data-genre=""]')
        page.keyboard.press("Enter")
        self.tab_to("#next")
        page.keyboard.press("Enter")
        expect(page.locator("#page-label")).to_have_text("Page 2 of 2")
        expect(page.locator(".book").first).to_be_focused()
        page.keyboard.press("Enter")
        expect(page.locator("dialog")).to_be_visible()

    def test_country_language_and_reload(self):
        page = self.page
        for lang in ["pt-BR", "en"]:
            for country in ["BR", "US"]:
                page.select_option("#language", lang)
                page.select_option("#country", country)
                title = "Uma Estação de Brasas" if lang == "pt-BR" else "A Season of Ember"
                expected = page.evaluate("""([lang, country]) => new Intl.NumberFormat(lang, {
                  style:'currency', currency:country==='BR'?'BRL':'USD'
                }).format(country==='BR'?19.90:4.99)""", [lang, country])
                link = page.locator('a[href="#book/ember"]')
                expect(link.locator("h3")).to_have_text(title)
                expect(link.locator(".price")).to_have_text(expected)
                expect(page.locator('[data-genre="Nonfiction"]')).to_have_count(int(country == "US"))
                expect(page.locator("#featured")).to_have_text("O Horizonte Silencioso" if lang == "pt-BR" else "The Quiet Horizon")
                link.click()
                expect(page.locator("#detail-body strong")).to_have_text(expected)
                page.keyboard.press("Escape")
        page.select_option("#language","pt-BR")
        page.evaluate("""() => {const menu=document.querySelector('#country');
            for(const v of ['BR','US','BR']) {menu.value=v; menu.dispatchEvent(new Event('change'));}}""")
        expect(page.locator("#status")).to_contain_text("5 livros encontrados")
        page.reload()
        expect(page.locator("#country")).to_have_value("BR")
        expect(page.locator("html")).to_have_attribute("lang","pt-BR")
        expect(page.locator("#status")).to_contain_text("5 livros encontrados")
        page.goto(page.url.split("#")[0]+"#book/hours")
        expect(page.locator("#book-title")).to_have_text("Este livro não está disponível no país selecionado.")
