import os
from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ['CHROMIUM'],args=['--no-sandbox'])
 p=b.new_page(viewport={'width':1440,'height':900})
 p.on('pageerror',lambda e:print(e))
 p.set_default_timeout(4500)
 p.goto('http://127.0.0.1:4199')
 p.fill('input',os.environ['DEMO_PASSWORD']);p.click('form .primary');p.wait_for_selector('table');p.evaluate("document.fonts.ready")
 def snap(name):
  p.wait_for_timeout(250)
  p.screenshot(path=os.environ.get('CAPTURE_DIR','/tmp')+'/'+name+'.png')
  print(name,p.eval_on_selector_all('nav,aside,main,.scroll','els=>els.map(e=>[e.offsetWidth,e.scrollWidth-e.clientWidth,e.scrollHeight-e.clientHeight])'))
 snap('MedArt-Light')
 p.click('.bottom button:nth-child(2)');snap('MedArt-Dark')
 p.click('.bottom button:first-child');snap('MedArt-Arabic')
 p.click('.bottom button:nth-child(2)');p.click('.bottom button:first-child')
 p.set_viewport_size({'width':1366,'height':768});snap('small')
 p.set_viewport_size({'width':1920,'height':1080});snap('large')
 p.set_viewport_size({'width':820,'height':1024});p.click('header button:last-child');p.click('[data-key=arrived]');snap('tablet')
 p.set_viewport_size({"width":1440,"height":900})
 for key in ["total","appointments","confirmed","arrived","waiting","progress","completed","cancelled","absent","followup"]:
  selector="[data-key="+key+"]"
  p.click(selector);assert int(p.inner_text(selector+" strong"))==p.locator("tbody tr").count(),key
 p.click("[data-key=waiting]");n=int(p.inner_text("[data-key=arrived] strong"));p.locator(".check").first.click();p.wait_for_function("n=>+document.querySelector('[data-key=arrived] strong').innerText===n+1",arg=n)
 print("10 filters and check-in OK")
 p.get_by_role('button',name='Settings',exact=True).click()
 p.wait_for_selector('.samples')
 p.mouse.move(0,0)
 snap('MedArt-Settings')
 p.fill('[name=branchEn]','Marina')
 p.set_input_files('input[type=file]','public/logo.png')
 p.click('.actions .primary')
 p.wait_for_selector('text=Changes saved')
 p.reload()
 p.wait_for_selector('text=Marina')
 assert p.locator('nav .logo img').get_attribute('src').startswith('/brand.png')
 p.get_by_role('button',name='Settings',exact=True).click()
 p.click('text=Restore original logo')
 p.click('.actions .primary')
 p.wait_for_selector('text=Changes saved')
 assert p.locator('nav .logo img').get_attribute('src')=='/logo.png'
 print("Brand upload, reload and restore OK")
