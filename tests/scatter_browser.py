"""Exercise the standalone maker against a Pages-style static export."""
import os
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

base = os.environ.get("WORKSHOP_TEST_URL", "http://127.0.0.1:4173/lora-training-prompt-workshop/")
capture = os.environ.get("SCATTER_SCREENSHOTS")

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_PATH", "/usr/bin/chromium"), args=["--no-sandbox"])
    for mobile in (False, True):
        context = browser.new_context(viewport={"width": 390 if mobile else 1280, "height": 844 if mobile else 900},
                                      has_touch=mobile, is_mobile=mobile, permissions=["clipboard-read", "clipboard-write"])
        page = context.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("response", lambda r: errors.append(f"{r.status} {r.url}") if r.status >= 400 else None)
        page.goto(base+"scatter/")
        def button(name):
            return page.get_by_role("button", name=name, exact=True)
        def press(control):
            control.tap() if mobile else control.click()
        def check_width():
            assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
        def screenshot(name):
            if capture:
                dest = Path(capture)
                dest.mkdir(exist_ok=True, parents=True)
                page.screenshot(path=dest / (("mobile-" if mobile else "desktop-") + name + ".png"))
        def clipboard():
            return page.evaluate("navigator.clipboard.readText()")

        expect(button("12枚を生成")).to_be_enabled()
        check_width()
        screenshot("settings")
        press(button("表情"))
        press(button("服装"))
        press(button("構図"))
        press(button("背景"))
        press(button("背景なしにする"))
        press(button("8枚"))
        press(page.get_by_label("共通プロンプトを使う"))
        base_text = "soft watercolor, (原文:1.2)"
        page.get_by_role("textbox", name="共通プロンプト", exact=True).fill(base_text)
        press(button("8枚を生成"))
        cards = page.locator(".scatter-cards article")
        expect(cards).to_have_count(8)
        assert page.workers, "Expected the distribution worker"
        assert not page.evaluate("Object.keys(localStorage).some(k=>k.startsWith('lora-workshop-v1/'))")
        press(button("差分のみ"))
        first = cards.first
        delta = first.locator("code").inner_text()
        assert base_text not in delta
        press(first.get_by_role("button", name="プロンプトをコピー"))
        assert clipboard() == delta
        press(button("共通＋差分"))
        press(first.get_by_role("button", name="プロンプトをコピー"))
        assert clipboard() == base_text + "\n" + delta
        texts = cards.locator("code").all_inner_texts()
        press(button("全件コピー"))
        assert clipboard() == "\n\n".join(texts)
        press(button("Markdown一覧コピー"))
        assert clipboard().startswith("1. "+base_text) and "\n8. " in clipboard()
        press(page.locator("summary").filter(has_text="よく使う設定"))
        page.get_by_label("プリセット名").fill("いつもの長髪")
        press(button("現在の設定を保存"))
        press(button("6枚"))
        page.reload()
        expect(button("6枚")).to_have_attribute("aria-pressed", "true")
        expect(cards).to_have_count(8)
        assert cards.locator("code").all_inner_texts() == texts
        press(page.locator("summary").filter(has_text="よく使う設定"))
        press(button("いつもの長髪を読込"))
        expect(button("8枚")).to_have_attribute("aria-pressed", "true")
        check_width()
        page.locator("#scatter-result-heading").evaluate("e=>e.scrollIntoView({block:'start',behavior:'instant'})")
        expect(page.locator(".toast.show")).to_have_count(0)
        screenshot("results")
        press(button("新規プロジェクトにして詳細設計へ"))
        expect(page.locator(".prompt-card")).to_have_count(8)
        assert page.locator(".prompt-block code").all_inner_texts() == texts
        press(page.locator(".room-nav").get_by_role("button", name="ホーム", exact=True))
        press(page.get_by_role("link", name="散らしプロンプトメーカー", exact=False))
        expect(cards).to_have_count(8)
        assert not errors, errors
        print("PASS", "mobile touch" if mobile else "desktop", flush=True)
        context.close()
