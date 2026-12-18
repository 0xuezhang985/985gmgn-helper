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
  await gmPage.evaluate(()=>{ window.next={}; });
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
