// FOMO direct access is retired. All state here is synthetic.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = file => fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const manifest = JSON.parse(read('manifest.json'));
const worker = read('background.js');
assert.doesNotMatch(JSON.stringify(manifest), /fomo\.family|fomo-early\.js|privy\.io/i);
assert.doesNotMatch(worker, /fomo\.family|gdh_keeper|fomoKeepAlive|fomoRefreshSession|privy\.io|fomo-sync-now/i);
assert.ok(manifest.host_permissions.includes('https://*.985monitor.xyz/*'));
// The updater validates a fixed whitelist. A compatibility file must be inert.
assert.equal(read('fomo-early.js').replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, '').trim(), '');
console.log('PASS 1: 已撤销 FOMO 专用权限、页面注入和后台续期，旧更新器保留的脚本为空');

const retiredLocal = ['fomoToken', 'fomoPage', 'fomoAuthLog', 'fomoSessionRecoveryV1',
  'fomoRequestBudgetV1', 'fomoRateLimitStateV1'];
const retiredAlarms = ['985gmgn-fomo-keepalive', '985gmgn-fomo-expiry'];
const alarms = new Set([...retiredAlarms, '985gmgn-account-sync', '985gmgn-update-check']);
const keep = { enableFomoFeed: true, enablePumpFeed: false, monitor985SessionV1: { fixture: true },
  monitorFomoConfig: { enabled: true }, monitorPumpConfig: { enabled: false }, fomoFeedTypes: ['buy'] };
const local = { ...structuredClone(keep), ...Object.fromEntries(retiredLocal.map(key => [key, { fixture: true }])) };
const session = { fomoKeeperTabsV1: { fixture: true }, holdingSurgeTimes: { sample: 1 } };
const reads = [];
let failOnce = true;
const storage = state => ({
  get: async keys => { reads.push(keys); return {}; },
  remove: async keys => {
    if (state === local && failOnce) { failOnce = false; throw Error('fixture: storage temporarily unavailable'); }
    for (const key of [keys].flat()) delete state[key];
  },
});
const chrome = {
  storage: { local: storage(local), session: storage(session) },
  alarms: { clear: async key => alarms.delete(key) },
};
const retire = worker.match(/^async function retireDirectFomo\(\) \{[\s\S]*?^}/m);
assert.ok(retire, '找不到直连状态清理入口');
const run = vm.runInNewContext(retire[0] + '\nretireDirectFomo', { chrome });
await run();
assert.deepEqual([...alarms], ['985gmgn-account-sync', '985gmgn-update-check']);
assert.deepEqual(session, { holdingSurgeTimes: { sample: 1 } });
assert.ok(local.fomoToken, '首次清理应命中模拟故障');
await run();
await run();
assert.deepEqual(reads, []);
assert.deepEqual(local, keep);
console.log('PASS 2: 清理失败不影响其他项；可重复执行且不读取旧凭据，不改动 985 会话、筛选、开关和持仓冷却');

for (const file of ['content.js', 'debot-content.js', 'popup.js', 'popup.html']) {
  const source = read(file);
  assert.doesNotMatch(source, /fomo-token-feed|fomo-user-pnl|fomo-force-refresh|fomo-page-heartbeat|fomo-sync-now|prod-api\.fomo\.family|privy:(?:token|refresh_token)/i, file);
  assert.doesNotMatch(source, /enableFomo(?:ShareBadge|Panel|HolderPnl|Trending)|mergeFomoHolders|fomoPanelOpen|fomoToken\b/i, file);
}
const popup = read('popup.html');
assert.doesNotMatch(popup, /id="(?:enable-fomo-(?:holder-pnl|panel|share-badge|trending)|merge-fomo-holders|fomo-translate)/i);
assert.match(popup, /id="enable-fomo-feed"/);
assert.match(popup, /id="enable-pump-feed"/);
console.log('PASS 3: GMGN、DeBot 和弹窗不再提供直连入口，985 转发的 FOMO、Pump 两路开关均保留');
