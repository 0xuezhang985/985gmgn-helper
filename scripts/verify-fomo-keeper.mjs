// Run the actual service worker with synthetic Chrome APIs, no network or native host.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = file => fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const manifest = JSON.parse(read('manifest.json'));
const legacy = ['985gmgn-fomo-keepalive', '985gmgn-fomo-expiry'];
const alarms = new Set(legacy), reads = [], calls = [], tabs = [], pushes = [];
const local = {
  enabled: true, enableFomoFeed: true, enablePumpFeed: true,
  enableFomoPanel: true, fomoPanelOpen: true, enableFomoTrending: true, enableFomoShareBadge: true,
  fomoToken: { token: 'fixture', exp: 1 }, fomoPage: { tabId: 99, keeper: true },
  retiredBoardsClearedV1: true, monitor985SessionV1: { token: 'mock-session', expiresAt: Date.now() + 3600000 },
};
const session = { fomoKeeperTabsV1: [99] };
function storage(area) {
  return {
    async get(keys) {
      const defaults = keys && typeof keys === 'object' && !Array.isArray(keys) ? keys : {};
      const names = keys == null ? Object.keys(area) : typeof keys === 'string' ? [keys]
        : Array.isArray(keys) ? keys : Object.keys(keys);
      reads.push(...names);
      return Object.fromEntries(names.map(k => [k, area[k] ?? defaults[k]]));
    },
    async set(patch) { Object.assign(area, structuredClone(patch)); },
    async remove(keys) { for (const key of [keys].flat()) delete area[key]; },
  };
}
const event = () => {
  const listeners = [];
  return {
    addListener(fn) { listeners.push(fn); },
    fire(...args) { assert.ok(listeners.length); return listeners.map(fn => fn(...args)); },
  };
};
const record = op => async () => { tabs.push(op); };
const chrome = {
  storage: { local: storage(local), session: storage(session), onChanged: event() },
  runtime: {
    onInstalled: event(), onStartup: event(), onMessage: event(), getManifest: () => manifest,
    connectNative() { throw Error('Native host disabled for test'); },
  },
  action: { async setBadgeText() {}, async setTitle() {} },
  alarms: {
    async get(name) { return alarms.has(name) ? { name } : null; },
    async create(name) { alarms.add(name); },
    async clear(name) { return alarms.delete(name); },
    onAlarm: event(),
  },
  tabs: {
    async query(options, done) {
      const patterns = [options.url].flat();
      if (!options.url || patterns.some(url => /fomo\.family/.test(url))) tabs.push('lookup');
      if (done) done([{ id: 17 }, { id: 18 }]);
      return [];
    },
    create: record('create'), update: record('update'), reload: record('reload'), remove: record('remove'),
    sendMessage(id, message, done) { pushes.push([id, message.type]); done?.(); },
  },
  windows: { create: record('window') }, scripting: { executeScript: record('inject') },
};
const fomo = { key: 'fb', eventType: 'FOMO_BUY', ts: 10000, chainName: 'bnb', symbol: 'ONE', usd: 7 };
const pump = { key: 'ps', eventType: 'PUMP_TRADE', ts: 11000,
  content: { pumpTrade: { side: 'sell', chain: 'sol', mint: 'mint', wallet: 'who', symbol: 'TWO', amountUsd: 9 } } };
let stream;
async function fetch(url) {
  calls.push(url);
  switch (new URL(url).pathname) {
    case '/api/extension/config': return Response.json({ ok: true, config: { connected: true, account: { userId: 'who' } } });
    case '/api/extension/fomo-events': return Response.json({ events: [fomo] });
    case '/api/extension/pump-trade-events': return Response.json({ events: [pump] });
    case '/api/extension/events-stream':
      return new Response(new ReadableStream({ start(controller) { stream = controller; } }));
    default: throw Error('Unexpected request');
  }
}
const worker = vm.createContext({
  chrome, fetch, URL, AbortController, TextDecoder, setTimeout, clearTimeout, console,
  importScripts(...files) { for (const file of files) vm.runInContext(read(file), worker, { filename: file }); },
});
vm.runInContext(read(manifest.background.service_worker), worker, { filename: manifest.background.service_worker });
const flush = () => new Promise(resolve => setImmediate(resolve));
await flush();
assert.ok(!('fomoToken' in local) && !('fomoPage' in local) && !('fomoKeeperTabsV1' in session));
assert.ok(legacy.every(name => !alarms.has(name)));
assert.equal(local.enableFomoFeed, true);
assert.equal(local.enablePumpFeed, true);
assert.deepEqual(tabs, []);
assert.deepEqual(calls, []);
console.log('PASS 1: 完整后台启动后清除过期会话、旧闹钟和守护页记录，不查找、打开或关闭 FOMO 页');

