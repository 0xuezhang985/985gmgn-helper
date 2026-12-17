// Reproduce live push vs delayed snapshot races and exercise the MAIN-world recycler.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
const read = name => fs.readFileSync(process.env.BGM_TEST_SOURCE
  ? path.join(process.env.BGM_TEST_SOURCE, name) : new URL('../' + name, import.meta.url), 'utf8');
const background = read('background.js');
const audit = fs.readFileSync(new URL('./verify-audit-fixes.mjs', import.meta.url), 'utf8');
const take = vm.runInNewContext(audit.slice(audit.indexOf('function extractFunction('), audit.indexOf('function evaluate(')) + ';extractFunction', { assert });
const now = 1800000000000;
const token = '0x' + 'a'.repeat(40), wallet = '0x' + 'b'.repeat(40);
const result = {};
const strategies = vm.createContext({ URL });
vm.runInContext(read('buy-strategies.js'), strategies);
const readEvent = (href, addr = token, site = 'debot.ai') => strategies.GdhBuyStrategies.fromRow({
  dataset: { gdhStrategyWallet: wallet, gdhStrategyChain: 'bsc', gdhStrategyToken: addr,
    gdhStrategySide: 'buy', gdhStrategyTs: String(now), gdhStrategyTx: 'tx1', gdhStrategyUsd: '100' },
  matches: () => true, getAttribute: () => href,
}, site);
const prefixed = '/token/bsc/231141_' + token;
console.log('DeBot prefixed trade accepted:', !!readEvent(prefixed));
const c = vm.createContext({});
vm.runInContext(read('tracking-recycler.js'), c);
const recycler = c.GdhTrackingRecycler.create();
const row = { chain: 'bsc', base_address: token, maker: wallet, timestamp: now / 1000,
  transaction_hash: '0xABCD', amount_usd: 150, side: 'buy' };
const feed = { key: 'live', chain: 'bsc', addr: token, pumpWallet: wallet, source: 'pump',
  type: 'buy', tx: '0xabcd', usd: 150, ts: now };
