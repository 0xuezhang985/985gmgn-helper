import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const {createCollector,normalizeBoards}=createRequire(import.meta.url)('../server/fomo-rank-collector.cjs');
let n=0;const pass=s=>console.log(`PASS ${++n}: ${s}`);

// Browser-side retirement: no task, signal, legacy consent or connection can start a collection.
const source=fs.readFileSync(new URL('../background.js',import.meta.url),'utf8').replace(/\r\n/g,'\n');
function take(name) {
  const start=source.search(new RegExp('^(?:async )?function '+name+'\\(','m'));
  assert.ok(start>=0,name);
  const end=source.indexOf('\n}',start);
  assert.ok(end>start,name);
  return source.slice(start,end+2);
}
assert.doesNotMatch(source,/\/v2\/leaderboard|\/api\/(?:extension\/fomo-rank|fomo-ranks)|accept-fomo-update-notice|fomo-rank-collect|gdh-fomo-ranks|fomoRankUpdatedAt|FOMO_COLLECT_BOARDS|collectFomoRankTask|fomoRankCollectorEligible|ensureFomoRankSnapshot|applyFomoRankSnapshotToEvent/);
assert.match(source,/clearRetiredBoardState\(\)\.catch/);
assert.match(take('fomoFetchTrending'),/\/proxy\/trendingTokens/);
pass('扩展已移除公开榜单请求、采集任务、上传、旧授权与快照入口；热门币保留');

const old={
  enableFomoRankContribution:true, fomoRankCollectorConsentV1:{version:1,acceptedAt:1},
  fomoRankCollectorLastLeaseV1:'test', fomoRankSnapshotV1:{updatedAt:1,ranks:[]},
  fomoRankCollectorStatusV1:{status:'uploaded'},
};
const keep={enableFomoFeed:true,enableFomoTrending:true,enableFomoShareBadge:true,fomoTranslate:true,
  fomoToken:{fixture:true},specialWallets:[],monitor985SessionV1:{fixture:true}};
const store={...keep,...old},reads=[],removed=[],cleared=[];
let failOnce=true;
const local={
  async get(key){reads.push(key);return {[key]:store[key]};},
  async set(update){Object.assign(store,update);},
  async remove(keys){for(const key of [keys].flat()){removed.push(key);delete store[key];}},
};
const alarms={
  async getAll(){
    if(failOnce){failOnce=false;throw new Error('fixture: retry');}
    return ['985gmgn-fomo-rank-collect','985gmgn-fomo-keepalive','985gmgn-fomo-expiry','985gmgn-account-sync','985gmgn-update-check'].map(name=>({name}));
  },
  async clear(name){cleared.push(name);return true;},
};
const browser=vm.createContext({chrome:{storage:{local},alarms}});
vm.runInContext(take('clearRetiredBoardState'),browser);
await assert.rejects(browser.clearRetiredBoardState(),/fixture: retry/);
await browser.clearRetiredBoardState();
await browser.clearRetiredBoardState();
assert.deepEqual(cleared,['985gmgn-fomo-rank-collect']);
assert.deepEqual([...new Set(removed)].sort(),Object.keys(old).sort());
assert.deepEqual(store,{...keep,retiredBoardsClearedV1:true});
assert.ok(reads.every(k=>k==='retiredBoardsClearedV1'));
pass('不读取旧授权或缓存内容；只移除旧榜单键和专用闹钟，失败可重试，不重置会话及推送');

