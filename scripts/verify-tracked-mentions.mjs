// Offline full MV3 test: fixture tracker records, isolated profile, no accounts or network.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const {chromium} = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const ext=fileURLToPath(new URL('../',import.meta.url));
const ctx=await chromium.launchPersistentContext('',{headless:true,executablePath:chromium.executablePath(),
  args:['--disable-extensions-except='+ext,'--load-extension='+ext,'--host-resolver-rules=MAP * ~NOTFOUND']});
try {
  ctx.setDefaultTimeout(11000);
  const ca='0x834727eb96df5ad1e0957cce260bf470f4f287c0', sol='So11111111111111111111111111111111111111112';
  const gm='https://gmgn.ai', monitor='https://www.985monitor.xyz/';
  const worker=ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
  const requests=[];
  await ctx.route('**/*',r=>{
    if (!r.request().isNavigationRequest()) {
      requests.push(r.request().url().split('?')[0]);return r.abort();
    }
    return r.fulfill({contentType:'text/html',body:'<!doctype html><html lang="zh-CN"><head><style>body{background:#0b0b0b;color:#faf6ef;font:14px/1.48 sans-serif}.card{background:#131312;border:1px solid #353532;margin:12px;padding:12px;border-radius:9px;width:258px}.card header{color:#a1a1aa;font-size:12px;margin-bottom:6px} .em-body{background:#212120;padding:7px;} .ca-trade-btn{padding:1px 6px;border:1px solid #25567b;background:#142539;color:#8acefc;border-radius:5px;text-decoration:none}</style></head><body><script>window.next={router:{push:async path=>{history.pushState({},"",path);return true}}}</script></body></html>'});
  });
  await worker.evaluate(async()=>{for(let i=0;i<80;i++){
    if ((await chrome.storage.local.get('gdhMonitorSyncBridgeV2')).gdhMonitorSyncBridgeV2) return;
    await new Promise(r=>setTimeout(r,50));
  }});
  await new Promise(r=>setTimeout(r,550));
  const main=ctx.pages()[0], trader=await ctx.newPage();
  await main.goto(monitor);
  await main.evaluate(()=>{
    document.body.innerHTML='<article class="card" data-source="twitter"><header>X · 推文</header><div class="body">今天 <mark class="token-symbol-highlight">$INTERA</mark> 上线，Intera Network 发布了公告。</div></article>'+
      '<article class="card" data-source="tg"><header>TG · 频道消息</header><div class="body">Intera Network 的最新进展</div><div class="em-body">今天小企鹅又出现了</div></article>'+
      '<article class="card"><header>微信 · 群消息</header><div class="wechat-text">朋友们在讨论 INTERA</div></article>'+
      '<article class="card" id="neg"><div class="body">INTERACTIVE @INTERA #intera https://example.com/intera <a href="https://example.com">INTERA</a></div></article>';
    document.addEventListener('click',e=>{if(e.target.dataset.ca)window.copied=e.target.dataset.ca},true);
  });
  await trader.goto(gm+'/follow');
  const stamp=await trader.evaluate(()=>performance.timeOrigin);
  const inject=async (chain,address,symbol,name)=>trader.evaluate(({chain,address,symbol,name})=>{
    const row=document.createElement('div');
    row.setAttribute('data-sentry-component','TrackerListItem');
    row.innerText=symbol;
    row.__reactFiber$fixture={memoizedProps:{record:{base_name:name,base_symbol:symbol,base_address:address,
      chain,side:'buy',maker:'fixture-maker',timestamp:Math.floor(Date.now()/1000)}}};
    document.body.append(row);
  },{chain,address,symbol,name});
  await inject('robinhood',ca,'INTERA','Intera Network');
  await inject('sol',sol,'PINGU','小企鹅');
  await trader.waitForSelector('[data-gdh-track-name="小企鹅"]');
  await main.bringToFront();
  await main.waitForFunction(()=>document.querySelectorAll('.gdh-track-links a').length===4);
  assert.equal(await main.locator('#neg .gdh-track-links').count(),0);
  assert.equal(await main.locator('.em-body + .gdh-track-links a').getAttribute('href'),gm+'/sol/token/'+sol);
  assert.equal(await main.locator('.card').first().locator('.gdh-track-links a').count(),1);
  assert.ok(await main.evaluate(()=>[...document.querySelectorAll('.gdh-track-links')].every(r=>r.scrollWidth<=r.clientWidth+1)));
  const items=await worker.evaluate(async()=>(await chrome.storage.session.get('gdhTrackedTokensV1:regular'))['gdhTrackedTokensV1:regular']);
  assert.equal(items.length,2);
  for(const item of items)assert.deepEqual(Object.keys(item).sort(),['address','chain','name','symbol','until']);
  if(process.env.TRACK_PREVIEW)await main.screenshot({path:process.env.TRACK_PREVIEW,clip:{x:12,y:6,width:300,height:465}});
  await main.evaluate(()=>{
    const el=document.querySelector('.card:first-child .body');
    el.classList.add('dc-bilingual');
    el.innerHTML='<span class="dc-original">$INTERA launches</span><div class="translation">Intera Network 上线</div>';
  });
  await main.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const firstCard=main.locator('.card').first();
  assert.equal(await firstCard.locator('.gdh-track-links a').count(),1);
  assert.equal(await firstCard.locator('.body + .gdh-track-links button').getAttribute('data-ca'),ca);
  await main.evaluate(()=>{ document.querySelector('.card:first-child .body').classList.add('dc-show-original'); });
  assert.equal(await firstCard.locator('.gdh-track-links a').count(),1);
  await main.locator('.gdh-track-links button').first().click();
  assert.equal(await main.evaluate(()=>window.copied),ca);
  await main.locator('.gdh-track-links a').first().click();
  await trader.waitForURL(gm+'/robinhood/token/'+ca);
  assert.equal(await trader.evaluate(()=>performance.timeOrigin),stamp);
  assert.equal(ctx.pages().length,2);
  await inject('base','0x'+'f'.repeat(40),'INTERA','Another Intera');
  await trader.waitForSelector('[data-gdh-track-name="Another Intera"]');
  await main.bringToFront();
  await main.waitForFunction(()=>document.querySelectorAll('.card:first-child .gdh-track-links a').length===2);
  assert.equal(await main.locator('.card[data-source=tg] .body + .gdh-track-links a').count(),1);
  // Full native recycler data must work even if the target row is not mounted.
  await trader.evaluate(()=>{
    const table=document.createElement('div');
    table.className='g-table-recycler-scroll';
    const record={chain:'eth',base_token:{address:'0x'+'d'.repeat(40),symbol:'GHOST',name:'Hidden Gem'},
      side:'sell',maker:'fixture',timestamp:Math.floor(Date.now()/1000)};
    const invalid={...record,base_token:{address:'invalid',symbol:'GHOST'}};
    const data=[record,invalid];
    table.__reactFiber$fixture={type:{render(){}},memoizedProps:{'data-sentry-component':'TrackerList',
      data,itemHeight:45,renderItem(){},itemKey(){}}};
    document.body.appendChild(table);
    document.dispatchEvent(new Event('gdh-track-request'));
  });
  await main.evaluate(()=>{ document.querySelector('.wechat-text').firstChild.data='今天 $GHOST 出现了，Hidden Gem。'; });
  const ghost=main.locator('.wechat-text + .gdh-track-links a');
  await main.waitForFunction(()=>document.querySelector('.wechat-text + .gdh-track-links a')?.href.endsWith('/eth/token/0x'+'d'.repeat(40)));
  assert.equal(await ghost.count(),1);
  assert.equal(await ghost.getAttribute('href'),gm+'/eth/token/0x'+'d'.repeat(40));
  await main.evaluate(()=>{ document.querySelector('.wechat-text').firstChild.data='无关信息'; });
  await main.waitForFunction(()=>!document.querySelector('.wechat-text + .gdh-track-links'));
  await worker.evaluate(()=>chrome.storage.local.set({enabled:false}));
  await main.waitForFunction(()=>!document.querySelector('.gdh-track-links'));
  assert.ok((await main.locator('.body').first().innerText()).includes('$INTERA'));
  assert.ok(!requests.some(url=>url.includes('/search_v3')));
  console.log('PASS native GMGN trade → local token projection → X, TG, quote, WeChat; exact name, $ticker, duplicates, ambiguous contracts, copy, same-tab route and cleanup');
} finally {await ctx.close();}