for (const [name, patch] of Object.entries({ same: {}, token: { addr: wallet }, wallet: { pumpWallet: token },
  chain: { chain: 'eth' }, side: { type: 'sell' }, thesis: { type: 'thesis' } })) {
  recycler.setConfig({ feeds: [{ ...feed, ...patch }] });
  result['recycler_' + name] = recycler.project([row]).length;
}
const mutable = [{ ...row, transaction_hash: 'different' }];
recycler.setConfig({ feeds: [feed] });
const partial = [null, row];
assert.equal(recycler.project(partial), partial);
assert.equal(recycler.project(mutable).length, 2);
mutable.unshift({ ...row });
result.append = recycler.project(mutable).length;
result.appendSeen = recycler.project(mutable).includes(mutable[0]);
mutable[0].side = 'sell';
result.sideEdited = recycler.project(mutable).length;
mutable[1] = { ...row, transaction_hash: 'replaced' };
result.replaceSeen = recycler.project(mutable).includes(mutable[1]);
console.log('In-place projection:', JSON.stringify(result));
const manyRows = Array.from({ length: 2000 }, (_, i) => ({ ...row, transaction_hash: 'native-' + i }));
recycler.setConfig({ feeds: Array.from({ length: 40 }, (_, i) => ({ ...feed, key: 'feed-' + i, tx: 'external-' + i })) });
const timings = [];
for (let i = 0; i < 9; i++) {
  const start = performance.now();
  assert.equal(recycler.project(manyRows.slice()).length, 2040);
  timings.push(performance.now() - start);
}
console.log('2,000 native rows + 40 feeds, median ms', timings.sort((a,b)=>a-b)[4].toFixed(2));
for (const source of ['fomo', 'pump']) {
  let release, begin, current = true, timerArmed = false;
  const started = new Promise(r => { begin = r; });
  const cap = source === 'fomo' ? 'Fomo' : 'Pump';
  const make = (key, ts, usd) => source === 'pump'
    ? { key, eventType: 'PUMP_TRADE', ts, content: { pumpTrade: { wallet, tokenAddress: token,
      side: 'buy', tx: key, chainId: 56, amountUsd: usd } } }
    : { key, eventType: 'FOMO_BUY', ts, tokenAddress: token, handle: 'alice', usd, txHash: key, chainName: 'BSC' };
  const context = vm.createContext({ Date, URL, AbortController,
    setTimeout: () => { timerArmed = true; return 1; }, clearTimeout: () => { timerArmed = false; },
    FOMO_FEED_URL: 'fixture', PUMP_FEED_URL: 'fixture', FOMO_FEED_KEEP: 150, PUMP_FEED_KEEP: 150,
    FOMO_FEED_TYPE: { FOMO_BUY: 'buy' }, FOMO_CHAIN_SLUG: { bsc: 'bsc' }, TRACKING_FEED_BURST_MS: 20000,
    FOMO_FEED_MIN_INTERVAL_MS: 0, PUMP_FEED_MIN_INTERVAL_MS: 0, fomoFeedEtag: '',
    monitor985Session: async () => ({}), monitor985SessionIsCurrent: async () => current,
    refreshMonitor985Config: async () => {}, ensureFomoRankSnapshot: async () => {},
    applyFomoRankSnapshotToEvent: e => e, monitor985AuthHeaders: () => ({}),
    fomoSseNotifyTabs: () => {}, pumpSseNotifyTabs: () => {},
    fetch: async () => ({ status: 200, ok: true, headers: { get: () => '' },
      json: () => new Promise(r => { release = r; begin(); }) }),
    [source+'FeedCache']: { events: [], updatedAt: 0, fetchedAt: 0 }, [source+'FeedInflight']: null,
    [source+'FeedBackoffUntil']: 0, [source+'FeedFailCount']: 0, trackingFeedPending: { fomo: null, pump: null },
  });
  for (const name of ['trackingFeedComparableId', 'trackingFeedNormalizedAddress', 'trackingFeedBurstDuplicate',
    'trackingFeedDuplicate', 'dedupeTrackingFeedEvents', 'pumpFeedChainSlug', 'pumpFeedHttpsUrl',
    'slim'+cap+'Event', 'fetch'+cap+'Feed', source+'SseIngest']) vm.runInContext(take(background, name), context);
  const push = context[source+'SseIngest'], poll = context['fetch'+cap+'Feed'];
  push(make('old-filtered', now - 1000, 60));
  const pending = poll();
  await started;
  push(make('live', now + 1000, 170));
  for (let i = 0; i < 160; i++) push(make('revision', now, 999));
  if (source === 'fomo') {
    Object.assign(context, {
      fomoRankSnapshot: {}, normalizeFomoRankSnapshot: s => s, fomoRankSnapshotForStorage: () => ({}),
      chrome: { storage: { local: { set() {} } } }, FOMO_RANK_SNAPSHOT_KEY: 'test', fomoRankSseNotifyTabs() {},
    });
    for (const name of ['applyFomoRankSnapshotToEvent', 'fomoSseIngestRanks']) vm.runInContext(take(background, name), context);
    context.fomoSseIngestRanks({ updatedAt: now, ranks: new Map([['alice', { board: 'daily', rank: 5 }]]) });
    push(make('revision', now, 1000));
  }
  result[source+'BodyTimed'] = timerArmed;
  const readWhileBusy = poll();
  result[source+'Immediate'] = await Promise.race([
    readWhileBusy.then(r => r.events?.some(e => e.key === 'live')), new Promise(r => setImmediate(() => r(false))),
  ]);
  release({ events: [make('snapshot', now - 500, 80), make('revision', now, 10)] });
  const response = await pending;
  assert.equal(response.ok, true, response.message);
  assert.equal(timerArmed, false);
  result[source] = response.events.map(e => [e.key, e.usd]);
  if (source === 'fomo') result.ranks = response.events.map(e => e.fomoRank);
  // A subsequent authoritative empty snapshot is not a permanent union of stale events.
  const next = poll();
  await new Promise(r => setImmediate(r));
  release({ events: [] });
  assert.equal((await next).events.length, 0);
  const late = poll();
  await new Promise(r => setImmediate(r));
  current = false;
  release({ events: [make('foreign', now, 1)] });
  assert.equal((await late).reason, 'session-changed');
  assert.equal(context[source+'FeedCache'].events.length, 0);
}
for (const site of ['content.js', 'debot-content.js']) {
  const gmgn = site === 'content.js';
  for (const cap of ['Pump', 'Fomo']) {
    const name = 'poll' + cap + (gmgn ? 'Feed' : '');
    const events = cap.toLowerCase() + (gmgn ? 'Feed' : '') + 'Events';
    const callbacks = [];
    const ctx = vm.createContext({
      settings: {}, TRACK_TAB_CELL: 'track', document: { querySelector: () => true },
      chrome: { runtime: { sendMessage: (_, cb) => callbacks.push(cb) } },
      runtimeMessage: () => new Promise(resolve => callbacks.push(resolve)),
      isTrackShellPage: () => true, GdhMonitorFeedFilters: { prepareCards: rows => rows },
      eventIdentity: () => '', trackingFeedEventIdentity: () => '', scheduleFeedLayout() {}, scheduleScan() {},
      publishBuyAggregateFeeds() {}, feedRequest: { pump: 0, fomo: 0 },
    });
    vm.runInContext(take(read(site), name), ctx);
    const poll = () => ctx[name](true);
    const first = poll(), second = poll();
    callbacks[1]({ ok: true, events: ['new'] }); await second;
    callbacks[0]({ ok: true, events: ['old'] }); await first;
    const fresh = ctx[events][0] === 'new';
    const third = poll();
    callbacks[2]({ ok: false, reason: 'session-changed' }); await third;
    console.log(site, cap, { fresh, cleared: ctx[events].length === 0 });
    result[site+cap] = fresh && ctx[events].length === 0;
  }
}
const store = { unrelated: 'x'.repeat(6000000), 'gdhPriorityPushV1:gmgn.ai:active': { id:'active' },
  'gdhPriorityPushV1:debot.ai:other': { id:'other' } };
