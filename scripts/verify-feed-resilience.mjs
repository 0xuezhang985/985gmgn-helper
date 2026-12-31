import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../background.js',import.meta.url),'utf8');
const audit=fs.readFileSync(new URL('./verify-audit-fixes.mjs',import.meta.url),'utf8');
const extract=vm.runInNewContext(audit.slice(audit.indexOf('function extractFunction('),audit.indexOf('function evaluate('))+';extractFunction',{assert});
let checks=0;const pass=n=>console.log(`PASS ${++checks}: ${n}`);
const d=vm.createContext({URL,TRACKING_FEED_BURST_MS:20000});
for(const name of ['trackingFeedComparableId','trackingFeedNormalizedAddress','trackingFeedBurstDuplicate','trackingFeedDuplicate','dedupeTrackingFeedEvents','pumpFeedChainSlug','monitorFeedImageUrl','slimPumpEvent'])vm.runInContext(extract(source,name),d);
const a={key:'event-1',source:'pump',chain:'bsc',type:'buy',tx:'0x'+'a'.repeat(64),addr:'0x'+'b'.repeat(40),pumpWallet:'0x'+'c'.repeat(40),ts:1700000000000,usd:1000};
for(const patch of [{addr:'0x'+'d'.repeat(40)},{pumpWallet:'0x'+'e'.repeat(40)},{type:'sell'},{chain:'eth'},{source:'fomo'}])assert.equal(d.dedupeTrackingFeedEvents([a,{...a,...patch}]).length,2);
pass('different tokens, makers, sides, chains and sources survive the same transaction');
assert.equal(d.dedupeTrackingFeedEvents([a,{...a,usd:1001}]).length,1);
assert.equal(d.dedupeTrackingFeedEvents([a,{...a,key:'event-replayed',usd:1001}]).length,1);
assert.equal(d.trackingFeedDuplicate({...a,key:''},{...a,key:'',tx:a.tx.toUpperCase().replace('0X','0x')}),true);
assert.equal(d.trackingFeedDuplicate({...a,key:'',tx:''},{...a,key:'',tx:'',ts:a.ts+1000}),true);
assert.equal(d.trackingFeedDuplicate({...a,key:''},{...a,key:'',tx:'0x'+'f'.repeat(64)}),false);
pass('replays and legacy fallback dedupe without merging separate confirmed transactions');
// Exercise the actual display filters, not a test-only replacement.
for (const site of ['gmgn', 'debot']) {
  const content = fs.readFileSync(new URL(site === 'gmgn' ? '../content.js' : '../debot-content.js', import.meta.url), 'utf8');
  const c = vm.createContext({ settings: { enableFomoFeed: true, enablePumpFeed: true },
    GdhMonitorFeedFilters: { typeShown: () => true }, monitor985ChannelPrefs: {}, monitorFomoCfg: {}, monitorPumpCfg: {}, monitorFomo: {}, monitorPump: {},
    fomoFeedEvents: [], pumpFeedEvents: [], fomoEvents: [], pumpEvents: [], mutedWalletTokens: new Set(),
    fomoFeedEventAllowed: () => true, pumpFeedEventAllowed: () => true, fomoAllowed: () => true, pumpAllowed: () => true,
    blockedTokenSet: () => new Set(), TRACKING_FEED_BURST_MS: 20000, FOMO_FEED_RENDER_CAP: 40, FEED_RENDER_CAP: 40 });
  const names = site === 'gmgn'
    ? ['trackingFeedNormalizedAddress', 'walletTokenKey', 'trackingFeedNormalizedTx', 'trackingFeedEventIdentity', 'trackingFeedBurstDuplicate', 'trackingFeedIsNativeDuplicate', 'visibleTrackingFeedEvents']
    : ['safeText', 'normalizeAddress', 'eventIdentity', 'isNativeDuplicate', 'visibleFeedEvents'];
  for (const name of names) vm.runInContext(extract(content, name), c);
  const visible = site === 'gmgn' ? c.visibleTrackingFeedEvents : c.visibleFeedEvents;
  for (const patch of [{ addr: '0x' + 'd'.repeat(40) }, { pumpWallet: '0x' + 'e'.repeat(40) }, { type: 'sell' }, { chain: 'eth' }]) {
    const events = d.dedupeTrackingFeedEvents([a, { ...a, ...patch, key: 'other-leg' }]);
    c.pumpFeedEvents = c.pumpEvents = events;
    assert.equal(visible().length, 2, `${site}: display must retain ${Object.keys(patch)}`);
    const native = { tx: a.tx, addr: a.addr, maker: a.pumpWallet, side: a.type, chain: a.chain, ts: a.ts, usd: a.usd };
    const kept = visible([native]);
    assert.equal(kept.length, 1, `${site}: native match hides only its own trade leg`);
    assert.equal(kept[0].key, 'other-leg');
    if (site === 'gmgn') {
      c.mutedWalletTokens.add(c.walletTokenKey(a.pumpWallet, a.chain, a.addr));
      assert.deepEqual([...visible()].map(e => e.key), patch.type ? [] : ['other-leg'], 'wallet mute applies to both sides of just the selected wallet, chain and token');
      c.mutedWalletTokens.clear();
    }
  }
  c.pumpFeedEvents = c.pumpEvents = [a, { ...a, key: 'replay' }];
  assert.equal(visible().length, 1, `${site}: replay with a new key remains deduplicated`);
  pass(`${site}: backend-to-visible-list scopes every trade leg and native-row match`);
}
const mint = 'HbF1o9Mgwibv9JcQzEVUs52d9z1ibYQpdx8bY8Ntpump';
const origin = 'https://www.985monitor.xyz';
const picture = '/api/trade-icon?chain=solana&ca=' + mint;
d.FOMO_FEED_TYPE = {FOMO_BUY:'buy'};
d.FOMO_CHAIN_SLUG = {solana:'sol'};
vm.runInContext(extract(source, 'slimFomoEvent'), d);
const fomo = d.slimFomoEvent({eventType:'FOMO_BUY',ts:a.ts,tokenImage:picture,chainName:'Solana',
  tokenAddress:mint,avatar:'/media-cache/wallet-123.webp'});
