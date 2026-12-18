"""Run against an isolated in-memory database with synthetic staff only."""
import os
import secrets
import subprocess
from playwright.sync_api import sync_playwright, expect

origin = 'http://127.0.0.1:4293'
password = secrets.token_hex(16)
errors = []


def login(browser, role):
    page = browser.new_context(viewport={'width': 1440, 'height': 900}).new_page()
    page.on('pageerror', lambda exc: errors.append(str(exc)))
    page.set_default_timeout(5000)
    page.goto(origin)
    page.select_option('[name=role]', role)
    page.fill('input', password)
    page.click('form .primary')
    page.wait_for_selector('.fin-select' if role == 'accountant' else 'nav')
    return page


def click(page, name):
    page.get_by_role('button', name=name, exact=True).click()


def layouts(p):
    for width, height in [(1920,1080),(1440,900),(1366,768),(820,1024)]:
        p.set_viewport_size(dict(width=width,height=height))
        for lang in ['en','ar']:
            if width < 1101:
                p.click('header button:first-child')
            if p.locator('html').get_attribute('lang') != lang:
                p.click('.bottom button:first-child')
            expect(p.locator('html')).to_have_attribute('lang',lang)
            sizes = []
            for theme in ['light','dark']:
                if p.locator('html').get_attribute('data-theme') != theme:
                    p.click('.bottom button:nth-child(2)')
                expect(p.locator('html')).to_have_attribute('data-theme',theme)
                p.evaluate('document.fonts.ready')
                sizes.append(p.eval_on_selector_all('nav, aside, main', 'els=>els.map(e=>[e.offsetWidth,e.offsetHeight])'))
                assert p.evaluate('document.documentElement.scrollWidth <= innerWidth')
                if width>1100:
                    assert all(w>0 and h>0 for w,h in sizes[-1])
                else:
                    assert sizes[-1][0][0]>0 and sizes[-1][1][0]==0
            assert sizes[0]==sizes[1], sizes
            if width<1101:
                p.locator('.shade').click(position={'x':400,'y':300})
                p.click('header button:last-child')
                p.click('[data-key=appointments]')
                expect(p.locator('aside')).to_be_hidden()
    print('16 shell layouts passed', flush=True)


def journey(browser):
    manager = login(browser,'manager')
    # Extend a synthetic shift for runs after normal clinic hours.
    board = manager.request.get(origin+'/api/board').json()
    resp = manager.request.post(origin+'/api/schedule/hours',
        headers={'Origin':origin,'X-CSRF':board['csrf']},
        data=dict(doctor=1,day=board['today'],kind='weekly',start=0,end=1440))
    assert resp.ok, resp.status
    p = login(browser,'reception')
    def counter(key):
        return p.locator('[data-key='+key+'] strong')
    counts = {k:int(counter(k).inner_text()) for k in ['total','appointments','arrived','completed']}
    def register():
        p.click('[data-key=total]')
        p.click('.new-patient')
        for k,v in dict(first='Test',last='Journey',dob='1990-06-15',mobile='0500000098',city='Dubai').items():
            p.fill('.patient-form [name='+k+']',v)
        p.click('.patient-form button[type=submit]')
    register()
    card = p.inner_text('.record h2')
    register()
    p.click('.patient-form section[role=alert] button')
    expect(p.locator('.record h2')).to_have_text(card)
    expect(counter('total')).to_have_text(str(counts['total']+1))
    click(p,'Timeline')
    p.click('.addslot')
    option = p.locator('select[name=patient] option').filter(has_text='Journey')
    p.select_option('select[name=patient]',option.get_attribute('value'))
    p.locator('.times button').last.click()
    p.click('.bookform .primary')
    row = p.locator('.entryline').filter(has_text='Journey')
    row.click()
    click(p,'Confirm')
    row.locator('.confirmed').click()
    click(p,'Check in')
    expect(counter('appointments')).to_have_text(str(counts['appointments']+1))
    expect(counter('arrived')).to_have_text(str(counts['arrived']+1))
    row.locator('.arrived').click()
    expect(p.get_by_role('button',name='Start procedure')).to_have_count(0)
    p.click('[data-key=arrived]')
    expect(p.locator('tbody')).to_contain_text('Journey')
    print('Registration, duplicate, booking, confirmation, arrival and filtered records passed',flush=True)
    click(manager,'Timeline')
    line = manager.locator('.entryline').filter(has_text='Journey')
    line.click()
    click(manager,'Start procedure')
    line.locator('.progress').click()
    click(manager,'Complete procedure')
    click(manager,'Confirm action · Complete procedure')
    expect(line.locator('.completed')).to_be_visible()
    manager.click('[data-key=completed]')
    expect(manager.locator('tbody')).to_contain_text('Journey')
    finance = login(browser,'accountant')
    finance.fill('input[type=search]','Journey')
    expect(finance.locator('.fin-select option')).to_have_count(1)
    finance.fill('[name=agreed]','250.25')
    finance.fill('[name=discount]','10.25')
    click(finance,'Issue invoice')
    finance.select_option('[name=kind]','deposit')
    finance.fill('[name=amount]','100.01')
    click(finance,'Record payment')
    due = finance.locator('.fin-grid strong').last
    expect(due).to_contain_text('139.99')
    finance.select_option('[name=kind]','payment')
    finance.fill('[name=amount]','139.99')
    click(finance,'Record payment')
    expect(due).to_contain_text('0.00')
    expect(finance.locator('[name=amount]')).to_have_count(0)
    finance.reload()
    finance.fill('input[type=search]','Journey')
    expect(finance.locator('.fin-grid strong').nth(1)).to_contain_text('240.00')
    expect(finance.locator('option[value=refund]')).to_have_count(0)
    print('Procedure, invoice, deposit and settlement passed',flush=True)
    p.reload()
    expect(counter('completed')).to_have_text(str(counts['completed']+1))
    expect(p.get_by_role('button',name='Billing & Payments')).to_be_disabled()
    sibling = finance.context.new_page()
    sibling.goto(origin)
    sibling.wait_for_selector('.fin-select')
    click(finance,'Log out')
    expect(sibling.locator('[name=password]')).to_be_visible(timeout=4500)
    expect(sibling.locator('.fin-select')).to_have_count(0)
    print('Shared browser logout passed',flush=True)
    layouts(p)
    click(manager,'Administration')
    click(manager,'Employees')
    manager.locator('tr:has-text("Lina") button').first.click()
    manager.uncheck('[name=enabled]')
    manager.once('dialog',lambda d:d.accept())
    click(manager,'Save changes')
    expect(p.locator('[name=password]')).to_be_visible(timeout=20000)
    assert p.request.get(origin+'/api/board').status==401
    print('Employee deactivation cleared the open page and denied access')
    assert not errors,errors


env = dict(os.environ, PORT='4293', DEMO_PASSWORD=password, BACKUP_DIR='', BACKUP_KEY='')
with subprocess.Popen(['node','dist/server.js','--demo','--test-db'],env=env,stdout=subprocess.PIPE) as server:
    try:
        assert server.stdout.readline()
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=os.environ['CHROMIUM'],args=['--no-sandbox'])
            journey(browser)
            browser.close()
    finally:
        server.terminate()
