// Offline: real MV3 service worker, extension popup, and content scripts on synthetic GMGN markup.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = fileURLToPath(new URL('../', import.meta.url));
const read = f => fs.readFileSync(path.join(root, f),'utf8');
const manifest = JSON.parse(read('manifest.json'));
const files = [...read('scripts/build-release.ps1').match(/\$files = @\(([\s\S]*?)\n\)/)[1].matchAll(/'([^']+)'/g)].map(x=>x[1]);
// An opt-in during a slow initial read must not flash the other panels.
{
  let resolveRead,change,fail=false,stops=0;
  const calls=[],mounts=[],win={};
  const storage={local:{get:()=>new Promise(r=>{resolveRead=r;})},onChanged:{addListener:cb=>{change=cb;}}};
  vm.runInNewContext(read('xxyy/loader.js'), {
    top:win,window:win,location:{origin:'https://gmgn.ai'},CSSScopeRule:class {},
    document:{documentElement:{hasAttribute:()=>false,setAttribute(){},removeAttribute(){}},querySelector:()=>null},
    chrome:{storage,runtime:{sendMessage:async m=>{calls.push(m.on);return {ok:true};}}},
    gdhCreatePalette:()=>({set:s=>{if(fail)throw Error('broken layout');mounts.push({...s});},stop(){stops++;}}),
  });
  change({enableXxyyStyle:{newValue:true}},'local');
  await new Promise(r=>setImmediate(r));
  assert.deepEqual(calls,[]);
  resolveRead({enableXxyyStyle:false,xxyyChart:false,xxyyDashboard:false});
  await new Promise(r=>setImmediate(r));
  assert.deepEqual(mounts,[{chart:false,dashboard:false,wallet:true}]);
  change({enableXxyyStyle:{newValue:'true'}},'local');
  await new Promise(r=>setImmediate(r));
  assert.deepEqual(calls,[true,false]);
  fail=true;change({enableXxyyStyle:{newValue:true}},'local');
  await new Promise(r=>setImmediate(r));
  assert.deepEqual(calls,[true,false,true,false]);assert.equal(stops,2);
  console.log('PASS Delayed preferences: only selected wallet panel; invalid master fails closed');
}
const fixture = fs.mkdtempSync(path.join(os.tmpdir(),'gdh-palette-'));
const ext = path.join(fixture,'Extension');
const ui = process.env.GDH_XXYY_SHOTS;
const shot = (el, name) => ui && el.screenshot({path:path.join(ui, name+'.png')});
const errors = [];
const output = msg=>console.log('PASS '+msg);
for(const f of files) {
  fs.mkdirSync(path.dirname(path.join(ext,f)),{recursive:true});
  fs.copyFileSync(path.join(root,f),path.join(ext,f));
}
for(const f of fs.readdirSync(path.join(root,'xxyy'))) {
  if(f.endsWith('.js') || f.endsWith('.css'))assert(files.includes('xxyy/'+f),f);
}
assert.match(read('xxyy/font-faces.css'),/SIL OPEN FONT LICENSE/);
assert.deepEqual(manifest.content_scripts.filter(b=>b.js?.includes('xxyy/loader.js')).map(b=>b.matches),[['https://gmgn.ai/*']]);
manifest.permissions=manifest.permissions.filter(x=>x!=='nativeMessaging');
fs.writeFileSync(path.join(ext,'manifest.json'), JSON.stringify(manifest));
let ctx;
try{
  ctx=await chromium.launchPersistentContext(path.join(fixture,'Profile'),{
    channel:'chromium',headless:true,viewport:{width:1040,height:820},
    args:['--disable-extensions-except='+ext,'--load-extension='+ext,'--proxy-server=http://127.0.0.1:9','--proxy-bypass-list=<-loopback>'],
  });
  const worker=ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker',{timeout:15000});
  const origin=new URL(worker.url()).host;
  const html=read('scripts/fixtures/xxyy.html');
  const observe=page=>{page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(5500);};
  const set=patch=>worker.evaluate(v=>chrome.storage.local.set(v),patch);
  const get=key=>worker.evaluate(async k=>(await chrome.storage.local.get(k))[k],key);
  const popup=await ctx.newPage();observe(popup);
  await popup.goto('chrome-extension://'+origin+'/popup.html');
  const save=async()=>{await popup.locator('#save').click();await popup.waitForFunction(()=>document.querySelector('#status').classList.contains('success'));};
  const master=popup.locator('#enable-xxyy-style');
  await popup.waitForFunction(()=>document.querySelector('#xxyy-wallet').checked);
  assert.equal(await master.isChecked(),false);
  assert.equal(await popup.locator('#xxyy-panels').isVisible(),false);
  await shot(popup.locator('.xxyy-settings'),'settings-off');
  const open=async (foreign=false)=>{
    const p=await ctx.newPage();observe(p);
    await p.route('**/*',r=>r.request().isNavigationRequest() && r.request().url().startsWith('https://gmgn.ai/')
      ? r.fulfill({contentType:'text/html; charset=utf-8',body:foreign?html.replace('<html class="dark"', '<html data-xxyy-mode="xxyy" data-xxyy-chart="xxyy" class="dark"').replace('<footer>','<footer><div data-xxyy-switch>Standalone</div>'):html}):r.abort());
    await p.goto('https://gmgn.ai/bsc/token/fixture');
    await p.locator('.gdh-sp-manage-button').waitFor();
    return p;
  };
  const page=await open();
  const clean=async p=>{
    await p.waitForFunction(()=>!document.querySelector('[data-gdh-xxyy-loaded],[data-gdh-xxyy-switch],[data-gdh-xxw-view],[data-gdh-xx-dashboard],[data-gdh-xx-part],[data-gdh-xxw-panel],[data-gdh-xx-chart],[data-gdh-xxyy-mode]'));
    assert.equal(await p.locator('[data-recycler-key=a] > a').evaluate(n=>n.getBoundingClientRect().height),64.5);
    assert.deepEqual(await p.evaluate(()=>[...new Set([...document.querySelectorAll('*')].flatMap(n=>n.getAttributeNames().filter(a=>a.startsWith('data-gdh-xx'))))]),[]);
  };
  await clean(page);
  assert.equal(await get('enableXxyyStyle'),undefined);
  output('No opt-in: no projections, no footer button or default storage write');
  await master.check();
  assert.equal(await popup.locator('#xxyy-panels').isVisible(),true);
  await shot(popup.locator('.xxyy-settings'),'settings-on');
  await clean(page);await save();
  await page.waitForFunction(()=>document.querySelectorAll('[data-gdh-xxw-view]').length===2 && document.querySelectorAll('[data-gdh-xx-tab]').length===8);
  assert.equal(await get('enableXxyyStyle'),true);
  const view=page.locator('[data-gdh-xxw-slot=native] [data-gdh-xxw-view]');
  const feed=page.locator('[data-gdh-xxw-slot=feed] [data-gdh-xxw-view]');
  for (const row of [view,feed]) assert(Math.abs((await row.boundingBox()).height-102)<.2);
  assert.equal(await feed.locator('.star').isVisible(),false);
  assert.equal(await page.locator('.gdh-sp-manage-button').isVisible(),true);
  const star=view.locator('.star');
  await page.waitForFunction(()=>document.querySelector('[data-gdh-xxw-view] .star')?.textContent==='☆');
  const url=page.url();
  await star.click();await page.waitForFunction(()=>document.querySelector('[data-gdh-xxw-view] .star')?.textContent==='★');
  assert.equal(page.url(),url);assert.equal((await get('specialWallets')).length,1);
  await shot(page.locator('[data-sentry-component=WalletTrack]'),'wallet-on');
  await shot(page.locator('[data-sentry-component=TokenCenter]'),'dashboard-on');
  await page.evaluate(async()=>{
    const amount=document.querySelector('[data-testid=follow-tracking-row-amount] div');
    window.oldView=document.querySelector('[data-gdh-xxw-view]');
    for(let i=1;i<=80;i++){
      amount.firstChild.data=String(i);
      await new Promise(r=>setTimeout(r,5));
    }
  });
  await page.waitForFunction(()=>window.oldView.querySelector('.amount').textContent==='80 BNB');
  assert(await page.evaluate(()=>window.oldView===document.querySelector('[data-gdh-xxw-view]')));
  output('80 amount updates coalesced on the original wallet slot');
  await star.click();await page.waitForFunction(()=>document.querySelector('[data-gdh-xxw-view] .star')?.textContent==='☆');
  assert.equal((await get('specialWallets')).length,0);
  await page.locator('.gdh-sp-manage-button').click();
  await page.getByRole('tab',{name:/策略追踪/}).click();
  assert(await page.locator('.gdh-strategy-scope').isVisible());
  await page.locator('.gdh-sp-manage-modal').getByRole('button',{name:/关闭|×/}).first().click();
  output('Mixed wallet rows at 102px, eight tabs, original star action and strategy manager');
  await page.locator('[data-gdh-xxw-slot=feed]').hover();await feed.locator('.xxw-details').click();
  await page.locator('.gdh-feed-sound-button').click();assert.equal(await page.evaluate(()=>window.num),1);
  await page.evaluate(()=>{document.querySelector('.gdh-fomofeed').dataset.gdhFomoKey='new';document.querySelector('.gdh-fomofeed__name').textContent='Next buyer';});
  await page.waitForFunction(()=>document.querySelector('[data-gdh-xxw-slot=feed] .btn-wallet b')?.textContent==='Next buyer');
  assert.equal(await page.locator('[data-gdh-xxw-open]').count(),0);
  await page.locator('[data-gdh-xx-tab=monitors]').click();
  assert.equal(await page.locator('[data-gdh-xx-part=local-head] > *').count(),6);
  assert.equal(await page.locator('[data-gdh-xx-part=follow-source]').count(),0);
  await popup.locator('#xxyy-dashboard').uncheck();await save();
  await page.waitForFunction(()=>!document.querySelector('[data-gdh-xx-dashboard]')&&document.querySelector('[data-gdh-xxw-view]'));
  await page.reload();await page.locator('[data-gdh-xxw-view]').first().waitFor();
  assert.equal(await page.locator('[data-gdh-xx-tab]').count(),0);
  assert.equal(await page.locator('html').getAttribute('data-gdh-xxyy-chart'),'xxyy');
  output('Details button, slot reuse, no automatic /follow frame, per-panel settings across reload');
  await page.locator('footer button[data-mode=gmgn]').click();
  await page.waitForFunction(()=>!document.querySelector('[data-gdh-xxw-view],[data-gdh-xxyy-mode]'));
  assert.equal(await get('enableXxyyStyle'),true);
  await page.locator('footer button[data-mode=xxyy]').click();
  await page.locator('[data-gdh-xx-tab]').first().waitFor();
  await page.evaluate(()=>document.documentElement.classList.remove('dark'));
  await page.waitForFunction(()=>!document.querySelector('[data-gdh-xxw-view],[data-gdh-xxyy-mode]'));
  await page.evaluate(()=>document.documentElement.classList.add('dark'));
  await page.locator('[data-gdh-xxw-view]').first().waitFor();
  await page.emulateMedia({forcedColors:'active'});
  await page.waitForFunction(()=>!document.querySelector('[data-gdh-xxw-view],[data-gdh-xxyy-mode]'));
  await page.emulateMedia({forcedColors:'none'});
  await page.locator('[data-gdh-xxw-view]').first().waitFor();
  await page.evaluate(async()=>{
    const frame=document.createElement('iframe');
    frame.title='Financial Chart';frame.id='tradingview_test';
    frame.src=URL.createObjectURL(new Blob(['<!doctype html><html><head></head><body></body></html>'],{type:'text/html'}));
    await new Promise(resolve=>{frame.onload=resolve;document.body.append(frame);});
    const data=window.fixtureChart={res:'15',spacing:8};
    const scale={barSpacing:()=>data.spacing,setBarSpacing:v=>{data.spacing=v},width:()=>1000};
    const api={getSeries:()=>({chartStyleProperties:()=>({})}),applyOverrides:()=>{},properties:()=>({}),
      symbol:()=> 'TEST',resolution:()=>data.res,getTimeScale:()=>scale,
      setResolution:v=>v==='1'?new Promise(r=>{data.complete=()=>{data.res='1';r();}}):Promise.resolve(data.res=v)};
    frame.contentWindow.tradingViewApi={activeChart:()=>api};
  });
  const minute=page.locator('footer button[data-gdh-xx-one-minute]');
  await minute.click();
  assert(await page.evaluate(()=>!!window.fixtureChart.complete));
  await page.locator('[data-gdh-xxw-tools]').click();
  await page.evaluate(()=>document.querySelector('[data-sentry-component=FloatWindowHeader]').remove());
  await master.uncheck();await save();await clean(page);
  await page.evaluate(()=>window.fixtureChart.complete());
  await page.waitForFunction(()=>window.fixtureChart.res==='15');
  assert.equal(await page.evaluate(()=>window.fixtureChart.spacing),8);
  output('Disabled while the 1m switch was pending: previous resolution restored, spacing unchanged');
  assert.equal(await page.locator('.gdh-sp-manage-button').isVisible(),true);
  output('Footer switch, light mode, forced colors and cleanup on master off');
  await set({enableXxyyStyle:true});await page.locator('[data-gdh-xxw-view]').first().waitFor();
  assert.equal(await page.locator('[data-gdh-xxyy-switch]').count(),1);
  await minute.click();
  await page.evaluate(()=>window.fixtureChart.complete());
  await page.waitForFunction(()=>window.fixtureChart.spacing!==8);
  await page.evaluate(()=>window.fixtureChart.spacing=17);
  await minute.click();
  await page.waitForFunction(()=>window.fixtureChart.res==='15');
  assert.equal(await page.evaluate(()=>window.fixtureChart.spacing),17);
  output('Manual chart zoom survives toggling the preset back');
  await worker.evaluate(async()=>{
    for(const value of [false,true,false,true,false])await chrome.storage.local.set({enableXxyyStyle:value});
  });
  await clean(page);
  await set({enableXxyyStyle:true});await page.locator('[data-gdh-xxw-view]').first().waitFor();
  assert.equal(await page.locator('[data-gdh-xxw-view]').count(),2);
  assert.equal(await page.locator('[data-gdh-xx-tab]').count(),8);
  assert.equal(await page.locator('[data-gdh-xxyy-switch]').count(),1);
  output('Rapid toggling: no duplicate panels, footer or row copies');
  const duplicate=await open(true);
  await clean(duplicate);
  assert.equal(await duplicate.locator('[data-xxyy-switch]').innerText(),'Standalone');
  await page.evaluate(()=>document.documentElement.setAttribute('data-xxyy-mode','xxyy'));
  await clean(page);
  assert.equal(await page.locator('html').getAttribute('data-xxyy-mode'),'xxyy');
  await set({enableXxyyStyle:false});await clean(duplicate);
  assert.equal(await duplicate.locator('html').getAttribute('data-xxyy-chart'),'xxyy');
  output('Re-enable, standalone first and standalone late; other extension untouched');
  assert.deepEqual(errors,[]);
} catch(err) {
  if(errors.length)console.error(errors);
  throw err;
} finally {
  await ctx?.close();
  if(path.dirname(fixture)===os.tmpdir() && path.basename(fixture).startsWith('gdh-palette-'))
    fs.rmSync(fixture,{recursive:true,force:true,maxRetries:3,retryDelay:100});
}