assert.equal(fomo.img,origin+picture);
assert.equal(fomo.avatar,origin+'/media-cache/wallet-123.webp');
const trade = {side:'sell',chain:'sol',mint,wallet:a.pumpWallet,tx:a.tx,avatar:'/pump-avatars/person.png'};
const pump = (image, tokenImage) => d.slimPumpEvent({eventType:'PUMP_TRADE',ts:a.ts,tokenImage,content:{pumpTrade:{...trade,image}}});
assert.equal(pump(picture).img,origin+picture);
assert.equal(pump('',picture).img,origin+picture);
assert.equal(pump('https://cdn.fomo.family/coin.png',picture).img,origin+picture);
assert.equal(pump('https://cdn.test/coin.png',picture).img,'https://cdn.test/coin.png');
assert.equal(pump(picture).avatar,origin+'/pump-avatars/person.png');
for (const path of ['//bad.test/p.png','/api/unrelated','/media-cache/../admin','/pump-avatars/user.png','javascript:alert(1)']) {
  assert.equal(pump(path).img,'');
}
pass('985 media paths: Pump and FOMO coin, trader, top-level fallback and invalid paths');
const raw={eventType:'PUMP_TRADE',ts:a.ts,content:{pumpTrade:{side:'buy',chain:'bsc',chainId:56,tokenAddress:a.addr,wallet:a.pumpWallet,tx:a.tx}}};
const one=d.slimPumpEvent(raw),two=d.slimPumpEvent({...raw,content:{pumpTrade:{...raw.content.pumpTrade,side:'sell'}}});
assert.ok(one&&two);assert.notEqual(one.key,two.key);pass('Pump events without upstream IDs get distinct stable keys per trade leg');
function refreshFixture(failWrite=false,failTab=false){const stored={gdhRunningVersion:'old',gdhMonitorSyncBridgeV2:true},calls=[];const c=vm.createContext({RUNNING_VERSION_KEY:'gdhRunningVersion',cleanupLegacyBrewPageUi:async()=>calls.push('cleanup'),chrome:{runtime:{getManifest:()=>({version:'new'})},storage:{local:{get:async()=>({...stored}),set:async p=>{calls.push('write');if(failWrite)throw Error('disk full');Object.assign(stored,p);}}},scripting:{executeScript:async()=>[{result:true}]},tabs:{query:async()=>[{id:1},{id:2}],reload:async id=>{calls.push(id);if(failTab&&id===2)throw Error('closed tab');}}}});vm.runInContext(extract(source,'refreshSupportedTabsAfterVersionChange'),c);return {c,calls,stored};}
for(const failWrite of [true,false])for(const failTab of [true,false]){const h=refreshFixture(failWrite,failTab);await h.c.refreshSupportedTabsAfterVersionChange();await h.c.refreshSupportedTabsAfterVersionChange();assert.equal(h.calls.filter(x=>typeof x==='number').length,failWrite?0:2);assert.equal(h.calls[0],'write');}
pass('failed storage causes zero page reloads; successful/partial refresh is attempted only once per version');
const flush=async()=>{for(let i=0;i<40;i++)await Promise.resolve();};
function sseFixture(store={},options={}){let now=1800000000000,id=0;const timers=new Map(),state={fetches:0,store};class Clock extends Date{static now(){return now;}}const c=vm.createContext({URL,AbortController,TextDecoder,Date:Clock,FOMO_SSE_URL:'https://fixture.invalid/events',fomoSseAbort:null,fomoSseGeneration:0,fomoSseBackoff:5000,fomoSseReconnectTimer:0,fomoSseRetryAt:0,fomoSseRetryReady:null,monitor985LastEventId:'',monitor985Session:async()=>({token:'fixture'}),refreshMonitor985Config:async()=>{},monitor985SessionIsCurrent:async()=>true,monitor985AuthHeaders:()=>({}),chrome:{storage:{local:{get:async()=>({...store}),set:async p=>Object.assign(store,p),remove:async k=>delete store[k]}}},fetch:async(_url,req)=>{state.fetches++;if(options.hang)return new Promise((_r,j)=>req.signal.addEventListener('abort',()=>j(Error('aborted'))));if(options.network)throw Error('offline');return {ok:false,status:429,headers:{get:()=>options.date?new Date(now+90000).toUTCString():'300'}};},setTimeout:(f,ms)=>{timers.set(++id,{f,at:now+ms});return id;},clearTimeout:id=>timers.delete(id)});for(const n of ['scheduleFomoSseReconnect','restartFomoSse','connectFomoSse'])vm.runInContext(extract(source,n),c);state.c=c;state.timers=timers;state.advance=async ms=>{now+=ms;for(const [k,t]of [...timers])if(t.at<=now){timers.delete(k);t.f();}await flush();};return state;}
const h=sseFixture();await h.c.connectFomoSse();await h.c.connectFomoSse();assert.equal(h.fetches,1);assert.equal(h.timers.size,1);assert.equal(h.store.monitor985SseRetryAtV1,1800000300000);await h.advance(299999);await h.c.connectFomoSse();assert.equal(h.fetches,1);await h.advance(1);assert.equal(h.fetches,2);pass('Retry-After seconds block polls until deadline with exactly one reconnect timer');
const restarted=sseFixture({monitor985SseRetryAtV1:1800000300000});await restarted.c.connectFomoSse();assert.equal(restarted.fetches,0);await restarted.advance(300000);assert.equal(restarted.fetches,1);pass('worker recreation retains the server cooldown');
const httpDate=sseFixture({}, {date:true});await httpDate.c.connectFomoSse();assert.equal(httpDate.store.monitor985SseRetryAtV1,1800000090000);pass('HTTP-date Retry-After is honored');
const offline=sseFixture({}, {network:true});await offline.c.connectFomoSse();await offline.c.connectFomoSse();assert.equal(offline.fetches,1);await offline.advance(5000);assert.equal(offline.fetches,2);assert.equal(offline.store.monitor985SseRetryAtV1,1800000015000);pass('network failures use exponential backoff without polling bypass');
const parallel=sseFixture({}, {hang:true});const requests=[parallel.c.connectFomoSse(),parallel.c.connectFomoSse(),parallel.c.connectFomoSse()];await flush();assert.equal(parallel.fetches,1);vm.runInContext('fomoSseGeneration++;fomoSseAbort.abort()',parallel.c);await Promise.all(requests);assert.equal(parallel.timers.size,0);pass('parallel wakeups create one connection and cancelled generations cannot reconnect');
console.log(`Resilience regressions: ${checks} checks passed.`);
