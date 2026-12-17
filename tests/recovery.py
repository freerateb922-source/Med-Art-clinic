# Run after consent.py on the same disposable synthetic database.
import os
from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ['CHROMIUM'],args=['--no-sandbox'])
 errors=[]
 def login(role):
  p=b.new_page(viewport={'width':1440,'height':1050})
  p.on('pageerror',lambda e:errors.append(str(e)))
  p.set_default_timeout(12000)
  p.goto('http://127.0.0.1:4199')
  p.select_option('select[name=role]',role)
  p.fill('input',os.environ['DEMO_PASSWORD']);p.click('form .primary')
  return p
 def click(label):
  p.get_by_role('button',name=label,exact=True).click()
 def snap(name):
  p.mouse.move(0,0);p.wait_for_timeout(300)
  p.screenshot(path='/tmp/MedArt-'+name+'.png')
 p=login('manager')
 click('Billing & Payments')
 p.fill('input[type=search]','Lara')
 p.fill('[name=agreed]','250.25')
 p.fill('[name=discount]','10.25')
 click('Issue invoice')
 p.select_option('[name=kind]','deposit')
 p.fill('[name=amount]','100.01')
 click('Record payment')
 p.wait_for_selector('text=139.99')
 p.select_option('[name=method]','2')
 p.fill('[name=amount]','49.99')
 click('Record payment')
 p.wait_for_selector('text=TX-2')
 p.select_option('[name=kind]','refund')
 p.fill('[name=amount]','10')
 p.once('dialog',lambda d:d.accept())
 click('Record refund')
 p.wait_for_selector('text=TX-3')
 assert '100.00' in p.locator('.fin-grid').inner_text()
 click('Administration')
 click('Backups')
 p.set_default_timeout(60000)
 click('Back up & verify')
 p.wait_for_selector('.recovery tbody tr:nth-child(2)')
 p.wait_for_selector('.recovery tbody tr:first-child:has-text("Restore verified")')
 assert p.locator('.recovery .rp-grid strong').all_inner_texts()==['5','14','1','1','16','1','3','5']
 snap('Backups')
 p.evaluate("localStorage.lang='ar'")
 p.reload()
 click('الإدارة')
 click('النسخ الاحتياطي')
 p.wait_for_selector('.recovery .rp-grid')
 snap('Backups-AR')
 assert not errors,errors
 print('Verified backup and restored counts passed')
