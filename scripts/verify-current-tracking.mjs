// Public catalog contract and current GMGN markup. No user accounts or network.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const read = n => fs.readFileSync(new URL('../' + n, import.meta.url), 'utf8').replace(/\r\n/g,'\n');
const content = read('content.js'), worker = read('background.js'), manifest = JSON.parse(read('manifest.json'));
const take = n => { const i = content.indexOf('  function '+n+'('); assert(i >= 0, n); return content.slice(i,content.indexOf('\n  }',i)+4); };
const start = worker.indexOf('const STONKFUN_RWA_CATALOG_URL');
const stop = worker.indexOf('\n}',worker.indexOf('async function fetchStonkfunRwaCatalog()',start))+2;
const quoteMint='1'.repeat(32);
let count=0, fail=false, now=1800000000000;
const ctx=vm.createContext({AbortController,setTimeout,clearTimeout,Date:{now:()=>now},fetch:async(url,opts)=>{
  assert.equal(url,'https://stonkfun.xyz/api/quote-tokens');
  assert.equal(opts.credentials,'omit');assert.equal(opts.redirect,'error');assert(opts.signal);
  count++;if(fail)throw Error('offline');
  return {ok:true,json:async()=>({quoteTokens:[{quoteMint,symbol:'SPYX',category:'xstock',decimals:8},{quoteMint,symbol:'NO',category:'custom'}]})};
}});
vm.runInContext(worker.slice(start,stop),ctx);
assert.deepEqual(manifest.host_permissions.filter(x=>x.includes('stonkfun')),['https://stonkfun.xyz/*']);
const [a,b]=await Promise.all([ctx.fetchStonkfunRwaCatalog(),ctx.fetchStonkfunRwaCatalog()]);
assert.equal(count,1);assert.equal(a.assets.length,1);assert.equal(b.assets[0].address,quoteMint);
await ctx.fetchStonkfunRwaCatalog();assert.equal(count,1);
now+=16*60000;fail=true;assert.equal((await ctx.fetchStonkfunRwaCatalog()).stale,true);
console.log('PASS exact origin; no credentials; cache, in-flight and offline fallback');
const browser=await chromium.launch({headless:true});
try {
 const page=await browser.newPage({viewport:{width:800,height:980}});const errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(4000);
 await page.setContent(`<body style="color:#ddd;background:#121418;font:12px system-ui">
 <div id="case" style="width:260px">
 <div id="card" data-sentry-component="TrackerListItem" style="padding:12px;display:flex;gap:4px">
  <div data-testid="follow-tracking-row-maker" style="display:flex;min-width:0;gap:2px"><span style="display:flex;align-items:center;min-width:0">
  <a style="color:#ddd">一个非常长的名字测试行内星标</a><i style="flex:none">✎</i></span></div>
  <div style="flex:none"><span data-testid="follow-tracking-row-side">建仓</span> +20%</div><time>1m</time>
 </div>
 <div id="feed" class="gdh-fomofeed"><div class="gdh-fomofeed__r1"><span class="gdh-fomofeed__name">Pump Trader</span><span>买入</span></div></div>
 <div id="table" style="width:95px;display:flex"><div data-testid="follow-tracking-row-maker" style="display:flex;min-width:0"><a style="color:#ddd">Table name long</a></div></div>
 </div></body>`);
 await page.addStyleTag({content:read('styles.css')});
 await page.addScriptTag({content:read('buy-strategies.js')});
 await page.addScriptTag({content:`
 const SPECIAL_COLOR_PALETTE=['#ffb43a'],TRACKER_MAKER_CELL='[data-testid="follow-tracking-row-maker"]';
 const specialWalletMap=new Map(), activeWalletRules=new Map(), calls=[], settings={};
 const GdhMonitorFeedFilters={cardChanged:()=>false};
 const applyFomoFeedTableLayout=()=>{},applyTrackerTokenRelation=()=>{},applyTrackerSideColor=()=>{},trackerRowSide=()=>'',fomoFeedRelTime=()=>'1m';
 ${content.match(/const EVM_ADDR_RE = [^;]+;/)[0]}
 ${content.match(/const SOL_ADDR_RE = [^;]+;/)[0]}
 window.jumps=0;
 function toggleSpecialWallet(a,label){calls.push([a,label]);specialWalletMap.set(a,{color:'#ffb43a'});}
 function openColorPalette(a){calls.push([a]);}
 ${['hexToRgba','applySwatchColor','ensureStarButton','applySpecialState','specialWalletColor','isSpecialWallet','rowWalletLink','extractRowWalletAddress','extractRowWalletLabel','normalizeWalletAddress','walletAddressFromHref','syncTrackerStar','syncFeedStar','fomoFeedCardFor','findCardActionContainer'].map(take).join('\n')}
 `});
 await page.evaluate(()=>{
   window.A='0x'+'a'.repeat(40);window.B='0x'+'b'.repeat(40);
   for(const id of ['card','table','feed']){
     const el=document.getElementById(id),link=el.querySelector('a');
     if(link)link.href='/bsc/address/'+A;
     el.onclick=()=>jumps++;
     syncTrackerStar(el,A,'测试');
   }
 });
 for (const id of ['#card','#table','#feed']){
   const star=page.locator(id+' .gdh-star-button');
   assert.equal(await star.count(),1);
   assert(await star.evaluate(el=>Number(getComputedStyle(el).opacity)>.5 && el.previousElementSibling.matches('a,.gdh-fomofeed__name') && el.getBoundingClientRect().width>=14));
 }
 assert(await page.evaluate(()=>{
   const other=document.createElement('a');other.href='/bsc/address/'+B;other.textContent='其他';other.hidden=true;card.prepend(other);
   const ok=extractRowWalletAddress(card)===A && extractRowWalletLabel(card).startsWith('一个非常长');
   other.remove();return ok;
 }));
 await page.locator('#card .gdh-star-button').click();
 await page.evaluate(()=>syncTrackerStar(card,A,'测试'));
 assert.equal(await page.locator('#card .gdh-star-button').innerText(),'★');
 await page.locator('#card .gdh-color-button').click();
 assert.equal(await page.evaluate(()=>jumps),0);
 await page.evaluate(()=>{
   const a=card.querySelector('a'); const other=a.cloneNode(true);other.href='/bsc/address/'+B;a.replaceWith(other);syncTrackerStar(card,B,'乙');
   const cache=new Map([['test',feed]]);
   syncTrackerStar(feed,'','');
   const ev={key:'test',source:'pump',pumpWallet:A,name:'Buyer A'};
   fomoFeedCardFor(ev,cache);
   if(!feed.querySelector('.gdh-color-button'))throw Error('Expected starred wallet on first render');
   settings.enableSpecialWallet=false;fomoFeedCardFor(ev,cache);
   if(feed.querySelector('.gdh-star-button'))throw Error('Expected respect for master switch');
   settings.enableSpecialWallet=true;fomoFeedCardFor(ev,cache);
   if(!feed.querySelector('.gdh-star-button'))throw Error('Expected restored star');
   fomoFeedCardFor({...ev,pumpWallet:''},cache);
 });
 assert.equal(await page.locator('#feed .gdh-star-button,#feed .gdh-color-button,#card .gdh-color-button').count(),0);
 await page.locator('#card .gdh-star-button').click();
 assert(await page.evaluate(()=>calls[2][0]===B&&calls[2][1]==='乙'&&calls.length===3&&jumps===0));
 assert.deepEqual(errors,[]);
 console.log('PASS 260px card, narrow table, wallet feed, no-wallet recycle, toggle, swatch and no navigation');
} finally {await browser.close();}
