// Full MV3 test in an isolated Chromium profile. No real accounts or network.
// Only the fixture page sends the two native batches and subscribes to a socket.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = fileURLToPath(new URL('..', import.meta.url)).replace(/[\\/]$/, '');
const ctx = await chromium.launchPersistentContext('', {
  headless: true,
  channel: 'chromium',
  viewport: { width: 1220, height: 840 },
  args: [
    '--disable-extensions-except=' + root,
    '--load-extension=' + root,
    '--disable-background-networking',
    '--proxy-server=http://127.0.0.1:1',
  ],
});
const holding = '0x' + 'c'.repeat(40);
const ca = '0x' + 'a'.repeat(40);
const solToken = 'aBcD'.repeat(9);
const solWallet = 'DzYe'.repeat(9);
const wallets = Array.from({ length: 12 }, (_, i) => '0x' + (i + 1).toString(16).padStart(40, '0'));
const walletGroups = [
  [
    { chain: 'bsc', wallet_addresses: wallets.slice(0, 10) },
    { chain: 'sol', wallet_addresses: [solWallet] },
  ],
  [{ chain: 'bsc', wallet_addresses: wallets.slice(10) }],
];
const subscriptions = [
  {
    channel: 'wallet_trade_data',
    action: 'subscribe',
    data: walletGroups
      .flat(1)
      .flatMap(({ chain, wallet_addresses }) =>
        wallet_addresses.map((addresses) => ({ chains: [chain], addresses })),
      ),
  },
  {
    channel: 'token_stat',
    action: 'subscribe',
    data: [
      { chain: 'bsc', addresses: [holding] },
      { chain: 'sol', addresses: [solToken] },
    ],
  },
];
const positionsPath = '/td/api/v1/wallets/hybrid/holdings';
const socketUrl = 'wss://ws.gmgn.ai/ws';
const requests = [],
  sockets = [],
  sent = [],
  extra = [],
  errors = [];