const endpoint='https://fixture.invalid/api/extension/events-stream';
const stream=[
  'event: fomo-ranks\ndata: {"event":{"ranks":[["fixture","all",2]]}}\n\n',
  'event: fomo-rank-collect\ndata: {"version":1,"id":"fixture"}\n\n',
  'id: 10\nevent: fomo\ndata: {"event":{"ts":123,"key":"one","eventType":"FOMO_BUY","symbol":"TEST","fomoRank":4,"fomoRankBoard":"all"}}\n\n',
  'id: 11\nevent: pump-trade\ndata: {"event":{"key":"two"}}\n\n',
].join('');
const calls=[],parsed=[],pumps=[];
Object.assign(store,old); // Even manually restored legacy flags are inert.
Object.assign(browser,{
  URL,AbortController,TextDecoder,FOMO_SSE_URL:endpoint,
  monitor985Session:async()=>({}),monitor985SessionIsCurrent:async()=>true,refreshMonitor985Config:async()=>{},
  monitor985AuthHeaders:(_,h)=>h,monitor985LastEventId:'9',
  fomoSseAbort:null,fomoSseReconnectTimer:0,fomoSseGeneration:0,fomoSseBackoff:5000,fomoSseRetryAt:0,fomoSseRetryReady:null,
  scheduleFomoSseReconnect:()=>{},fomoFeedCache:{events:[]},trackingFeedPending:{fomo:null},FOMO_FEED_KEEP:150,
  fomoSseNotifyTabs:()=>{},pumpSseIngest:event=>pumps.push(event),
  FOMO_FEED_TYPE:{FOMO_BUY:'buy'},FOMO_CHAIN_SLUG:{},
  JSON:{parse:line=>{parsed.push(line);return JSON.parse(line);}},
  fetch:async(url,init)=>{calls.push({url,init});return new Response(stream);},
});
for(const name of ['monitorFeedImageUrl','slimFomoEvent','fomoSseIngest','connectFomoSse'])vm.runInContext(take(name),browser);
await browser.connectFomoSse();
assert.deepEqual(calls.map(c=>c.url),[endpoint]);
assert.equal(calls[0].init.headers['Last-Event-ID'],'9');
assert.equal(browser.monitor985LastEventId,'11');
assert.deepEqual(parsed.map(s=>JSON.parse(s).event.key),['one','two']);
assert.deepEqual(pumps,[{key:'two'}]);
assert.equal(browser.fomoFeedCache.events[0].type,'buy');
assert.ok(!Object.keys(browser.fomoFeedCache.events[0]).some(k=>/rank/i.test(k)));
assert.deepEqual(Object.keys(old).map(k=>store[k]),Object.values(old));
assert.ok(reads.every(k=>['retiredBoardsClearedV1','monitor985SseRetryAtV1'].includes(k)));
pass('恢复旧同意记录也不采集；共享 SSE 未附排名参数、忽略任务与排名帧，交易事件正常续接且不带排名');