chrome.runtime.onInstalled.fire({ reason: 'update' });
chrome.runtime.onStartup.fire();
await flush();
assert.deepEqual([...alarms].sort(), ['985gmgn-account-sync', '985gmgn-update-check']);
assert.equal(calls.filter(url => url.endsWith('/config')).length, 1);
const sender = { tab: { id: 17 }, frameId: 0, url: 'https://gmgn.ai/' };
for (const name of legacy) chrome.alarms.onAlarm.fire({ name });
chrome.storage.onChanged.fire({ fomoToken: { newValue: { exp: 1 } } }, 'local');
for (const type of ['fomo-page-heartbeat', 'fomo-force-refresh', 'fomo-token-feed', 'fomo-user-pnl', 'fomo-trending']) {
  const result = chrome.runtime.onMessage.fire({ type }, sender, () => assert.fail(type));
  assert.ok(result.every(x => !x), type);
}
await flush();
assert.ok(legacy.every(name => !alarms.has(name)));
assert.ok(!reads.some(key => ['fomoToken', 'fomoPage', 'fomoKeeperTabsV1', 'fomoSessionRecoveryV1'].includes(key)));
assert.deepEqual(tabs, []);
console.log('PASS 2: 模拟安装、浏览器启动、旧闹钟迟到、旧页面消息与设置更新，不再读取凭据或操作页面');

const feed = type => new Promise(resolve => {
  const result = chrome.runtime.onMessage.fire({ type }, sender, resolve);
  assert.ok(result.includes(true), type);
});
const snapshot = await Promise.all([feed('fomo-feed'), feed('pump-feed')]);
for (const result of snapshot) assert.equal(result.ok, true);
const cards = responses => responses.flatMap(result => Array.from(result.events, e => [e.source, e.type, e.symbol, e.usd]));
assert.deepEqual(cards(snapshot), [['fomo', 'buy', 'ONE', 7], ['pump', 'sell', 'TWO', 9]]);
await new Promise(resolve => setTimeout(resolve, 10)); // Drain the queued account-sync stream restart.
assert.ok(stream, '缺少 985 的共用 SSE');
const frame = (name, event) => 'event: ' + name + '\ndata: ' + JSON.stringify({ event }) + '\n\n';
stream.enqueue(new TextEncoder().encode(
  frame('fomo', { ...fomo, key: 'fs', ts: 21000, eventType: 'FOMO_SELL' }) +
  frame('pump-trade', { ...pump, key: 'pb', ts: 22000, content: { pumpTrade: { ...pump.content.pumpTrade, side: 'buy' } } }),
));
await flush();
assert.deepEqual(pushes, [[17, 'gdh-fomo-push'], [18, 'gdh-fomo-push'], [17, 'gdh-pump-push'], [18, 'gdh-pump-push']]);
const latest = await Promise.all([feed('fomo-feed'), feed('pump-feed')]);
assert.deepEqual(cards(latest), [
  ['fomo', 'sell', 'ONE', 7], ['fomo', 'buy', 'ONE', 7], ['pump', 'buy', 'TWO', 9], ['pump', 'sell', 'TWO', 9],
]);
assert.ok(calls.every(url => new URL(url).origin === 'https://www.985monitor.xyz'));
assert.deepEqual(calls.map(url => new URL(url).pathname.split('/').at(-1)).sort(),
  ['config', 'events-stream', 'fomo-events', 'pump-trade-events']);
assert.deepEqual(tabs, []);
console.log('PASS 3: 两路快照和买卖增量通过 985 的单条 SSE 到达两页，不重复拉取或访问 FOMO');

// This handler used to wake the FOMO keeper on every message. An accepted
// alert may forward to an existing GMGN page, never create a tab or reconnect.
const forwarded = [];
chrome.tabs.query = async options => {
  assert.equal(options.active, true);
  assert.equal(options.windowId, 7);
  assert.equal(options.url, 'https://gmgn.ai/*');
  return [{ id: 18 }];
};
chrome.tabs.sendMessage = async (id, msg, options) => {
  forwarded.push({ id, msg, frame: options.frameId });
  return { shown: true };
};
const surge = { type: 'holding-native-alert', hidden: true, item: {
  href: '/bsc/token/0x' + 'c'.repeat(40), tag: '持仓暴涨', symbol: 'TOKEN', value: '成本 +50.0% · 5m +10.0%', extra: 'discard',
} };
const sendSurge = id => new Promise(resolve => {
  chrome.runtime.onMessage.fire(surge, { ...sender, tab: { id, windowId: 7 } }, resolve);
});
local.holdingSurgeThreshold = 50;
local.holdingSurge5mThreshold = 10;
for (const [pct, pct5m] of [[undefined, undefined], [49.99, 15], [60, 9.99], [60, undefined]]) {
  Object.assign(surge, { pct, pct5m });
  assert.equal((await sendSurge(17)).accepted, false);
}
assert.equal(forwarded.length, 0);
assert.ok(!local.notificationHistoryV1?.some(x => x.tag === surge.item.tag));
Object.assign(surge, { pct: 50, pct5m: 10 });
const accepted = await Promise.all([sendSurge(17), sendSurge(19)]);
assert.equal(accepted.filter(x => x.accepted && x.forwarded).length, 1);
assert.equal(forwarded.length, 1);
assert.equal(forwarded[0].id, 18);
assert.equal(forwarded[0].frame, 0);
assert.equal(forwarded[0].msg.type, 'holding-native-show');
assert.equal(forwarded[0].msg.item.extra, undefined);
assert.equal(local.notificationHistoryV1.filter(x => x.tag === surge.item.tag).length, 1);
assert.deepEqual(tabs, []);
assert.equal(calls.length, 4);
console.log('PASS 4: 后台页同币并发提醒仅转送前台一次、历史一条，不创建标签或额外请求');
