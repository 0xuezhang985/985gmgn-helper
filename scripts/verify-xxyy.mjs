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
    await p.route('https://www.985monitor.xyz/api/trade-icon?*', r => r.fulfill({
      contentType:'image/png', body:fs.readFileSync(path.join(root,'icons/icon32.png')),
    }));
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
  const checkTokenImage=async row=>{
    const canvas=row.locator('.pic canvas');
    await canvas.waitFor({state:'visible'});
    assert(await canvas.evaluate(el=>{
      const b=el.getBoundingClientRect(),icon=el.parentElement.getBoundingClientRect(),line=el.closest('.row').getBoundingClientRect();
      return b.width>=16&&b.height>=16&&b.right<=icon.right+1&&b.bottom<=icon.bottom+1&&b.right<=line.right+1;
    }));
  };
  await checkTokenImage(feed);
  assert.equal(await feed.locator('.origin,.gdh-fomofeed__rank').count(),0);
  const originBadge=feed.locator('[data-gdh-xxw-origin]');
  const sourceIcon=async name=>{
    await feed.getByRole('img',{name,exact:true}).waitFor();
    const icon=await originBadge.evaluate(el=>{
      const box=el.getBoundingClientRect(),row=el.closest('[data-gdh-xxw-view]').getBoundingClientRect();
      return {text:el.textContent,bg:getComputedStyle(el).backgroundImage,w:box.width,right:row.right-box.right,bottom:row.bottom-box.bottom};
    });
    assert.equal(icon.text,'');assert.match(icon.bg,/svg/);
    assert(icon.w>=16 && icon.right>=0 && icon.right<=9 && icon.bottom>=0 && icon.bottom<=12);
    return icon.bg;
  };
  const pumpIcon=await sourceIcon('Pump');
  assert.equal(await view.locator('[data-gdh-xxw-origin]').count(),0);
  assert.equal(await feed.locator('.flex-wrap').evaluate(el=>getComputedStyle(el,'::after').content),'none');
  output('XXYY paints the 985 token image and shows the source icon on feed rows only');
  // GMGN replaces an image src in place and may leave a broken img in the row.
  const nativeLogo=await page.evaluate(()=>{
    const img=document.createElement('img'),canvas=document.createElement('canvas');
    canvas.width=canvas.height=32;
    const paint=color=>{const ctx=canvas.getContext('2d');ctx.fillStyle=color;ctx.fillRect(0,0,32,32);return canvas.toDataURL();};
    const sym=document.querySelector('[data-testid=follow-tracking-row-symbol]');
    sym.prepend(img);
    return [paint('#ff0000'),paint('#00ff00')];
  });
  const nativeImg=page.locator('[data-testid=follow-tracking-row-symbol] img');
  const pixel=channel=>page.waitForFunction(i=>{
    const canvas=document.querySelector('[data-gdh-xxw-slot=native] .pic canvas');
    return canvas&&!canvas.hidden&&canvas.getContext('2d').getImageData(8,8,1,1).data[i]===255;
  },channel);
  await nativeImg.evaluate((img,url)=>{img.src=url;},nativeLogo[0]);await pixel(0);
  await checkTokenImage(view);
  await nativeImg.evaluate(img=>{img.src='data:image/png;base64,AA==';});
  await view.locator('.pic canvas').waitFor({state:'hidden'});
  await nativeImg.evaluate((img,url)=>{
    img.onerror=()=>{img.onerror=null;img.src=url;};img.src='data:image/png;base64,AQ==';
  },nativeLogo[1]);await pixel(1);
  await nativeImg.evaluate((img,url)=>{img.src=url;},nativeLogo[0]);await pixel(0);
  output('GMGN token: delayed image, error clears stale pixels, fallback and in-place replacement');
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
  // Legacy cards carried their source as text. The overlay must render a
  // single image, even if a sibling is inserted between the card and overlay.
  await page.evaluate(()=>{
    const row=document.querySelector('.gdh-fomofeed');
    row.parentElement.after(document.createElement('span'));
    row.classList.remove('is-pump');delete row.dataset.gdhFeedSource;
    row.querySelector('.gdh-fomofeed__src').textContent='Pump';
    row.querySelector('.gdh-fomofeed__name').textContent='Legacy buyer';
  });
  await feed.getByText('Legacy buyer',{exact:true}).waitFor();
  assert.equal(await sourceIcon('Pump'),pumpIcon);
  assert.doesNotMatch(await feed.innerText(),/Pump/);
  await page.evaluate(()=>{
    const row=document.querySelector('.gdh-fomofeed');
    row.dataset.gdhFeedSource='fomo';row.dataset.gdhFomoKey='next-fomo';
    row.querySelector('.gdh-fomofeed__logo img').remove();
  });
  assert.notEqual(await sourceIcon('FOMO'),pumpIcon);
  await feed.locator('.pic canvas').waitFor({state:'hidden'});
  await page.evaluate(url=>{
    const img=document.createElement('img');
    document.querySelector('.gdh-fomofeed__logo').append(img);
    img.onerror=()=>{img.onerror=null;img.src=url;};img.src='data:image/png;base64,AQ==';
  },nativeLogo[1]);
  await checkTokenImage(feed);
  output('Feed reuse: legacy text, Pump/FOMO icons and delayed fallback token image');
  // Keep the real content-script renderer and star/save handlers. Only stub
  // the network boundary in this isolated extension service worker.
  const pumpWallet='0x'+'b'.repeat(40);
  await worker.evaluate(wallet=>{
    const trade={key:'user',chain:'bsc',type:'buy',addr:'0x'+'1'.repeat(40),symbol:'ABC',ts:Date.now(),usd:524};
    globalThis.fetchPumpFeed=async()=>({ok:true,events:[{...trade,source:'pump',type:'sell',name:'P Seller',pumpWallet:wallet}]});
    globalThis.fetchFomoFeed=async()=>({ok:true,events:[{...trade,source:'fomo',addr:'0x'+'2'.repeat(40),name:'F Buyer',handle:'fomobuyer'}]});
  },pumpWallet);
  const changeSlot=source=>page.evaluate(value=>{
    const holder=document.querySelector('[data-gdh-native-feed-key]');
    holder.dataset.gdhNativeFeedKey=value+':bsc:user';
    // Avoid the real React bridge removing a mock marker on a non-Fiber port.
    holder.parentElement.parentElement.dataset.gdhNativeRecycler='1';
    if(value==='pump'){
      window.feedNav=0;
      document.addEventListener('gdh-navigate',()=>window.feedNav++);
    }
  },source);
  await changeSlot('pump');
  await set({enableFomoFeed:true,monitorFomoConfig:{connected:true,wallet:'local',watch:['fomobuyer']},
    monitorPumpConfig:{connected:true,wallet:'local',watch:[pumpWallet]}});
  const checkFeedStar=async(name,source)=>{
    await feed.getByText(name,{exact:true}).waitFor();
    await sourceIcon(source);await checkTokenImage(feed);
    const button=feed.locator('.star');
    const pageCount=ctx.pages().length;
    await button.waitFor();
    assert(await button.evaluate(el=>{
      const b=el.getBoundingClientRect(),p=el.previousElementSibling.getBoundingClientRect();
      return el.previousElementSibling.matches('.btn-wallet')&&b.left>=p.right-1&&b.left-p.right<8&&
        document.elementFromPoint(b.left+b.width/2,b.top+b.height/2)===el;
    }));
    await button.click();
    await feed.locator('.star[aria-pressed=true]').waitFor();
    assert.equal(await button.textContent(),'★');
    if(source==='Pump')assert.equal((await get('specialWallets'))[0].address,pumpWallet);
    else{
      assert.deepEqual((await get('specialFomoAccounts')).map(x=>x.handle),['fomobuyer']);
      assert.deepEqual(await get('specialWallets'),[]);
    }
    await button.click();
    await feed.locator('.star[aria-pressed=false]').waitFor();
    assert.equal(await button.textContent(),'☆');
    assert.deepEqual(await get('specialWallets'),[]);
    if(source==='FOMO')assert.deepEqual(await get('specialFomoAccounts'),[]);
    assert.equal(await page.evaluate(()=>window.feedNav),0);assert.equal(page.url(),url);
    assert.equal(ctx.pages().length,pageCount);
  };
  // The XXYY projection lets clicks through to the real feed, not an <a>.
  // Exercise screen coordinates so a missing route or a hit-test regression fails.
  await page.evaluate(()=>{
    window.__reactRouterVersion='8';
    window.paths=[];
    const root=document.createElement('div');root.id='root';document.body.append(root);
    const link=document.createElement('a');link.href='/bsc/token/0x'+'9'.repeat(40);root.append(link);
    const router={state:{location:{pathname:location.pathname}},createHref:path=>path,subscribe(){},
      navigate(path){window.paths.push(path);return Promise.resolve();}};
    link.__reactFiber$test={memoizedProps:{value:{router,static:false,basename:'/'}}};
  });
  const checkTokenClicks=async digit=>{
    for(const sel of ['.btn-token em','.pic','.cap','.amount','time','[data-gdh-xxw-origin]']){
      const b=await feed.locator(sel).boundingBox();
      await page.mouse.click(b.x+b.width/2,b.y+b.height/2);
      assert.deepEqual(await page.evaluate(()=>window.paths.splice(0)),['/bsc/token/0x'+digit.repeat(40)],sel);
    }
    assert.equal(await page.evaluate(()=>window.feedNav),6);
    await page.evaluate(()=>{window.feedNav=0;});
  };
  await checkFeedStar('P Seller','Pump');
  await checkTokenClicks('1');
  output('Pump star saves the expected wallet without token/profile navigation');
  await changeSlot('fomo');
  await checkFeedStar('F Buyer','FOMO');
  await checkTokenClicks('2');
  output('XXYY Pump sell / FOMO buy: six real click targets navigate once to the current token after slot reuse');
  await set({enableFomoFeed:false,monitorFomoConfig:null,monitorPumpConfig:null});
  output('Pump/FOMO source, token icons, actual star saves and click hit tests without token/profile navigation');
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