for (let i=0; i<2038; i++) store['gdhPriorityPushV1:gmgn.ai:closed-'+i] = { id:'closed-'+i, dismissed:true };
let listener, fullReads = 0, bytes = 0;
const local = {
  getKeys: async () => Object.keys(store),
  async get(keys) {
    if (keys === null) fullReads++;
    const data = keys === null ? store : Object.fromEntries([].concat(keys).map(key => [key, store[key]]));
    bytes += JSON.stringify(data).length;
    return data;
  },
  async set(patch) { Object.assign(store, patch); },
};
vm.runInNewContext(read('priority-push.js'), { URL, chrome: { storage: { local },
  runtime: { id: 'fixture', onMessage: { addListener: f => { listener = f; } } } } });
const send = type => new Promise(resolve => listener({ type }, { id:'fixture', url:'https://gmgn.ai/test' }, resolve));
assert.equal((await send('priority-push-list')).records.length, 1);
assert.equal((await send('priority-push-clear')).ids.length, 1);
assert.equal(store['gdhPriorityPushV1:debot.ai:other'].dismissed, undefined);
assert.equal(store.unrelated.length, 6000000);
result.fullReads = fullReads;
console.log('List + clear: JSON value bytes read',bytes);
console.log(JSON.stringify(result));
const expected = [['live',170],['revision',999],['snapshot',80]];
assert.deepEqual(JSON.parse(JSON.stringify(result)), { recycler_same: 1, recycler_token: 2, recycler_wallet: 2,
  recycler_chain: 2, recycler_side: 2, recycler_thesis: 2, append: 2, appendSeen: true, sideEdited: 3, replaceSeen: true, fomo: [['live',170],['revision',1000],['snapshot',80]], ranks: [5,5,5], pump: expected, fullReads: 0,
  fomoBodyTimed: true, pumpBodyTimed: true, fomoImmediate: true, pumpImmediate: true,
  'content.jsPump': true, 'content.jsFomo': true, 'debot-content.jsPump': true, 'debot-content.jsFomo': true });
assert.equal(readEvent(prefixed)?.href, prefixed);
assert.equal(readEvent('/token/bsc/' + token)?.token, token);
assert.equal(readEvent('/token/bsc/friend-42_' + token)?.token, token);
assert.equal(readEvent(prefixed, wallet), null);
assert.equal(readEvent('/token/eth/231141_' + token), null);
assert.equal(readEvent('/token/bsc/bad_extra_' + token), null);
assert.equal(readEvent('https://example.invalid' + prefixed), null);
assert.equal(readEvent('/bsc/token/231141_' + token, token, 'gmgn.ai'), null);
assert.equal(readEvent('/token/bsc/not-a-token', 'also-not-a-token'), null);
console.log('PASS live push races, site-scoped reads, verified DeBot invite routes and recycler matches');
