const assert = require('node:assert/strict');
const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROME_BINARY ? {executablePath: process.env.CHROME_BINARY} : {}),
  });
  const base=process.env.TEST_URL || 'http://127.0.0.1:8091/';
  try {
    const page=await browser.newPage({ viewport:{width:1440,height:980} });
    const errors=[];
    page.on('pageerror',err=>errors.push(err.message));
    page.on('response',r=>{ if (r.status()>=400) errors.push(r.status()+' '+r.url()); });
    await page.goto(base,{waitUntil:'networkidle'});
    const click = id => page.locator('[data-action="'+id+'"]').click();
    const time = () => page.locator('#time').textContent();
    const journal = () => page.locator('#journal-button').click();
    const identify = async (suspect,proof) => {
      await journal();
      await page.locator('select[name=suspect]').selectOption(suspect);
      await page.locator('select[name=evidence]').selectOption(proof);
      await page.getByRole('button',{name:'提交身份'}).click();
    };
    await page.getByRole('button',{name:'进入钟楼广场'}).click();
    assert.equal(await time(),'30');
    assert.doesNotMatch(await page.locator('#actions').textContent(),/残响吻合|未检出吻合/);
    if (process.env.SCREENSHOTS) await page.screenshot({path:process.env.SCREENSHOTS+'/opening.png'});
    await journal();
    assert.equal(await time(),'30');
    await page.keyboard.press('Escape');
    await click('go-tower');
    await page.locator('[data-item=clamp]').click();
    assert.match(await page.locator('#selection').textContent(),/已选中/);
    await click('scan-echo');
    await click('go-square');
    await click('compare-miya');
    assert.equal(await time(),'25');
    assert.match(await page.locator('#log').textContent(),/残响/);
    await identify('ino','match');
    assert.equal(await time(),'24');
    assert.equal(await page.locator('[data-action=compromise]').count(),0);
    await page.reload({waitUntil:'networkidle'});
    assert.equal(await time(),'24');
    assert.equal(await page.locator('#dialog').evaluate(el=>el.open),false);
    await identify('miya','match');
    await click('go-office');
    await click('inspect-register');
    await click('take-key');
    await click('go-square');
    await click('talk-miya');
    await click('ideal');
    assert.equal(await page.locator('.case-report .report-badge').textContent(),'S');
    await page.reload({waitUntil:'networkidle'});
    assert.equal(await page.locator('.case-report .report-badge').textContent(),'S');
    await click('exchange');
    await page.getByRole('button',{name:'返回比较'}).click();
    assert.match(await page.locator('#scene-title').textContent(),/补给/);
    await click('exchange');
    await page.getByRole('button',{name:'确认回局并兑换开锁器'}).click();
    assert.equal(await time(),'30');
    assert.equal(await page.locator('[data-item=lockpick]').count(),1);
    assert.equal(await page.locator('[data-item=key]').count(),0);
    await click('go-store');
    await click('scan-echo');
    await click('go-pier');
    await click('compare-shipwright');
    await identify('shipwright','match');
    await click('compromise');
    assert.equal(await page.locator('#balance').textContent(),'7');
    await page.reload({waitUntil:'networkidle'});
    assert.equal(await page.locator('#balance').textContent(),'7');
    await page.reload({waitUntil:'networkidle'});
    assert.equal(await page.locator('#balance').textContent(),'7');
    assert.deepEqual(errors,[]);
    console.log('Desktop: investigate, item targeting, wrong identity, reload, S, cancelled handoff, exchange, next case and final reward passed.');
    if (process.env.SCREENSHOTS) {
      await page.screenshot({path:process.env.SCREENSHOTS+'/desktop.png'});
    }
    const mobile = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});
    const mobileErrors=[];
    mobile.on('pageerror',e=>mobileErrors.push(e.message));
    await mobile.goto(base,{waitUntil:'networkidle'});
    await mobile.getByRole('button',{name:'证物换位版'}).click();
    await mobile.locator('[data-action=inspect-register]').click();
    await mobile.locator('#journal-button').click();
    await mobile.locator('select[name=suspect]').selectOption('miya');
    await mobile.locator('select[name=evidence]').selectOption('register');
    await mobile.getByRole('button',{name:'提交身份'}).click();
    assert.equal(await mobile.locator('[data-action=compromise]').count(),1);
    assert.equal(await mobile.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
    assert.deepEqual(mobileErrors,[]);
    if (process.env.SCREENSHOTS) {
      await mobile.screenshot({path:process.env.SCREENSHOTS+'/mobile.png',fullPage:true});
    }
    console.log('Mobile: alternate evidence location, journal and width passed.');
  } finally { await browser.close(); }
})().catch(err=>{ console.error(err); process.exitCode=1; });
