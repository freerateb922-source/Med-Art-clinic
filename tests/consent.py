import os
from playwright.sync_api import sync_playwright
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path=os.environ['CHROMIUM'],args=['--no-sandbox'])
 errors=[]
 def login(role):
  p=b.new_page(viewport={'width':1440,'height':900})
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
 for role,label in [('director','Medical approval'),('reviewer','Reviewer approval')]:
  p=login(role)
  with p.expect_download() as d:click('Preview PDF')
  assert d.value.suggested_filename=='SAMPLE.pdf'
  click(label)
  p.wait_for_selector('.badge:has-text("'+label+'")')
  assert not p.locator('table').count()
  p.close()
 p=login('manager')
 click('Consent Forms')
 click('Templates')
 click('Activate')
 p.wait_for_selector('text=Retire')
 snap('Templates')
 click('New version')
 snap('Template-Editor')
 click('Cancel')
 p.locator('.consents .tabs button').first.click()
 p.select_option('[name=consent-patient]','1')
 p.fill('[name=value]','QA-06')
 snap('Consent')
 with p.expect_download() as d:click('Preview PDF')
 assert d.value.suggested_filename=='PREVIEW.pdf'
 click('Issue PDF')
 with p.expect_download() as d:click('Download PDF')
 d.value.save_as('/tmp/MedArt-Consent-Sample.pdf')
 click('Upload signed copy')
 p.set_input_files('input[type=file]','public/logo.png')
 click('Confirm permanent upload')
 p.wait_for_selector('text=Scan stored')
 with p.expect_download() as d:click('Download signed copy')
 assert d.value.path().read_bytes()==open('public/logo.png','rb').read()
 assert not errors,errors
 print('Browser: reviews, activation, preview, issue and signed attachment passed')