// Retain independent tests of the unchanged standalone server using only synthetic records.
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'gdh-rank-test-'));
const rows=()=>Array.from({length:35},(_,i)=>({rank:i+1,uid:`u${i}`,handle:`user${i}`,name:`人物${i}`,pnl:1000-i,token:'never-store-me'}));
const boards=()=>Object.fromEntries(['all','30d','7d','24h'].map(k=>[k,rows()]));
try {
  let now=1800000000000;const sent=[],sizes=[];
  const ctx=(user,id)=>({userId:user,extensionSession:{id}});
  const client=(user,id,enabled=true)=>({userCtx:ctx(user,id),extensionFeedOnly:true,fomoRankCollectorReady:enabled,res:{write:s=>sent.push({user,id,s})}});
  const clients=[client('A','a1'),client('A','a2'),client('B','b1'),client('C','c1',false)];
  const snapshotPath=path.join(temp,'public.json');const original={updatedAt:1,boards:{},commonFollowing:['keep'],alliances:['keep-clans']};
  fs.writeFileSync(snapshotPath,JSON.stringify(original));
  const options={dataDir:temp,snapshotPath,clients:()=>clients,now:()=>now,random:max=>{sizes.push(max);return max-1;}};
  let collector=createCollector(options);collector.tick();
  assert.equal(sent.length,1);assert.equal(sent[0].user,'B');assert.deepEqual(sizes,[2,1]);
  const job=JSON.parse(sent[0].s.match(/data: (.+)/)[1]);
  pass('仅选择自愿参与的在线会话，按账号去重后随机抽取');
  assert.equal(collector.accept(ctx('A','a1'),{id:job.id,ok:true,boards:boards()}).status,409);
  const partial=boards();delete partial['24h'];assert.equal(collector.accept(ctx('B','b1'),{id:job.id,ok:true,boards:partial}).status,400);
  const bad=boards();bad.all[0].pnl=null;assert.equal(collector.accept(ctx('B','b1'),{id:job.id,ok:true,boards:bad}).status,400);
  assert.deepEqual(JSON.parse(fs.readFileSync(snapshotPath)),original);
  pass('错误会话、不完整四榜和无效盈亏均拒绝，旧数据不变');
  assert.equal(collector.accept(ctx('B','b1'),{id:job.id,ok:true,boards:boards()}).body.published,true);
  const published=JSON.parse(fs.readFileSync(snapshotPath));assert.equal(published.boards.all.length,30);assert.deepEqual(published.alliances,original.alliances);assert.deepEqual(published.commonFollowing,original.commonFollowing);
  assert.equal(JSON.parse(fs.readFileSync(path.join(temp,'fomo-browser-leaderboards.json'))).boards.all.length,35);
  assert.ok(!fs.readFileSync(snapshotPath,'utf8').includes('never-store-me'));
  pass('全量贡献存服务端缓存，公开页保持前 30 名并保留联盟与共同关注');
  collector.tick();collector=createCollector(options);collector.tick();assert.equal(sent.length,1);
  assert.equal(collector.accept(ctx('B','b1'),{id:job.id,ok:true,boards:boards()}).status,409);
  pass('服务重启、重复上传都不会重复分配或覆盖已完成的任务');
  now+=3600000;collector.tick();assert.equal(sent.length,2);const job2=JSON.parse(sent[1].s.match(/data: (.+)/)[1]);
  collector.accept(ctx('B','b1'),{id:job2.id,ok:false,status:429,retryAfterMs:13*3600000});
  assert.ok(collector.status().nextAttemptAt>=now+13*3600000);now+=3600000;collector.tick();assert.equal(sent.length,2);
  assert.deepEqual(JSON.parse(fs.readFileSync(snapshotPath)),published);
  pass('403/429 等失败不换用户重试，至少 12 小时退避并尊重更长 Retry-After');
  assert.throws(()=>normalizeBoards({...boards(),all:[...rows()].reverse()}));pass('拒绝乱序排名和非有限数值');

  now=collector.status().nextAttemptAt;collector.tick();const beforeTimeout=sent.length;
  const expiredJob=JSON.parse(sent.at(-1).s.match(/data: (.+)/)[1]);
  now+=180001;collector.tick();
  assert.equal(sent.length,beforeTimeout);assert.equal(collector.accept(ctx('B','b1'),{id:expiredJob.id,ok:true,boards:boards()}).status,409);
  collector=createCollector(options);collector.tick();assert.equal(sent.length,beforeTimeout);
  pass('任务超时与服务重启不会在同一小时重新选人，迟到上传被拒绝');
  now=collector.status().nextAttemptAt;collector.tick();const latestJob=JSON.parse(sent.at(-1).s.match(/data: (.+)/)[1]);
  const official={...published,updatedAt:now+1,leaderboardSource:'official'};fs.writeFileSync(snapshotPath,JSON.stringify(official));now+=2;
  assert.equal(collector.accept(ctx('B','b1'),{id:latestJob.id,ok:true,boards:boards()}).body.published,false);
  assert.deepEqual(JSON.parse(fs.readFileSync(snapshotPath)),official);
  pass('采集期间官方已发布较新快照时不覆盖，只保存贡献缓存');
  console.log(`1..${n}`);
}finally{const absolute=fs.realpathSync(temp);const parent=fs.realpathSync(os.tmpdir());if(path.dirname(absolute)!==parent||!path.basename(absolute).startsWith('gdh-rank-test-'))throw Error('unsafe test cleanup');fs.rmSync(absolute,{recursive:true});}