let releaseFirst;
const firstGate = new Promise((resolve) => {
  releaseFirst = resolve;
});
function position(wallet_address, token_address, symbol, accu_cost) {
  return {
    wallet_address,
    token_address,
    symbol,
    balance: 10,
    accu_amount: 10,
    accu_cost,
    accu_fee: 0,
    last_block: 100,
  };
}
function balance(wa, h, b) {
  return { ch: 'bsc', wa, t: 'holding', h, ti: 1, d: [{ ta: holding, b, aca: b, acc: b, acf: 0, lb: h }] };
}
try {
  const sw = ctx.serviceWorkers()[0] || (await ctx.waitForEvent('serviceworker', { timeout: 8000 }));
  const id = new URL(sw.url()).hostname;
  await ctx.routeWebSocket('**/*', (socket) => {
    sockets.push(socket);
    socket.onMessage((frame) => sent.push(JSON.parse(frame)));
  });
  await ctx.route('**/*', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.protocol === 'chrome-extension:') return route.continue();
    if (url.origin !== 'https://gmgn.ai') return route.abort();
    const res = (json) => route.fulfill({ json });
    if (url.pathname === '/')
      return route.fulfill({
        contentType: 'text/html; charset=utf-8',
        body: `<!doctype html><html><head><title>Test</title></head><body style="background:#141419;color:#eee">
        <header><button aria-haspopup="dialog" aria-controls="native" aria-expanded="true"><svg data-icon="IconAlerton16pxRegular"></svg></button></header>
        <div id="native" role="dialog" data-state="open"><section style="width:340px;height:420px">
          <div class="flex justify-between items-center border-b"><div>消息中心</div><button id="read">全部已读</button></div>
          <div><span class="pi-tabs-tab">公告</span></div>
        </section></div>
        <script>
          localStorage.setItem('tgInfo',JSON.stringify({token:{access_token:'x'.repeat(24)}}));
          window.arrivals=[];
          window.frames=0;
          window.leakedWallet=false;
          document.addEventListener('gdh-native-positions',event=>{
            if (batches.some(groups=>groups.some(g=>g.wallet_addresses.some(w=>event.detail.includes(w))))) window.leakedWallet=true;
          });
          const batches=${JSON.stringify(walletGroups)};
          // Start both native POSTs before the isolated script runs at document_idle.
          batches.forEach(async (chain_wallets,i)=>{
            const response=await fetch('${positionsPath}',{
              method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({chain_wallets})
            });
            const body=await response.json();
            if (body.code === 0) arrivals.push(i);
          });
          const socket=new WebSocket('${socketUrl}');
          socket.onmessage=()=>window.frames++;
          socket.onopen=()=>{for(const subscription of ${JSON.stringify(subscriptions)})socket.send(JSON.stringify(subscription));};
        </script></body></html>`,
      });
    if (url.pathname === positionsPath && req.method() === 'POST') {
      const groups = req.postDataJSON().chain_wallets;
      requests.push(groups);
      if (requests.length > 2) return route.abort();
      const first = groups[0].wallet_addresses.length === 10;
      if (first) await firstGate;
      const list = first
        ? [
            { chain: 'sol', holdings: [position(solWallet, solToken, 'SOLH', 10)] },
            { chain: 'bsc', holdings: [position(wallets[0], holding, 'HOLD', 8)] },
          ]
        : [{ chain: 'bsc', holdings: [position(wallets[10], holding, 'HOLD', 12)] }];
      return res({ code: 0, data: { list } });
    }
    if (/\/wallets\/|mutil_window_token_info|token_stat|user_config_list/.test(url.pathname))
      extra.push(url.pathname);
    if (url.pathname === '/static/config/quotes-filter.json')
      return res({ networks: { bsc: [{ quoteAddressTypes: [6, 7, 0] }] } });
    if (url.pathname === '/trs/api/v1/trenches_rank') {
      return res({
        code: 0,
        data: [
          {
            chain: 'bsc',
            completed: {
              tokens: [
                { n: 'bsc', lpp: 'fourmeme', s: 'GRAD', ot: Date.now(), a: ca },
                { n: 'bsc', lpp: 'flap', s: 'OFF', ot: Date.now(), a: '0x' + 'd'.repeat(40) },
              ],
            },
          },
        ],
      });
    }
    return route.abort();
  });
  const pp = await ctx.newPage();
  pp.setDefaultTimeout(5800);
  await pp.goto('chrome-extension://' + id + '/popup.html');
  await pp.locator('#graduate-four').check({ force: true });
  await pp.locator('#graduate-pump').check({ force: true });
  assert.equal(await pp.locator('#graduate-pump-filter').isChecked(), true);
  await pp.locator('#holding-surge-threshold').selectOption('50');
  await pp.locator('#holding-surge-5m').selectOption('10');
  await pp.locator('#save').click();
  await pp.waitForFunction(() => chrome.storage.local.get('graduateFour').then((x) => x.graduateFour === true));
  const g = await ctx.newPage();
  g.setDefaultTimeout(10500);
  g.on('pageerror', (e) => errors.push(e.message.slice(0, 100)));
  await g.goto('https://gmgn.ai/?chain=bsc');
  await g.waitForFunction(() => window.arrivals.length === 1);
  releaseFirst();
  await g.waitForFunction(() => window.arrivals.length === 2);
  assert.deepEqual(await g.evaluate(() => window.arrivals), [1, 0]);
  const cards = g.locator('[data-gdh-graduated]');
  await cards.first().waitFor();
  assert.equal(await cards.count(), 1);
  assert.match(await cards.first().innerText(), /GRAD/);
  async function coverage(watched, priceReady) {
    let state;
    for (let i = 0; i < 42; i++) {
      state = await sw.evaluate(async () => {
        const t = (await chrome.tabs.query({ url: 'https://gmgn.ai/*' }))[0];
        return chrome.tabs.sendMessage(t.id, { type: 'holding-surge-health' });
      });
      if (state.wallets === 13 && state.watched === watched && state.priceReady === priceReady) return state;
      await g.waitForTimeout(100);
    }
    assert.fail(
      'Expected 13 wallets, ' + watched + ' positions, ' + priceReady + ' ready; got ' + JSON.stringify(state),
    );
  }
  const push = (channel, data) => sockets[0].send(JSON.stringify({ channel, data }));
  await coverage(2, 0);
  push('token_stat', [
    { n: 'bsc', a: holding, p: 1.05, p5m: 1 },
    { n: 'sol', a: solToken, p: 1.07, p5m: 1 },
  ]);
  const state = await coverage(2, 2);
  assert.ok(
    [...wallets, solWallet, holding, solToken].every((address) => !JSON.stringify(state).includes(address)),
  );
  assert.deepEqual(state.chains.map((row) => [row.chain, row.wallets, row.watched, row.priceReady]).sort(), [
    ['bsc', 12, 1, 1],
    ['sol', 1, 1, 1],
  ]);
  const surges = g.locator('[data-gdh-holding-surge]');
  assert.equal(await surges.count(), 0);
  push('trenches_delta', [
    { fid: 'bsc_cp_1', a: [ca], t: [{ c: 'bsc', a: ca, f: { lpp: 'fourmeme', s: 'GRAD', ot: Date.now() } }] },
  ]);
  push('token_stat', [{ n: 'bsc', a: holding, p: 1.49, p5m: 1 }]);
  push('token_stat', [{ n: 'bsc', a: holding, p: 1.52, p5m: 1.5 }]);
  push('token_stat', [{ n: 'bsc', a: holding, p: 1.50, p5m: 1.50 / 1.1 }]);
  await surges.first().waitFor();
  assert.match(await surges.first().innerText(), /\+50\.0%/); // average cost across both batches = $1
  assert.match(await surges.first().innerText(), /\+10\.0%/);
  assert.equal(await cards.count(), 1);
  push('wallet_trade_data', [balance(wallets[0], 102, 0), balance(wallets[10], 102, 0)]);
  await coverage(1, 1);
  // Delayed older balance must not resurrect the token after both wallets exit.
  push('wallet_trade_data', [balance(wallets[0], 101, 10)]);
  await g.waitForFunction(() => window.frames === 7);
  assert.equal(await g.evaluate(() => window.leakedWallet), false);
  await coverage(1, 1);
  await g.locator('.gdh-remind-card__close').evaluateAll((nodes) => nodes.forEach((n) => n.click()));
  await g.locator('.gdh-native-alert-tab').click();
  await g.waitForFunction(
    () => document.querySelectorAll('.gdh-native-history .gdh-notification__item').length === 2,
  );
  const tags = await sw.evaluate(async () =>
    (await chrome.storage.local.get('notificationHistoryV1')).notificationHistoryV1.map((x) => x.tag),
  );
  assert.deepEqual(tags.sort(), ['毕业提醒', '持仓暴涨'].sort());
  await coverage(1, 1);
  const claude = 'ErpLqEnRVLYNbyNCDsbkdyh4HHyZXH9QRKHqkdXgpump';
  const ordinary = 'h'.repeat(36);
  const sendPump = (address, symbol, fields) => push('new_launched_info', [
    { ba: address, c: 'sol', s: symbol, ot: Date.now(), lpp: 'Pump.fun', ...fields },
  ]);
  sendPump(claude, 'Claude', { ct: Date.now() - 12000, bdrr: .896, hd: 100, t10: .10 });
  sendPump(ordinary, 'ORDINARY', { ct: Date.now() - 12000, bdrr: .12, hd: 100, t10: .10 });
  await cards.filter({ hasText: 'ORDINARY' }).first().waitFor();
  assert.equal(await cards.filter({ hasText: 'Claude' }).count(), 0);
  const stored = await sw.evaluate(async () => chrome.storage.local.get(['graduationSeenV1','notificationHistoryV1']));
  assert.ok(stored.graduationSeenV1['sol:' + claude], 'known risky graduation should be suppressed across tabs');
  assert.equal(stored.notificationHistoryV1.some(x => x.symbol === 'Claude'), false);
  assert.equal(stored.notificationHistoryV1.filter(x => x.symbol === 'ORDINARY').length, 1);
  await pp.locator('#pump-filter-settings summary').click();
  await pp.locator('#pump-bundle').fill('10');
  await pp.locator('#save').click();
  await pp.waitForFunction(() => chrome.storage.local.get('graduatePumpBundle').then(x => x.graduatePumpBundle === 10));
  await pp.reload();
  assert.equal(await pp.locator('#pump-bundle').inputValue(), '10');
  await g.bringToFront();
  sendPump('j'.repeat(36), 'CUSTOM-RISK', { ct: Date.now() - 12000, bdrr: .12, hd: 100, t10: .10 });
  await pp.waitForFunction(() => chrome.storage.local.get('graduationSeenV1').then(x => x.graduationSeenV1['sol:' + 'j'.repeat(36)]));
  assert.equal(await cards.filter({ hasText: 'CUSTOM-RISK' }).count(), 0);
  console.log('PASS MV3 ordinary Pump filter (new launch, saved threshold after popup reload, no suppressed notifications)');
  assert.deepEqual(requests, walletGroups);
  assert.deepEqual(extra, []);
  assert.deepEqual(
    sockets.map((ws) => ws.url()),
    [socketUrl],
  );
  assert.deepEqual(sent, subscriptions);
  assert.deepEqual(errors, []);
  console.log(
    'PASS MV3 native-only monitoring: 13 wallets / 2 chains, reversed batches, socket update, close, local history; no extra HTTP/WS',
  );
} finally {
  releaseFirst();
  await ctx.close();
}
