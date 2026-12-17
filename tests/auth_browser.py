import hashlib,hmac,os,time,struct
from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path=os.environ['CHROMIUM'],args=['--no-sandbox'])
    p=b.new_page(ignore_https_errors=True,viewport={'width':1280,'height':800})
    p.set_default_timeout(10000)
    origin=os.environ['TEST_APP']
    p.goto(origin)
    p.wait_for_selector('form .secure-login')
    p.evaluate("document.fonts.ready")
    p.screenshot(path='/tmp/MedArt-Login.png')
    p.evaluate("localStorage.lang='ar'")
    p.reload()
    p.wait_for_selector('form .secure-login')
    p.evaluate("document.fonts.ready")
    p.screenshot(path='/tmp/MedArt-Login-AR.png')
    p.click('form .primary')
    p.fill('[name=pwd]',os.environ['TEST_PWD'])
    if time.time()%30>27: time.sleep(3)
    mac=hmac.new(bytes.fromhex(os.environ['TEST_SEED']),struct.pack('>Q',int(time.time()/30)),hashlib.sha1).digest()
    code=(struct.unpack_from('>I',mac,mac[-1]&15)[0]&0x7fffffff)%1000000
    p.fill('[name=otp]',f'{code:06d}')
    p.click('button')
    p.wait_for_selector('nav')
    assert p.url==origin+'/'
    assert 'Lina' in p.locator('nav').inner_text()
    assert p.get_by_role('button',name='الإدارة',exact=True).is_disabled()
    b.close()
    print('Browser completed password + TOTP through TLS and returned to restricted dashboard')
