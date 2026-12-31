// Real Chromium MV3 messaging and tab APIs; no live accounts, network or orders.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import filters from '../monitor-feed-filters.js';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const read = name => fs.readFileSync(new URL('../' + name, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const bg = read('background.js'), ui = read('content.js'), debot = read('debot-bridge.js');
const section = (src, start, end) => {
  const i = src.indexOf(start), j = src.indexOf(end, i + 1);
  assert.ok(i >= 0 && j > i, start);
  return src.slice(i, j);
};
const routing = section(bg, '// BEGIN 985 TRADE ROUTING', '// END 985 TRADE ROUTING');
const tokenA = '0x' + 'ab'.repeat(20), tokenB = '0x' + 'cd'.repeat(20);
const sol = 'So11111111111111111111111111111111111111112';
const gm = 'https://gmgn.ai/', db = 'https://debot.ai/', monitor = 'https://www.985monitor.xyz/';
const first = gm + 'sol/token/' + sol, second = gm + 'bsc/token/' + tokenA;
const choose = vm.runInNewContext(routing + ';selectTradeTab', { temporaryMarketTabs: new Set([99]) });
const source = { id: 1, windowId: 1, splitViewId: 4, incognito: false };
const tab = (id, url, opts = {}) => ({ ...source, id, url, splitViewId: -1, lastAccessed: id, ...opts });
const pick = (tabs, from = source, chain = 'sol') => choose(tabs, from, chain)?.tab.id;
assert.equal(pick([tab(2, gm), tab(3, db, { splitViewId: 4 })]), 3);
assert.equal(pick([tab(2, gm), tab(3, db)]), 2);
assert.equal(pick([tab(2, gm, {windowId: 9}), tab(3, db)]), 3);
assert.equal(pick([tab(2, gm, {windowId: 8}), tab(3, db, {windowId: 9})]), 2);
assert.equal(pick([tab(5, gm), tab(3, gm)], { ...source, splitViewId: -1 }), 5);
assert.equal(choose([tab(2, gm)], { ...source, splitViewId: -1 }, 'sol').split, false);
assert.equal(pick([tab(2, db)], source, 'arbitrum'), undefined);
assert.equal(pick([tab(2, db, {incognito:true}), tab(99, gm), tab(4, gm, {pendingUrl:monitor})]), undefined);
assert.equal(pick([tab(2, '', {pendingUrl:db})]), 2);
assert.deepEqual(filters.tradeToken(first), {chain:'sol', address:sol});
assert.equal(filters.tradeToken(gm + 'arb/token/' + tokenB).chain, 'arbitrum');
for (const url of [first+'?next=bad', first+'#x', first+'/buy', gm+'sol/token/'+tokenA, gm+'eth/token/'+sol,
  gm+'unknown/token/'+tokenA, first.replace('gmgn.ai','gmgn.ai.example.org'), db+'token/bsc/'+tokenB]) {
  assert.equal(filters.tradeToken(url), null);
}
console.log('PASS split, window and platform priority, recent tab, isolation, chain and address validation');

