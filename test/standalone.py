"""Exercise the Home Screen app after shutting the actual HTTP server down."""
import os
import subprocess
import sys
import tempfile
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def exercise(p, engine, folder):
    opts = {}
    if engine == 'chromium' and os.environ.get('CHROMIUM'):
        opts['executable_path'] = os.environ['CHROMIUM']
    browser = getattr(p, engine).launch(**opts)
    env = {**os.environ, 'PORT':'0', 'HOST':'127.0.0.1', 'ROBIN_DB':str(Path(folder) / 'test.sqlite')}
    server = subprocess.Popen(['node','server/index.js'], cwd=ROOT, env=env, text=True, stdout=subprocess.PIPE)
    try:
        base = server.stdout.readline().split()[-1]
        url = base + '/standalone/'
        context = browser.new_context(viewport={'width':390,'height':844}, has_touch=True)
        requests = []
        errors = []
        context.on('request', lambda r: requests.append(r.url))
        context.on('page', lambda pg: pg.on('pageerror', lambda e: errors.append(e.message)))
        page = context.new_page()
        page.goto(url)
        q = page.locator
        expect(q('.device-status')).to_have_text('Ready offline', timeout=15000)
        expect(q('[data-act="account"]')).to_have_count(0)
        expect(q('.step')).to_have_count(40)
        assert page.evaluate('localStorage.getItem("robin.v1.guest")') is None
        for width in [320, 390, 768, 1024, 1366, 390]:
            page.set_viewport_size({'width':width, 'height':844})
            expect(q('.desk .side')).to_have_count(int(width > 760))
            assert page.evaluate('document.body.scrollWidth<=innerWidth'), width
        q('[data-act="step:0:0"]').tap()
        q('.editor input[name=v0]').fill('1967')
        q('.editor [type=submit]').tap()
        expect(q('[data-act="step:0:0"]')).to_contain_text('Accessory 1967')
        page.close()
        server.terminate()
        server.wait()
        # Playwright WebKit's offline switch can reject navigations before
        # consulting the service worker. The origin is already unreachable.
        if engine != 'webkit':
            context.set_offline(True)
        page = context.new_page()
        q = page.locator
        page.goto(url)
        expect(q('.device-status')).to_have_text('Ready offline')
        expect(q('[data-act="step:0:0"]')).to_contain_text('Accessory 1967')
        q('[data-act="step:1:0"]').tap()
        q('.editor input[name=v0]').fill('1981')
        q('.editor [type=submit]').tap()
        expect(q('[data-act="step:1:0"]')).to_contain_text('Signal 1981')
        page.reload()
        expect(q('[data-act="step:1:0"]')).to_contain_text('Signal 1981')
        q('[data-act="save"]').tap()
        with page.expect_download(timeout=8000) as info:
            q('#modal [type=submit]').tap()
        raw = info.value.path().read_text()
        assert '1967' in raw and '1981' in raw
        assert all(r.startswith(url) or r.startswith('blob:') for r in requests), requests
        assert not errors, errors
        print(engine, 'offline launch, editing, reload, file export and storage isolation passed', flush=True)
    finally:
        if server.poll() is None:
            server.terminate()
            server.wait()
        browser.close()


if __name__ == '__main__':
    with sync_playwright() as p, tempfile.TemporaryDirectory() as folder:
        for engine in sys.argv[1:] or ['chromium', 'webkit', 'firefox']:
            exercise(p, engine, folder)
