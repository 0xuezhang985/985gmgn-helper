// Run the real page bridge and isolated content-script sections on synthetic data only.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = (name) => fs.readFileSync(new URL('../' + name, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const content = read('content.js'),
  bridge = read('page-bridge.js');
function section(source, start, end) {
  const a = source.indexOf(start),
    b = source.indexOf(end, a + 1);
  assert.ok(a >= 0 && b > a, start);
  return source.slice(a, b);
}
const take = (source, name) => section(source, '  function ' + name + '(', '\n  }') + '\n  }';
const address = '0x' + '1'.repeat(40),
  wallet = '0x' + '2'.repeat(40),
  other = '0x' + '3'.repeat(40);
const position = (extra = {}) => ({
  token_address: address,
  token_basic_stats: { symbol: 'TEST', chain: 'bsc' },
  wallet_address: wallet,
  balance: '10',
  accu_amount: '100',
  accu_cost: '99',
  accu_fee: '1',
  ...extra,
});
const tick = (p, p5m = 1) => ({ n: 'bsc', a: address, p, p5m });
const flush = async () => new Promise((resolve) => setImmediate(resolve));
const response = (data, status = 200) => ({
  ok: status === 200,
  status,
  json: async () => ({ code: 0, data }),
});
function element() {
  const attrs = new Map();
  return {
    setAttribute: (k, v) => attrs.set(k, String(v)),
    getAttribute: (k) => attrs.get(k) ?? null,
    removeAttribute: (k) => attrs.delete(k),
  };
}
function fixture() {
  const scope = {
    now: 1770000000000,
    alerts: [],
    calls: [],
    settings: { enableHoldingSurge: true, holdingSurgeThreshold: 20, holdingSurgeCooldown: 60 },
    config: [{ push_chain: 'bsc', push_switch_dict: { holding_signal: false } }],
  };
  const document = Object.assign(new EventTarget(), {
    documentElement: element(),
    visibilityState: 'visible',
    querySelectorAll: () => [],
  });
  const window = Object.assign(new EventTarget(), {
    setTimeout: () => 1,
    clearTimeout() {},
    localStorage: { getItem: () => JSON.stringify({ token: { access_token: 'x'.repeat(21) } }) },
  });
  const socket = {};
  const chrome = {
    runtime: {
      id: 'test-extension',
      onMessage: {
        addListener(f) {
          scope.listener = f;
        },
      },
      sendMessage(m, cb) {
        assert.equal(m.type, 'holding-native-alert');
        scope.last = m.item;
        scope.hidden = m.hidden;
        cb({ accepted: true });
      },
    },
    storage: { local: { set() {} } },
  };
  const fetch = async (raw, opts) => {
    const url = new URL(raw);
    scope.calls.push(url.pathname);
    assert.equal(url.pathname, '/api/v1/notification/user_config_list');
    return response(scope.config);
  };
  const ctx = vm.createContext({
    document,
    window,
    chrome,
    socket,
    scope,
    location: { origin: 'https://gmgn.ai', href: 'https://gmgn.ai/?chain=bsc' },
    performance: { getEntriesByType: () => [{ name: 'https://gmgn.ai/api/v1/dummy?device_id=test' }] },
    Event,
    CustomEvent,
    URL,
    AbortController,
    AbortSignal,
    Date: { now: () => scope.now },
    fetch,
    settings: scope.settings,
    showRemindCard: (c) => scope.alerts.push(c),
    EVM_ADDR_RE: /^0x[a-fA-F0-9]{40}$/,
    SOL_ADDR_RE: /^[1-9A-HJ-NP-Za-km-z]{32,44}$/,
  });
  vm.runInContext(
    [
      section(bridge, '  const TOKEN_STAT_ATTRIBUTE', '  if (typeof nativeWebSocket'),
      ...['setAttribute', 'readHoldingCost', 'readHoldingToken', 'scanHoldingRow'].map((n) => take(bridge, n)),
      take(content, 'normalizeWalletAddress'),
      section(content, '  // ---- 持仓暴涨提醒 ----', '  function scanRemindToasts('),
      'configureHoldingSource();',
    ].join('\n'),
    ctx,
  );
  Object.assign(scope, {
    ctx,
    document,
    window,
    open(wallets = [wallet], chain = 'bsc') {
      return ctx.nativeHoldingRequest('/td/api/v1/wallets/hybrid/holdings', {
        method: 'POST',
        body: JSON.stringify({ chain_wallets: [{ chain, wallet_addresses: wallets }] }),
      });
    },
    finish(req, rows = [position()], extra = {}) {
      ctx.nativeHoldingResponse(req, {
        code: 0,
        data: { list: [{ chain: req.scopes[0].chain, holdings: rows, ...extra }] },
      });
    },
    initial() {
      this.finish(this.open());
    },
    health() {
      let res;
      scope.listener({ type: 'holding-surge-health' }, {}, (v) => (res = v));
      assert.ok(res.ok);
      for (const x of [wallet, other, address, 'TEST']) assert.ok(!JSON.stringify(res).includes(x));
      return res;
    },
    quote(...data) {
      ctx.forwardTokenStatMessage(socket, JSON.stringify({ channel: 'token_stat', data }));
    },
    feed(balance, block, extra = {}, type = 'holding') {
      ctx.forwardWalletHoldings(
        JSON.stringify({
          channel: 'wallet_trade_data',
          data: [
            {
              t: type,
              ch: 'bsc',
              wa: wallet,
              h: block,
              ti: 1,
              d: [{ ta: address, b: balance, aca: 10, acc: 10, acf: 0, ...extra }],
            },
          ],
        }),
      );
    },
    stream(action = 'subscribe') {
      ctx.updateWalletStream(
        socket,
        JSON.stringify({
          channel: 'wallet_trade_data',
          action,
          data: [{ addresses: wallet, chains: ['bsc'] }],
        }),
      );
    },
    quoteScope(chain, ca, action = 'subscribe') {
      ctx.rememberTokenStatSubscription(
        socket,
        JSON.stringify({ channel: 'token_stat', action, data: [{ chain, addresses: ca }] }),
      );
    },
  });
  return scope;
}
let checks = 0;
const pass = (label) => console.log('PASS ' + ++checks + ': ' + label);
{
  const f = fixture();
  f.settings.holdingWatchList = [position()];
  f.ctx.scanHoldingSurge();
  assert.equal(f.health().status, 'missing-panel');
  f.initial();
  f.quote(tick(1.05));
  assert.equal(f.health().priceReady, 1);
  f.quote(tick(1.3, 1.4));
  assert.equal(f.alerts.length, 0);
  f.quote(tick(1.32));
  assert.equal(f.alerts.length, 1);
  f.quote(tick(1.62));
  assert.equal(f.alerts.length, 1);
  for (let i = 0; i < 80; i++) {
    f.now += 30000;
    f.ctx.scanHoldingSurge();
  }
  assert.equal(f.health().priceReady, 0);
  assert.deepEqual(f.calls, []);
  pass('旧缓存不算持仓；5 分钟转涨跨档、冷却、行情过期；40 分钟无请求');
}
{
  const f = fixture();
  f.initial();
  f.quote(tick(1.4));
  f.quote(tick(1.44));
  assert.equal(f.alerts.length, 0);
  f.feed(0, 102, {}, 'balance');
  f.feed(0, 103, { adv: true });
  assert.equal(f.health().watched, 1);
  const pending = f.open();
  f.feed(0, 104);
  f.finish(pending, [position({ last_block: 103 })]);
  f.feed(20, 102);
  f.quote(tick(1.9));
  assert.equal(f.health().watched, 0);
  assert.equal(f.alerts.length, 0);
  f.feed(20, 105);
  assert.equal(f.health().watched, 1);
  f.quote(tick(1.9));
  assert.equal(f.alerts.length, 0);
  pass('首帧不追报；预告和普通余额不算确认；反序快照、低区块和清仓后重买');
}
{
  const f = fixture();
  f.finish(f.open([wallet, other]), [
    position(),
    position({ wallet_address: other, accu_cost: 0, accu_amount: 0 }),
  ]);
  f.quote(tick(1.03));
  f.quote(tick(1.5));
  assert.equal(f.health().chains[0].missingCost, 1);
  assert.equal(f.alerts.length, 0);
  f.settings.holdingSurgePriceFallback = true;
  f.quote({ n: 'bsc', a: address, p: 1.4, pcp5m: 40 });
  assert.equal(f.health().priceReady, 0);
  f.quote(tick(1.12));
  f.quote(tick(1.29));
  assert.equal(f.alerts.length, 0);
  pass('多钱包缺成本不混算，历史单条件开关不能绕过双门槛');
}
{
  const f = fixture();
  f.settings.holdingSurgeThreshold = 50;
  f.settings.holdingSurge5mThreshold = 10;
  f.initial();
  f.quote(tick(1.01));
  f.quote(tick(1.49, 1.1));
  f.quote(tick(1.52, 1.49));
  assert.equal(f.alerts.length, 0);
  f.quote(tick(1.5, 1.5 / 1.1));
  assert.equal(f.alerts.length, 1);
  assert.match(f.alerts[0].value, /成本 \+50.0% · 5m \+10.0%/);
  f.quote(tick(1.60, 1.4));
  assert.equal(f.alerts.length, 1);
  pass('成本和 5 分钟分别不足时不推送；同时达到边界才提醒，之后受冷却限制');
}
{
  const f = fixture();
  f.initial();
  f.stream();
  for (let j = 0; j < 10; j++) {
    f.quote({ n: 'bsc', a: address, p: 1.01, pcp5m: 0 });
    f.now += 30000;
  }
  f.quote({ n: 'bsc', a: address, p: 1.30, pcp5m: 0 });
  f.quote({ n: 'bsc', a: address, p: 1.30, pcp5m: 4.99 });
  assert.equal(f.alerts.length, 0);
  f.quote({ n: 'bsc', a: address, p: 1.30, pcp5m: 5 });
  assert.equal(f.alerts.length, 1);
  assert.match(f.alerts[0].value, /5m \+5\.0%/);
  pass('原生 5 分钟涨幅优先于采样价；零值和 4.99% 不触发，达到默认 5% 才触发');
}
{
  const f = fixture();
  f.initial();
  f.ctx.scanHoldingSurge();
  assert.deepEqual(f.calls, []);
  f.settings.holdingSurgeFollowApp = true;
  await f.ctx.syncGmgnHoldingSignalConfig(true);
  assert.equal(f.health().status, 'muted');
  f.quote(tick(1.01));
  f.quote(tick(1.32));
  assert.equal(f.alerts.length, 0);
  f.settings.holdingSurgeFollowApp = false;
  assert.equal(f.ctx.holdingSignalAllowed('bsc'), true);
  assert.deepEqual(f.calls, ['/api/v1/notification/user_config_list']);
  pass('独立模式无请求；明确跟随时只读取 App 设置、按链静音');
}
{
  const f = fixture();
  let writes = 0;
  f.ctx.chrome.storage.local.set = async () => {
    writes++;
    throw new Error('Extension context invalidated.');
  };
  await f.ctx.saveGmgnHoldingSignalSyncState({});
  assert.equal(writes, 1);
  f.settings.holdingSurgeFollowApp = true;
  delete f.ctx.chrome.runtime.id;
  await f.ctx.saveGmgnHoldingSignalSyncState({});
  await f.ctx.syncGmgnHoldingSignalConfig(true);
  assert.equal(writes, 1);
  assert.deepEqual(f.calls, []);
  pass('扩展重载：诊断写入异步失败不会泄漏拒绝，过期脚本不再读写持仓配置');
}
{
  const f = fixture();
  const first = f.open();
  const second = f.open([other]);
  f.finish(second, [position({ wallet_address: other, accu_cost: 199 })]);
  f.finish(first);
  f.feed(0, 90);
  f.quote(tick(2.05));
  f.quote(tick(2.5));
  assert.equal(f.alerts.length, 1);
  assert.match(f.alerts[0].value, /\+25\.0%/);
  assert.equal(f.health().wallets, 1);
  f.finish(f.open([other]), [], { has_more: true });
  assert.equal(f.health().watched, 1);
  assert.equal(f.health().priceReady, 0);
  const failed = f.open([other]);
  f.ctx.nativeHoldingResponse(failed, null);
  assert.equal(f.health().chains[0].stale, true);
  pass('快速切换钱包并拒绝迟到响应；缺页和失败不伪装清仓、暂停提醒');
}
{
  const f = fixture();
  f.initial();
  f.finish(f.open([wallet], 'base'), [position({ chain: 'base' })]);
  assert.equal(f.health().wallets, 1);
  assert.equal(f.health().watched, 2);
  f.quoteScope('bsc', address);
  f.quoteScope('base', address);
  f.quote({ a: address, p: 1, p5m: 1 });
  assert.equal(f.health().priceReady, 0);
  f.quoteScope('base', address, 'unsubscribe');
  f.quote({ a: address, p: 1.06, p5m: 1 });
  assert.equal(f.health().priceReady, 1);
  f.quote({ n: 'base', a: address, p: 1.1, p5m: 1 });
  assert.equal(f.health().priceReady, 2);
  pass('钱包全局去重，同址代币分链，缺链时有歧义不匹配');
}
{
  const f = fixture();
  f.initial();
  f.stream();
  for (let i = 0; i < 11; i++) {
    f.quote({ n: 'bsc', a: address, p: 1.03 });
    f.now += 30000;
  }
  assert.equal(f.health().priceReady, 1);
  f.quote({ n: 'bsc', a: address, p: 1.26 });
  assert.equal(f.alerts.length, 1);
  f.stream('unsubscribe');
  f.quote(tick(1.6));
  assert.equal(f.health().priceReady, 0);
  f.stream();
  assert.equal(f.health().chains[0].stale, true);
  f.initial();
  f.quote(tick(1.62));
  assert.equal(f.health().priceReady, 1);
  assert.equal(f.alerts.length, 1);
  pass('原生只推现价时累计五分钟历史；退订暂停、重新取到快照后首帧静默');
}
{
  const f = fixture();
  f.initial();
  f.quote(tick(1.02));
  const req = f.ctx.nativeHoldingRequest('/api/v1/mutil_window_token_info', {
    method: 'POST',
    body: '{"chain":"bsc"}',
  });
  f.now += 50;
  f.quote(tick(1.04));
  f.ctx.nativeHoldingResponse(req, { code: 0, data: [{ address, price: { price: 1.3, price_5m: 1 } }] });
  assert.equal(f.alerts.length, 0);
  f.document.hidden = true;
  f.quote(tick(1.3));
  assert.equal(f.alerts.length, 0);
  assert.equal(f.last.tag, '持仓暴涨');
  assert.equal(f.hidden, true);
  f.document.hidden = false;
  f.listener({ type: 'holding-native-show', item: f.last }, {}, () => {});
  assert.equal(f.alerts.length, 1);
  assert.equal(f.alerts[0].inHistory, true);
  f.settings.enableHoldingSurge = false;
  f.listener({ type: 'holding-native-show', item: f.last }, {}, () => {});
  assert.equal(f.alerts.length, 1);
  pass('过时 HTTP 行情不覆盖新行情；后台转送到前台，已记录历史且停用时不显示');
}
{
  const f = fixture();
  const path = '/td/api/v1/wallets/holdings?chain=bsc&wallet_addresses=' + wallet;
  assert.equal(f.ctx.nativeHoldingRequest('https://invalid.test' + path), undefined);
  assert.equal(f.ctx.nativeHoldingRequest(path + '&token_address=' + address), undefined);
  const req = f.ctx.nativeHoldingRequest(path);
  f.ctx.nativeHoldingResponse(req, {
    code: 0,
    data: { holdings: [position(), position({ wallet_address: other, token_address: other })] },
  });
  assert.equal(f.health().watched, 1);
  assert.equal(f.health().partial, true);
  f.settings.enableHoldingSurge = false;
  f.ctx.configureHoldingSource();
  assert.equal(f.health().status, 'off');
  assert.equal(f.health().watched, 0);
  f.settings.enableHoldingSurge = true;
  f.ctx.configureHoldingSource();
  f.quote(tick(2));
  assert.equal(f.health().priceReady, 0);
  pass('GET 兼容、限定来源、拒绝其他钱包、停用清除会话');
}
{
  const f = fixture();
  const row = element();
  const data = position();
  row.__reactFiber$fake = { memoizedProps: { row: data } };
  f.ctx.scanHoldingRow(row);
  assert.equal(row.getAttribute('data-gdh-hold-cost'), '1');
  row.setAttribute('href', '/base/token/' + address);
  f.ctx.scanHoldingRow(row);
  assert.equal(row.getAttribute('data-gdh-hold-addr'), null);
  row.setAttribute('href', '/bsc/token/' + other);
  f.ctx.scanHoldingRow(row);
  assert.equal(row.getAttribute('data-gdh-hold-addr'), null);
  row.setAttribute('href', '/bsc/token/' + address + '?test=1');
  f.ctx.scanHoldingRow(row);
  assert.equal(row.getAttribute('data-gdh-hold-addr'), address);
  data.accu_amount = 0;
  f.ctx.scanHoldingRow(row);
  assert.equal(row.getAttribute('data-gdh-hold-cost'), null);
  data.balance = 0;
  data.amount = 100;
  f.ctx.scanHoldingRow(row);
  assert.equal(row.getAttribute('data-gdh-hold-addr'), null);
  pass('复用行清除残留成本，明确 0 余额不能被历史数量覆盖');
}
{
  const f = fixture();
  const first = [wallet, ...Array.from({length: 9}, (_,i) => '0x' + String(i + 40).padStart(40,'0'))];
  const last = [other, '0x' + '4'.repeat(40)];
  const refresh = () => {
    const a = f.open(first), b = f.open(last);
    f.finish(b, [position({ wallet_address: other, accu_cost: 119 })]);
    f.finish(a, [position({ accu_cost: 79 })]);
  };
  refresh();
  f.quote(tick(1.05));
  f.now += 10000;
  refresh();
  assert.equal(f.health().wallets, 12);
  f.quote(tick(1.26));
  assert.equal(f.alerts.length, 1);
  pass('12 个钱包的例行分批刷新保留跨档基准，不因首批只有 10 人而漏报');
}
{
  const f = fixture();
  f.initial();
  f.quote(tick(1.06));
  f.quote(...Array.from({length: 206}, () => ({...tick(1), a:other})), tick(1.26));
  assert.equal(f.alerts.length, 1);
  pass('大批行情中超过第 200 项的持仓仍能收到价格');
}
{
  const f = fixture();
  const part = (address, balance, cost) => ({address, balance, accu_cost:cost, accu_amount:10, accu_fee:0});
  let rows = [
    { ...position(), chain:'bsc', price:100, details:[part(wallet,5,8),part(other,5,12)] },
    { ...position(), chain:'base', details:[part(wallet,10,20),part(other,0,9)] },
    { ...position({token_address:other}), chain:'bsc', details:[part(other,1,8)] }, // sum mismatch
  ];
  const frames=[];
  f.document.addEventListener('gdh-native-positions', e=>frames.push(e.detail));
  let active = true;
  const row = { __reactFiber$fixture:{return:{memoizedProps:{get data(){return rows;}}}} };
  f.document.querySelectorAll = selector => active && selector.includes('PositionView') &&
    selector.includes('position-table-floating') && selector.includes('SmToken') ? [row] : [];
  const scan = () => {f.now += 2500; f.ctx.scanPositionView();};
  scan();
  assert.equal(f.health().wallets, 2);
  assert.equal(f.health().watched, 2);
  assert.equal(f.health().priceReady, 0);
  assert.equal(f.health().partial, true);
  assert.equal(f.health().chains.find(c=>c.chain==='base').wallets,1);
  scan();
  assert.equal(frames.length,1);
  assert.ok(!frames[0].includes(wallet) && !frames[0].includes(other));
  f.quote(tick(1.03),tick(1.26));
  assert.equal(f.alerts.length,1);
  assert.match(f.alerts[0].value,/\+26\.0%/);
  f.feed(0,105);
  rows[0].symbol='Stale';
  scan();
  assert.equal(f.ctx.holdingCostFromApi(rows[0]).balance,10);
  assert.equal(vm.runInContext("holdingWatchMap.get('bsc:"+address+"').balance",f.ctx),5);
  f.finish(f.open([other]),[]);
  scan();
  assert.equal(f.health().watched,1);
  active=false;
  scan();
  assert.equal(f.health().watched,0);
  assert.equal(f.health().wallets,1);
  assert.equal(f.calls.length,0);
  pass('原生持仓表多链明细逐钱包去重，不采持有人榜、不猜总额、不用表格旧价、不覆盖已清仓或接口数据');
}
console.log('1..' + checks);