// The GMGN projection must not leak wallet data or cross browsing modes.
{
  let now = 1;
  const db = {}, notified = [], prefs = {};
  const index = vm.runInNewContext(section(bg,'const QUICK_985_ORIGINS =','function quickProfileHandle(') +
    section(bg,'// BEGIN 985 TRACKED TOKEN INDEX','// END 985 TRACKED TOKEN INDEX') + ';updateTrackedTokens', {
    URL, Date:{now:()=>now}, GdhMonitorFeedFilters:filters, chrome:{runtime:{id:'test'},
      storage:{local:{get:async()=>prefs},session:{get:async()=>db, set:async obj=>Object.assign(db,obj)}},
      tabs:{query:async()=>[{id:1,incognito:true},{id:2,incognito:false}],
        sendMessage:async id=>notified.push(id)}
    }
  });
  const from = (url,incognito=false)=>({id:'test',url,frameId:0,tab:{id:3,url,incognito}});
  const readIndex = incognito => index({type:'985-track-read'},from(monitor,incognito));
  const publish = (tokens,source=from(gm))=>index({type:'985-track-publish',tokens},source);
  const row = n=>({chain:'eth', address:'0x'+n.toString(16).padStart(40,'0'),symbol:'T'+n, maker:'private'});
  await publish([row(1)],from(monitor));
  await publish([row(1)],{...from(gm),frameId:2});
  await publish([{...row(1),symbol:'<bad>'},{...row(2),address:'bad'}]);
  assert.equal((await readIndex(false)).length,0);
  await Promise.all([publish(Array.from({length:300},(_,i)=>row(i))),publish([row(300)])]);
  const all=await readIndex(false);
  assert.equal(all.length,300);
  assert.equal(all.some(t=>t.symbol==='T0'||'maker' in t),false);
  assert.equal(all.some(t=>t.symbol==='T300'),true);
  assert.equal((await readIndex(true)).length,0);
  assert.deepEqual(notified,[2,2]);
  await publish([row(401)],from(gm,true));
  assert.equal((await readIndex(true))[0].symbol,'T401');
  assert.equal(notified.at(-1),1);
  await publish([{...row(401),logo:'https://gmgn.ai.fake.test/image.png',counts:[1,2,3,4,5,'maker'],at:1,validTo:3600001}],from(gm,true));
  const unsafe=(await readIndex(true))[0];
  assert.equal(unsafe.logo,'');
  assert.equal(unsafe.counts.length,0);
  const feed = {...row(402),at:now};
  await index({type:'985-track-publish',tokens:[],monitor:[feed],scope:'test-1'},from(gm));
  const scoped = scope=>index({type:'985-track-read',scope},from(monitor));
  assert.ok((await scoped('test-1')).some(t=>t.symbol==='T402'));
  assert.ok(!(await scoped('test-2')).some(t=>t.symbol==='T402'));
  assert.ok(!(await readIndex(false)).some(t=>t.symbol==='T402'));
  now+=3600001;
  assert.equal((await readIndex(true)).length+(await readIndex(false)).length,0);
  prefs.trackedCaMinutes=180;
  await publish([{...row(403),at:now}]);
  now+=3600001;
  assert.deepEqual(Array.from(await readIndex(false),t=>t.symbol),['T403']);
  prefs.trackedCaMinutes=15;
  assert.equal((await readIndex(false)).length,0);
  console.log('PASS tracked index sender, cap, serialized merge, validation, isolation, expiry');
}

// Chromium has no tabs API to create a split. Exercise the real dispatcher with
// synthetic split metadata, including the no-focus rule and a create race.
const tabList = [tab(2,gm),tab(3,db,{splitViewId:4})], routes = [], activated = [];
const sender = {id:'test',url:monitor,tab:{...source,url:monitor},frameId:0};
const queued = vm.runInNewContext(section(bg, 'const QUICK_985_ORIGINS =', 'function quickProfileHandle(') +
  routing + ';queueMonitorTrade', {
  URL, GdhMonitorFeedFilters:filters, temporaryMarketTabs:new Set(), setTimeout, clearTimeout,
  chrome:{runtime:{id:'test'}, tabs:{
    get:async()=>sender.tab,query:async()=>tabList.slice(),
    update:async id=>activated.push(id),
    create:async ({url})=>{ await new Promise(resolve=>setTimeout(resolve,10));tabList.push(tab(7,url)); },
  }, scripting:{executeScript:async({target,args})=>{routes.push([target.tabId,...args]);return [{result:true}];}}},
});
assert.equal(await queued({href:first},{...sender,frameId:1}),false);
assert.equal(await queued({href:first},{...sender,url:'https://example.org/'}),false);
assert.equal(await queued({href:first},sender),true);
assert.deepEqual(routes,[[3,false,'sol',sol]]);
assert.deepEqual(activated,[]);
tabList.length=0;
assert.deepEqual(await Promise.all([first,second].map(href=>queued({href},sender))),[true,true]);
assert.equal(tabList.length,1);
assert.deepEqual(routes.at(-1),[7,true,'bsc',tokenA]);
console.log('PASS only trusted 985 frame, split holds focus, rapid clicks create just one tab');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), '985-trade-links-'));
const write = (file, data) => fs.writeFileSync(path.join(dir, file), data);
write('manifest.json', JSON.stringify({manifest_version:3, name:'985 offline routing', version:'1.0.0',
  permissions:['storage','scripting'], host_permissions:[gm+'*',db+'*',monitor+'*'],
  background:{service_worker:'bg.js'}, content_scripts:[
    {matches:[monitor+'*'], js:['monitor-feed-filters.js','ui.js']},
    {matches:[db+'*'], js:['debot.js'], world:'MAIN',run_at:'document_start'},
  ]}));
write('monitor-feed-filters.js', read('monitor-feed-filters.js'));
write('ui.js', section(ui, '// BEGIN 985 TRADE LINKS','// END 985 TRADE LINKS'));
write('debot.js', section(debot, 'function navigateTokenRoute(', 'function start()') +
  "document.addEventListener('gdh-debot-navigate', navigateTokenRoute);");
