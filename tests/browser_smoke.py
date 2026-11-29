"""Exercise the exported app in desktop and touch Chromium contexts."""
from playwright.sync_api import sync_playwright, expect
from pathlib import Path
import os, json
base = os.environ.get('WORKSHOP_TEST_URL', 'http://127.0.0.1:4173/lora-training-prompt-workshop/')
out = Path(__file__).resolve().parents[1] / 'docs/screenshots'
out.mkdir(exist_ok=True)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH', '/usr/bin/chromium'), args=['--no-sandbox', '--disable-dev-shm-usage'])
    for mobile in [False, True]:
        ctx = b.new_context(viewport={'width': 390 if mobile else 1440, 'height': 844 if mobile else 1000}, has_touch=mobile, is_mobile=mobile, permissions=['clipboard-read', 'clipboard-write'])
        page = ctx.new_page()
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.goto(base)
        page.wait_for_load_state('networkidle')

        def btn(name):
            return page.get_by_role('button', name=name, exact=True)

        def click(el):
            el.tap() if mobile else el.click()

        def room(name):
            click(page.locator('.room-nav').get_by_role('button', name=name, exact=True))

        def checkwidth():
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'), page.title()

        def shot(name):
            page.screenshot(path=str(out / (('mobile' if mobile else 'desktop') + '-' + name + '.png')))
        checkwidth()
        assert page.locator('img').first.evaluate('i=>i.complete && i.naturalWidth>0')
        shot('home')
        click(btn('初心者モードで始める\u3000→'))
        click(btn('画風・絵柄'))
        click(btn('次へ\u3000→'))
        click(btn('次へ\u3000→'))
        click(btn('少数精鋭\u300010〜15枚'))
        click(btn('次へ\u3000→'))
        page.get_by_label('共通のベースプロンプト').fill('fine ink, (原文:1.2)')
        room('詳細設計モード')
        room('初心者モード')
        expect(page.get_by_label('共通のベースプロンプト')).to_have_value('fine ink, (原文:1.2)')
        click(btn('次へ\u3000→'))
        page.locator('summary').filter(has_text='前髪').first.click()
        chip = btn('流し前髪')
        click(chip)
        expect(chip).to_have_attribute('aria-pressed', 'false')
        click(chip)
        expect(chip).to_have_attribute('aria-pressed', 'true')
        checkwidth()
        click(btn('次へ\u3000→'))
        click(btn('学習画像セットを生成'))
        click(btn('プロンプトを見る →'))
        expect(page.locator('.prompt-card')).to_have_count(12)
        card = page.locator('.prompt-card').first
        click(card.get_by_role('button', name='プロンプトをコピー', exact=True))
        assert page.evaluate('navigator.clipboard.readText()') == card.locator('.prompt-block code').inner_text()
        click(card.get_by_role('button', name='カードを固定'))
        expect(card.get_by_role('button', name='配分を保って差し替え')).to_be_disabled()
        click(card.get_by_role('button', name='採用', exact=True))
        checkwidth()
        card.evaluate("el=>el.scrollIntoView({block:'center',behavior:'instant'})")
        copy_button = card.get_by_role('button', name='プロンプトをコピー', exact=True)
        assert copy_button.evaluate('b=>{const r=b.getBoundingClientRect();return b.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))}')
        expect(page.locator('.toast.show')).to_have_count(0)
        shot('cards')
        card.locator('summary').filter(has_text='画像の設計と生成結果').click()
        field = card.locator('.review-field').filter(has=page.get_by_text('前髪', exact=True))
        expect(field.get_by_role('combobox', name='実際', exact=True)).to_have_value('')
        field.get_by_role('combobox', name='実際', exact=True).select_option(label='薄い前髪')
        card.locator('input[type=file]').set_input_files(str(out.parents[1] / 'public/sketchbook.webp'))
        expect(card.locator('.photo-input img')).to_be_visible()
        click(btn('採用診断'))
        expect(page.get_by_text('採用画像の未確認属性', exact=False)).to_be_visible()
        checkwidth()
        room('LoRA検証室')
        click(btn('比較セットを追加'))
        expect(page.locator('.run-title')).to_have_count(6)
        room('制作記録')
        page.get_by_label('LoRA名', exact=True).fill('テスト原本')
        click(btn('画像セットごと複製'))
        expect(page.get_by_label('LoRA名', exact=True)).to_have_value('テスト原本 のコピー')
        page.locator('.studio-pane select').first.select_option(label='テスト原本')
        page.reload()
        room('制作記録')
        expect(page.get_by_label('LoRA名', exact=True)).to_have_value('テスト原本')
        with page.expect_download() as downloaded:
            click(btn('JSON保存'))
        payload = json.loads(Path(downloaded.value.path()).read_text())
        assert payload['plan'][0]['actual'] == {'bangs': 'bangs/wispy'} and payload['plan'][0]['photoId']
        raw = json.dumps(payload, ensure_ascii=False)
        page.locator('.app-header input[type=file]').set_input_files({'name': 'roundtrip.json', 'mimeType': 'application/json', 'buffer': raw.encode()})
        click(btn('新規に読込'))
        room('詳細設計モード')
        page.locator('.step-nav button').nth(6).click()
        imported = page.locator('.prompt-card').first
        imported.locator('summary').filter(has_text='画像の設計と生成結果').click()
        expect(imported.locator('.photo-input img')).to_be_visible()
        page.locator('.app-header input[type=file]').set_input_files({'name': 'bad.json', 'mimeType': 'application/json', 'buffer': b'{'})
        expect(page.locator('.global-error').get_by_role('alert')).to_contain_text('JSON')
        assert not errors, errors
        print('OK', mobile, flush=True)
        ctx.close()
