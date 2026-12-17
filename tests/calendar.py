import os
from datetime import date,timedelta
from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ['CHROMIUM'],args=['--no-sandbox'])
 p=b.new_page(viewport={'width':1440,'height':900})
 errors=[]
 p.on('pageerror',lambda e:errors.append(str(e)))
 p.set_default_timeout(6000)
 p.goto('http://127.0.0.1:4199')
 p.fill('input',os.environ['DEMO_PASSWORD']);p.click('form .primary')
 p.get_by_role('button',name='Timeline',exact=True).click()
 p.wait_for_selector('.block')
 def shot(name):
  p.mouse.move(0,0)
  p.wait_for_timeout(240)
  p.screenshot(path='/tmp/MedArt-'+name+'.png')
 shot('Timeline')
 p.click('.bottom button:first-child');shot('Timeline-AR');p.click('.bottom button:first-child')
 p.click('.seg button:nth-child(2)');assert p.locator('.month>div').count()==7
 p.click('.seg button:nth-child(3)');assert p.locator('.month>div').count()==42
 p.click('.seg button:first-child')
 tomorrow=(date.fromisoformat(p.input_value('.calbar input'))+timedelta(days=1)).isoformat()
 p.fill('.calbar input',tomorrow)
 p.wait_for_selector('.block',state='detached')
 p.click('.addslot')
 p.select_option('select[name=patient]','1')
 p.get_by_role('button',name='10:00',exact=True).click()
 p.check('input[name=followup]')
 shot('Booking')
 p.click('.bookform .primary')
 p.click('.entryline')
 p.get_by_role('button',name='Confirm',exact=True).click()
 p.click('.entryline .confirmed')
 p.click('text=Reschedule')
 assert p.is_disabled("select[name=patient]")
 p.get_by_role('button',name='11:00',exact=True).click()
 p.click('.bookform .primary')
 p.wait_for_selector('.entryline:has-text("11:00")')
 p.click('.entryline')
 p.click('summary')
 p.wait_for_selector('details:has-text("Rescheduled")')
 p.click('text=Cancel appointment')
 p.click('text=Confirm action')
 p.wait_for_selector('.entryline .cancelled')
 assert not errors,errors
 print('Timeline and booking UI passed')