write('bg.js', [
  "importScripts('monitor-feed-filters.js');const temporaryMarketTabs=new Set();",
  section(bg, 'async function waitForMarketTab(', 'function brewMarketValue('),
  section(bg, 'const QUICK_985_ORIGINS =', 'function quickProfileHandle('),
  routing,
  section(bg, 'chrome.runtime.onMessage.addListener((message, sender, sendResponse)', "if (message?.type === 'gdh-xxyy-resources')"),
  '});',
].join('\n'));
const ctx = await chromium.launchPersistentContext('', {headless:true, executablePath:chromium.executablePath(),
  args:['--disable-extensions-except='+dir,'--load-extension='+dir,'--host-resolver-rules=MAP * ~NOTFOUND']});
try {
  ctx.setDefaultTimeout(6500);
  await ctx.route('**/*', route => route.fulfill({contentType:'text/html', body:'<html lang="zh-CN"><body>' +
    '<a class="fomo-trade-btn" href="'+first+'" target="_blank"><span>交易</span></a> '+
    '<a class="ca-trade-btn" href="'+second+'" target="_blank">CA</a> '+
    '<a class="ca-trade-btn" id="other" href="https://flap.sh/coin/test" target="_blank">Flap</a>'+
    '<script>document.addEventListener("click",e=>e.stopPropagation(),true);window.calls=[];'+
    'window.next={router:{push:async url=>{calls.push(url); history.pushState({},"",url);return true}}};'+
    'window.addEventListener("popstate",()=>calls.push(location.pathname))</script></body></html>'}));
  const worker = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
  const page = ctx.pages()[0];
  await page.goto(monitor);
  const trade = page.locator('a.fomo-trade-btn span'), ca = page.locator('a.ca-trade-btn:not(#other)');
  const ready = p => p.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true)))));
  await ready(page);
  const active = async origin => {
    for (let i=0;i<60;i++) {
      if (await worker.evaluate(async o => (await chrome.tabs.query({active:true,lastFocusedWindow:true})).some(t=>t.url?.startsWith(o)),origin)) return;
      await new Promise(resolve => setTimeout(resolve, 30));
    }
    throw Error('tab not activated: '+origin);
  };
  const dbPage = await ctx.newPage();
  await dbPage.goto(db+'token/bsc/123_'+tokenB);
  const dbOrigin = await dbPage.evaluate(() => performance.timeOrigin);
  await page.bringToFront();
  await trade.click();
  await dbPage.waitForURL(db+'token/sol/123_'+sol);
  await active(db);
  assert.equal(await dbPage.evaluate(()=>performance.timeOrigin), dbOrigin);
  assert.deepEqual(await dbPage.evaluate(()=>calls), ['/token/sol/123_'+sol]);
  console.log('PASS DeBot only: native event, invite prefix, address case, no reload');
  const gmPage = await ctx.newPage();
  await gmPage.goto(gm+'follow');
  const gmOrigin = await gmPage.evaluate(()=>performance.timeOrigin);
  await page.bringToFront();
  await ca.click();
  await gmPage.waitForURL(second);
  await active(gm);
  await page.bringToFront(); await ca.click(); await active(gm);
  assert.equal(await gmPage.evaluate(()=>calls.length), 1);
  assert.equal(await gmPage.evaluate(()=>performance.timeOrigin), gmOrigin);
  assert.equal(await dbPage.evaluate(()=>calls.length), 1);
  assert.equal(ctx.pages().length,3);
  console.log('PASS GMGN preferred, same token does not push twice, original site not reloaded');
  // Exercise real isolated-world fetch + MV3 responses against synthetic GMGN
  // search fixtures. Never interact with a live account in this regression.
  const intera = '0x834727eb96df5ad1e0957cce260bf470f4f287c0';
  const wallet = '0x'+'12'.repeat(20), both = '0x'+'13'.repeat(20);
  const miss = '0x'+'14'.repeat(20), blocked = '0x'+'15'.repeat(20);
  const late = '0x'+'16'.repeat(20);
  const calls = [];
  await ctx.route('https://gmgn.ai/vas/api/v1/search_v3?*', async route => {
    const url = new URL(route.request().url()), address = url.searchParams.get('q');
    assert.equal(url.search, '?q='+address);
    assert.equal(route.request().method(),'GET');
    calls.push(address);
    if (address === blocked) return route.fulfill({status:429});
    const coin = chain => ({chain,address});
    const coins = address===intera || address===late ? [coin('robinhood')]
      : address===both ? [coin('eth'),coin('robinhood')]
      : [{address:both,chain:'base',symbol:address}];
    const wallets = [{address,chain:'base',last_active_time:0},
      {address,chain:'eth',last_active_time:address===miss?0:1234}];
    return route.fulfill({json:{code:0,data:{coins,wallets}}});
  });
  const add = async (id,address,source='twitter',text='') => page.evaluate(({id,address,source,text})=>{
    const el=document.createElement('article');
    el.className='card'; el.dataset.source=source;
    el.innerHTML='<blockquote class="em-body">'+text+'<mark class="token-ca-highlight">'+address+'</mark>'+
      '<a class="ca-trade-btn" id="'+id+'" data-ca="'+address+'" data-chain-pending="1" href="https://dexscreener.com/search?q='+address+'" target="_blank">交易</a></blockquote>';
    document.body.append(el);
  },{id,address,source,text});
  const result = (id,part) => page.waitForFunction(([id,part])=>document.getElementById(id)?.innerText.includes(part),[id,part]);
  await page.bringToFront();
  await add('private',intera,'wechat');
  await add('quote',intera,'twitter','$INTERA 在 Robinhood Chain 上线。合约地址：');
  await add('repeat',intera);
  await result('quote','Robinhood');
  await result('repeat','Robinhood');
  assert.ok((await page.locator('#private').getAttribute('href')).startsWith('https://dexscreener.com/'));
  assert.equal(await page.locator('#quote').getAttribute('href'),gm+'robinhood/token/'+intera);
  assert.deepEqual(calls,[intera]);
  await page.locator('#quote').click();
  await gmPage.waitForURL(gm+'robinhood/token/'+intera);
  assert.equal(await gmPage.evaluate(()=>performance.timeOrigin),gmOrigin);
  await page.bringToFront();
  await add('account',wallet);
  await result('account','查看钱包');
  assert.equal(await page.locator('#account').getAttribute('href'),gm+'eth/address/'+wallet);
  await add('multi',both);
  await add('hint',both,'twitter','Robinhood Chain: ');
  await result('multi','▾');
  await result('hint','Robinhood');
  await page.locator('#multi').click();
  assert.equal(await page.locator('#gdh-ca-options a').count(),2);
  await page.locator('#gdh-ca-options a').first().click();
  await gmPage.waitForURL(gm+'eth/token/'+both);
  assert.equal(await gmPage.evaluate(()=>performance.timeOrigin),gmOrigin);
  await page.bringToFront();
  await add('unknown',miss);
  await gmPage.waitForRequest('**/search_v3?q='+miss);
  await new Promise(resolve=>setTimeout(resolve,500));
  await add('newest',late);
  await page.locator('#newest').click();
  await gmPage.waitForURL(gm+'robinhood/token/'+late);
  await result('newest','Robinhood');
  await page.bringToFront();
  assert.ok((await page.locator('#unknown').getAttribute('href')).startsWith('https://dexscreener.com/'));
  await new Promise(resolve=>setTimeout(resolve,470));
  await add('limited',blocked);
  await gmPage.waitForRequest('**/search_v3?q='+blocked);
  await add('afterLimit',tokenB);
  await new Promise(resolve=>setTimeout(resolve,730));
  assert.deepEqual(calls,[intera,wallet,both,miss,late,blocked]);
  assert.ok((await page.locator('#limited').getAttribute('href')).startsWith('https://dexscreener.com/'));
  await page.evaluate(()=>document.querySelectorAll('.card').forEach(n=>n.remove()));
  await ca.click();await gmPage.waitForURL(second); await page.bringToFront();
  console.log('PASS exact contract before wallets, cross-chain, public quotes only, dedup, false positive, chain choice, unknown and 429');

  // Real 985 FOMO button -> MV3 worker -> GMGN MAIN bridge, without Next.
  const bridge = read('page-bridge.js');
  await gmPage.addScriptTag({content: '(()=>{\n' +
    section(bridge, '  const GDH_NAV_RE', '  let nativeBlacklistApi') +
    bridge.slice(bridge.indexOf("  document.addEventListener('gdh-navigate',"))});
  const rhOptimi = gm+'robinhood/token/0x8c401a14512a6c2e09ea047f00e03416b0121e18';
  const bscOptimi = gm+'bsc/token/0xca520000000000000000001212ee360046a87777';
  await gmPage.evaluate(()=>{
    delete window.next;
    const root = document.createElement('div');
    root.id='root'; document.body.append(root);
    const child=root.appendChild(document.createElement('div'));
    const router={state:{location:{pathname:location.pathname}},subscribe(){},createHref:path=>path,
      async navigate(path) {
        calls.push(path);
        await new Promise(resolve=>setTimeout(resolve,160));
        history.pushState({},'',path); this.state.location.pathname=path;
      }};
    child.__reactFiber$test={memoizedProps:{value:{basename:'/',static:false,router}}};
  });
  const via985 = async url=>{
    await page.bringToFront();
    await trade.evaluate((el,to)=>el.closest('a').href=to,url);
    await trade.click();
    await gmPage.waitForURL(url);
    await active(gm);
    assert.equal(await gmPage.evaluate(()=>performance.timeOrigin),gmOrigin);
    assert.equal(ctx.pages().length,3);
  };
  await via985(rhOptimi);
  await via985(bscOptimi);
  await via985(bscOptimi);
  assert.deepEqual(await gmPage.evaluate(()=>calls.slice(-2)),[new URL(rhOptimi).pathname,new URL(bscOptimi).pathname]);
  await via985(second);
  assert.equal(await page.locator('#gdh-trade-error').count(),0);
  console.log('PASS 985 FOMO reuses current React Router for Robinhood and BSC, no reload or duplicate');
  await trade.evaluate((el,to)=>el.closest('a').href=to,first);
  await gmPage.evaluate(()=>{ document.getElementById('root').remove(); window.next={}; });
  await page.bringToFront(); await trade.click();
  await page.waitForSelector('#gdh-trade-error');
  assert.equal(ctx.pages().length,3);
  assert.equal(gmPage.url(),second);
  assert.equal(await gmPage.evaluate(()=>performance.timeOrigin),gmOrigin);
  assert.equal(await page.evaluate(()=>{
    // Test the extension's isTrusted guard without letting a synthetic anchor open a native tab.
    let intercepted;
    window.addEventListener('click',e=>{intercepted=e.defaultPrevented; e.preventDefault();},{capture:true,once:true});
    document.querySelector('span').dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true}));
    return intercepted;
  }), false);
  assert.equal(ctx.pages().length,3);
  assert.equal(await dbPage.evaluate(()=>calls.length),1);
  console.log('PASS missing router does not navigate, reload or open a duplicate');
  await gmPage.close(); await dbPage.close();
  const opened = ctx.waitForEvent('page');
  await trade.click();
  const added = await opened;
  // Browser-created tabs may start loading before Playwright attaches the route;
  // the isolated resolver deliberately denies that request. Verify Chrome's URL
  // and then supply the same offline fixture for subsequent reuse checks.
  const created = await worker.evaluate(async () => (await chrome.tabs.query({active:true}))[0]);
  assert.equal(created.pendingUrl || created.url, first);
  await added.goto(first);
  const addedOrigin = await added.evaluate(()=>performance.timeOrigin);
  assert.equal(ctx.pages().length,2);
  await page.bringToFront(); await ca.click();
  await added.waitForURL(second);
  assert.equal(await added.evaluate(()=>performance.timeOrigin),addedOrigin);
  assert.equal(ctx.pages().length,2);
  console.log('PASS neither site: open GMGN once then reuse');
  const win = await worker.evaluate(async origin => {
    const [t] = await chrome.tabs.query({url:origin+'*'});
    return (await chrome.windows.create({tabId:t.id,focused:false})).id;
  },gm);
  await page.bringToFront(); await trade.click(); await added.waitForURL(first);
  await active(gm);
  assert.equal(await worker.evaluate(async()=> (await chrome.windows.getLastFocused()).id),win);
  assert.equal(ctx.pages().length,2);
  console.log('PASS another window: reuse the existing tab and focus its window');
  for (const [link,opts] of [[trade,{modifiers:['Control']}],[page.locator('#other'),{}]]) {
    await page.bringToFront();
    const next = ctx.waitForEvent('page'); await link.click(opts); await (await next).close();
    assert.equal(added.url(),first);
  }
  await worker.evaluate(()=>chrome.storage.local.set({enabled:false}));
  await page.bringToFront();
  const plain = ctx.waitForEvent('page'); await trade.click(); await (await plain).close();
  assert.equal(added.url(),first);
  console.log('PASS modifier, unrelated destination and disabled extension keep native opening');
} finally {
  await ctx.close();
  fs.rmSync(dir,{recursive:true,force:true});
}
