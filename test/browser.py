"""Optional end-to-end check. Uses a temporary database and a fresh browser."""
import os
import sys
import secrets
import subprocess
import tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]


def exercise(p, engine, url):
    opts = {}
    if engine == 'chromium' and os.environ.get('CHROMIUM'):
        opts['executable_path'] = os.environ['CHROMIUM']
    br = getattr(p, engine).launch(**opts)
    page = br.new_page(viewport={'width': 1366, 'height': 820})
    page.set_default_timeout(5000)
    errors = []
    page.on('pageerror', lambda error: errors.append(error.message))
    page.goto(url)
    q = page.locator

    def click(act, root=''):
        q(f'{root} [data-act="{act}"]:visible').first.click()

    def submit():
        q('#modal [type=submit]').click()

    def fill(name, value):
        q(f'#modal [name="{name}"]').fill(value)

    def apply():
        q('.editor:visible [type=submit]').click()

    def choose(cmd):
        q('.editor:visible [name=command]').select_option(cmd)

    def value(i, text):
        q(f'.editor:visible [name=v{i}]').fill(text)

    def expect_step(i, text):
        expect(q(f'.active [data-act="step:0:{i-1}"]')).to_contain_text(text)

    def check_width():
        width = page.viewport_size['width']
        # Wait for matchMedia to move the index and editor when resizing.
        expect(q('.desk > .index')).to_have_count(int(width > 975))
        expect(q('.desk > .side')).to_have_count(int(width > 760))
        assert page.evaluate("document.body.scrollWidth<=innerWidth"), "Horizontal overflow"
        expect(q('.desk .pane:visible')).to_have_count(2)
        left, right = q('.desk .pane').evaluate_all(
            'panels => panels.map(panel => panel.getBoundingClientRect().toJSON())'
        )
        assert left['right'] <= right['left'] and left['top'] == right['top'], (width, left, right)
        assert abs(left['width'] - right['width']) < 1

    expect(q('[data-act=compare]')).to_have_count(0)
    expect(q('.pane').first).to_have_attribute('aria-label', 'Input 1 low')
    expect(q('.pane').last).to_have_attribute('aria-label', 'Input 1 high')
    for panel in q('.pane').all():
        expect(panel.locator('.step')).to_have_count(20)
    expect(q('.index-body .index-row')).to_have_count(50)
    expect(q('#status')).to_contain_text('Saved locally')
    check_width()
    # At 1366 × 820 the original input and editor widths were 562 and 374 px.
    assert abs(q('.pane').first.bounding_box()['width'] - 281) < 1
    assert abs(q('.editor').bounding_box()['width'] - 299) < 1
    assert abs(q('.index-body .index-row').first.bounding_box()['height'] - 33) < 0.1
    assert abs(q('.step').first.bounding_box()['height'] - 37.5) < 0.1

    def row(panel, number):
        return q(f'[data-act="step:{panel}:{number - 1}"]')

    def cancel():
        q('#modal .modal-actions').get_by_role('button', name='Cancel').click()

    row(0, 3).click()
    row(0, 3).click(modifiers=['Shift'])
    expect(q('.step.selected')).to_have_count(1)
    page.keyboard.press('Control+c')
    expect(q('#toast.show')).to_have_text('1 Row copied to the Clipboard')
    row(0, 1).click(modifiers=['Shift'])
    expect(q('.step.selected')).to_have_count(3)
    expect(row(0, 2)).to_have_attribute('aria-pressed', 'true')
    page.keyboard.press('Control+x')
    expect(q('#modal .modal-content')).to_have_text(
        'The selected rows will be moved to the Clipboard and replaced with "No Operation"'
    )
    cancel()
    expect_step(1, 'Accessory 101')
    expect(q('.step.selected')).to_have_count(3)
    # Cancelling cut must leave the previous one-row clipboard untouched.
    page.keyboard.press('Control+v')
    expect(q('#modal')).to_contain_text('This will overwrite 1 row of data')
    cancel()
    page.keyboard.press('Control+c')
    expect(q('#toast.show')).to_have_text('3 Rows copied to the Clipboard')
    row(1, 19).click()
    expect(q('.step.selected')).to_have_count(1)
    page.keyboard.press('Control+v')
    expect(q('#modal')).to_contain_text(
        'This will overwrite 3 rows of data. If there are not enough rows the data will be truncated'
    )
    expect(q('#modal')).to_contain_text('Only 2 of 3 rows')
    cancel()
    expect(row(1, 19)).to_contain_text('No operation')
    page.keyboard.press('Control+v')
    expect(q('#modal [type=submit]')).to_have_text('Proceed')
    submit()
    expect(row(1, 19)).to_contain_text('Accessory 101')
    expect(row(1, 20)).to_contain_text('Accessory 102')
    page.keyboard.press('Control+z')
    expect(row(1, 19)).to_contain_text('No operation')
    expect(row(1, 20)).to_contain_text('No operation')
    row(0, 1).click()
    page.keyboard.press('Shift+ArrowDown')
    page.keyboard.press('Control+x')
    submit()
    expect(q('#toast.show')).to_have_text('2 Rows copied to the Clipboard')
    expect_step(1, 'No operation')
    expect_step(2, 'No operation')
    expect_step(3, 'Delay')
    row(1, 1).click()
    page.keyboard.press('Control+v')
    submit()
    expect(row(1, 1)).to_contain_text('Accessory 101')
    expect(row(1, 2)).to_contain_text('Accessory 102')
    page.reload()
    expect(row(1, 1)).to_contain_text('Accessory 101')
    expect(row(0, 2)).to_contain_text('No operation')
    # Restore the example before checking independent edits and backups.
    click('file')
    click('example')
    submit()
    expect_step(1, 'Accessory 101')
    print(engine, 'row selection, clipboard, confirmation, undo and truncation passed', flush=True)

    click('step:1:0')
    click('load:2:high')
    expect(q('.pane.active')).to_have_attribute('aria-label', 'Input 2 high')
    choose('macro')
    value(0, '155')
    apply()
    expect(q('[data-act="step:1:0"]')).to_contain_text('Macro 155')
    expect(q('[data-act="step:0:0"]')).to_contain_text('Accessory 101')
    page.reload()
    expect(q('.pane.active')).to_have_attribute('aria-label', 'Input 2 high')
    expect(q('.pane').first).to_have_attribute('aria-label', 'Input 1 low')
    expect(q('[data-act="step:1:0"]')).to_contain_text('Macro 155')
    click('load:1:high')
    q('.step').first.click()
    page.keyboard.press('End')
    expect(q('.step-id')).to_contain_text('20')
    page.keyboard.press('Home')
    page.keyboard.press('Enter')
    expect(q('.editor select[name=command]')).to_be_focused()
    value(0, '2045')
    apply()
    expect(q('.editor .error')).to_contain_text('2044')
    expect_step(1, 'Accessory 101')
    value(0, '2044')
    q('.turnouts label').last.click()
    apply()
    expect_step(1, 'Accessory 2044')
    expect(q('.step-id')).to_contain_text('02')
    click('mirror')
    click('level:0:high')
    expect_step(1, 'Normal')
    expect_step(1, 'Accessory 2044')
    click('level:0:low')
    click('insert:0')
    expect_step(1, 'No operation')
    click('delete:0')
    expect_step(1, 'Accessory 2044')
    click('duplicate:0')
    expect_step(2, 'Accessory 2044')
    click('undo')
    expect_step(2, 'Accessory 102')
    click('step:0:1')
    choose('locoCV')
    value(0, '999')
    value(1, '231')
    apply()
    expect_step(2, 'Ops CV number')
    expect_step(3, '231')
    expect(q('.step-id')).to_contain_text('04')
    click('step:0:19')
    choose('locoCV')
    apply()
    expect(q('.editor .error')).to_contain_text('two steps')
    choose('loco')
    value(0, '0127')
    apply()
    expect_step(20, 'Locomotive 0127')
    page.reload()
    expect_step(20, 'Locomotive 0127')
    click('notes:1:0')
    fill('title', 'Up main <test>')
    fill('comments', 'Yard & engine road')
    submit()
    expect(q('.input-title').first).to_contain_text('Up main <test>')
    click('mode:0')
    q('#modal [name=mode]').nth(2).check()
    submit()
    click('actions:0')
    click('copy', '#modal')
    fill('target', '50')
    submit()
    submit()
    click('choose:1')
    fill('n', '50')
    q('#modal [name=level]').select_option('High')
    submit()
    expect(q('.pane').last.locator('.input-title')).to_contain_text('Up main <test>')
    expect(q('.pane').last.locator('.mode')).to_contain_text('Mode 2')
    expect(q('.pane').first).to_have_attribute('aria-label', 'Input 1 low')
    click('actions:0')
    click('clear', '#modal')
    submit()
    submit()
    expect_step(1, 'End')
    click('undo')
    expect_step(1, 'Accessory 2044')
    click('nav:config')
    click('config:interrupt')
    fill('input', '42')
    submit()
    expect(q('#modal .error')).to_contain_text('interrupt')
    fill('input', '11')
    submit()
    click('nav:start')
    click('config:startMode')
    q('#modal [name=value]').select_option('1')
    submit()
    click('entry:42')
    q('#modal [name=entry]').select_option('5')
    submit()
    expect(q('[data-act="entry:42"]')).to_contain_text('Output runs High')
    click('nav:edit')

    click('save')
    fill('password', 'test-file-password')
    with page.expect_download() as info:
        submit()
    path = info.value.path()
    assert 'Station approach' not in path.read_text()
    click('file')
    click('new')
    fill('name', 'Another railway')
    submit()
    expect_step(1, 'End')
    click('open')
    q('#modal [name=file]').set_input_files(path)
    fill('password', 'wrong')
    submit()
    expect(q('#modal .error')).to_contain_text('password')
    fill('password', 'test-file-password')
    submit()
    expect(q('#modal h2')).to_contain_text('Replace')
    submit()
    expect_step(1, 'Accessory 2044')
    print(engine, 'guest edits and file recovery passed', flush=True)

    login = secrets.token_hex(8)
    click('account')
    click('signup')
    fill('login', login)
    fill('password', 'test-only-password')
    q('#modal [name=copy]').check()
    submit()
    expect(q('#status')).to_contain_text('Saved to account')
    click('account')
    click('profile')
    fill('name', 'Test account')
    submit()
    click('step:0:2')
    choose('speed')
    q('.editor [name=v2][value="28"] + span').click()
    value(0, '29')
    apply()
    expect(q('.editor .error')).to_contain_text('28')
    value(0, '18')
    apply()
    expect(q('#status')).to_contain_text('Saved to account')
    click('account')
    click('logout')
    expect(q('#status')).to_contain_text('Saved locally')
    click('account')
    fill('login', login)
    fill('password', 'test-only-password')
    submit()
    expect_step(2, 'Speed 18 of 28')
    click('account')
    click('profile')
    expect(q('#modal [name=name]')).to_have_value('Test account')
    click('close', '#modal')

    page.set_viewport_size({'width':390,'height':844})
    check_width()
    available = q('#workspace').bounding_box()['width']
    assert abs(q('.pane').first.bounding_box()['width'] - available / 2) < 1
    assert abs(q('.step').first.bounding_box()['height'] - 35.25) < 0.1
    click('actions:0')
    click('selectRows', '#modal')
    fill('first', '2')
    fill('last', '5')
    submit()
    expect(q('.step.selected')).to_have_count(4)
    click('copyRows')
    expect(q('#toast.show')).to_have_text('4 Rows copied to the Clipboard')
    click('pasteRows')
    expect(q('#modal')).to_contain_text('This will overwrite 4 rows')
    cancel()
    click('index')
    assert abs(q('.index-body .index-row').first.bounding_box()['height'] - 35.25) < 0.1
    q('#modal input[type=search]').fill('50')
    click('load:50:high', '#modal')
    click('step:0:0')
    choose('add')
    assert abs(q('.mobile-editor').bounding_box()['width'] - 312) < 1
    value(0, '15')
    value(1, '-15')
    apply()
    expect_step(1, 'Add -15 to register 15')
    expect(q('#status')).to_contain_text('Saved to account')
    for size in [320, 375, 760, 768, 980, 1024, 1440]:
        page.set_viewport_size({'width':size,'height':812})
        check_width()
    click('account')
    click('remove')
    fill('password', 'test-only-password')
    submit()
    expect(q('#status')).to_contain_text('Saved locally')
    assert not errors, errors
    br.close()
    print(engine, 'account and mobile checks passed', flush=True)


if __name__ == '__main__':
    with tempfile.TemporaryDirectory() as folder:
        env = {**os.environ, 'PORT':'0', 'HOST':'127.0.0.1', 'ROBIN_DB':str(Path(folder) / 'test.sqlite')}
        process = subprocess.Popen(['node','server/index.js'], cwd=ROOT, env=env, text=True, stdout=subprocess.PIPE)
        try:
            address = process.stdout.readline().split()[-1]
            with sync_playwright() as playwright:
                for browser in sys.argv[1:] or ['chromium', 'webkit', 'firefox']:
                    exercise(playwright, browser, address)
        finally:
            process.terminate()
            process.wait()
