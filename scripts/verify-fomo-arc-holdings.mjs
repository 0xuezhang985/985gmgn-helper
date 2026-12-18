// Offline Arc regression: 985 trade cards and native marked holdings, not fomo.family holdings.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = process.env.BGM_TEST_SOURCE || fileURLToPath(new URL('../', import.meta.url));
const read = name => fs.readFileSync(path.join(root, name), 'utf8').replace(/\r\n/g, '\n');
const content = read('content.js'), background = read('background.js'), popup = read('popup.js'), debot = read('debot-content.js');
const audit = fs.readFileSync(new URL('./verify-audit-fixes.mjs', import.meta.url), 'utf8');
const extract = vm.runInNewContext(audit.slice(audit.indexOf('function extractFunction('), audit.indexOf('function evaluate(')) + ';extractFunction', { assert });
const address = '0x' + '1'.repeat(40), target = '0x' + '2'.repeat(40);
let checks = 0;
const pass = text => console.log('PASS ' + ++checks + ': ' + text);

const manifest = JSON.parse(read('manifest.json'));
assert.doesNotMatch(JSON.stringify([manifest.host_permissions, manifest.content_scripts]), /fomo\.family/i);
assert.doesNotMatch(background, /fomoFetchTokenShared|fomo-rank-collect|\/extension\/fomo-rank-result|['"]fomo-token['"]/);
for (const source of [content, popup, debot]) {
  assert.match(source, /enableFomoFeed: false/);
  assert.match(source, /enablePumpFeed: true/);
  assert.doesNotMatch(source, /\b(?:enableFomoPanel|enableFomoShareBadge|enableFomoHolderPnl|mergeFomoHolders|loadFomoSupply)\b/);
}
pass('无 FOMO 站点授权、持仓入口及查询；保留 985 的 FOMO 和 Pump 推送开关');

const route = vm.createContext({ location: { pathname: '' } });
const map = content.match(/const FOMO_NETWORK_ID = [^;]+;/)[0];
vm.runInContext(map + '\n' + extract(content, 'currentTokenRoute'), route);
for (const [chain, id] of Object.entries({ arc: 5042, eth: 1, bsc: 56, sol: 1399811149, base: 8453, monad: 143, robinhood: 4663 })) {
  route.location.pathname = '/' + chain + '/token/' + address;
  assert.equal(route.currentTokenRoute().networkId, id);
}
for (const pathname of ['/arc/address/' + address, '/unknown/token/' + address, '/']) {
  route.location.pathname = pathname;
  assert.equal(route.currentTokenRoute(), null);
}
pass('GMGN 仍识别 Arc 5042 及其他原有链，非代币页不触发持仓读取');

const feed = vm.createContext({});
const maps = ['FOMO_FEED_TYPE', 'FOMO_CHAIN_SLUG'].map(n => background.match(new RegExp('const ' + n + ' = \\{[\\s\\S]*?\\n\\};'))[0]);
vm.runInContext([...maps, ...['monitorFeedImageUrl', 'slimFomoEvent', 'pumpFeedChainSlug', 'slimPumpEvent']
  .map(name => extract(background, name))].join('\n'), feed);
const ts = Date.now(), tokenImage = '/media-cache/arc.png';
const trades = ['chain5042', 'Chain 5042', 'Arc'].map((chainName, i) => feed.slimFomoEvent({
  key: 'fomo-' + i, eventType: i === 1 ? 'FOMO_SELL' : 'FOMO_BUY', ts, chainName, tokenAddress: target,
  symbol: 'TEST', tokenImage, userName: 'Fixture', usd: 38,
}));
assert.deepEqual(trades.map(e => [e.chain, e.type]), [['arc','buy'], ['arc','sell'], ['arc','buy']]);
assert.equal(trades[0].img, 'https://www.985monitor.xyz' + tokenImage);
const sol = 'So11111111111111111111111111111111111111112';
trades.push(feed.slimPumpEvent({ key: 'pump-1', eventType: 'PUMP_TRADE', ts, content: { pumpTrade: {
  side: 'sell', chain: 'sol', mint: sol, wallet: 'fixture', symbol: 'SOL', image: '/media-cache/sol.png',
} } }));
assert.equal(trades.at(-1).source, 'pump');
pass('985 传来的 Arc 链别名、买卖方向和代币图标正常解析，Pump 事件仍独立解析');

const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const page = await context.newPage();
  const url = 'https://gmgn.ai/arc/token/' + address;
  const errors = [], direct = [];
  page.setDefaultTimeout(5000);
  page.on('pageerror', error => errors.push(error.message));
  await context.route('**/*', r => {
    const request = r.request().url();
    if (request === url) return r.fulfill({ contentType: 'text/html', body:
      '<main><div data-sentry-component="BaseInfoBar"><span id="token-base-symbol" data-symbol="ARC">ARC</span>' +
      '<span id="token-base-address" data-addr="' + address + '">address</span></div>' +
      '<div id="feed"></div></main>' });
    if (new URL(request).hostname.match(/(^|\.)fomo\.family$/i)) direct.push(request);
    if (r.request().resourceType() === 'image') return r.fulfill({ contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>' });
    return r.abort();
  });
  await page.goto(url);
  await page.evaluate(() => {
    const saved = { enableFomoPanel: true, enableFomoShareBadge: true, enableFomoHolderPnl: true,
      mergeFomoHolders: true, fomoPanelOpen: true, enableFomoFeed: true, enablePumpFeed: true,
      enableMarkedHolders: true, markedHolders: [], markedListMigratedV2: true, enableFlapTax: false };
    window.opened = []; window.messages = []; window.changes = []; window.nav = [];
    window.open = url => { opened.push(url); return null; };
    document.addEventListener('gdh-navigate', () => nav.push([
      document.documentElement.dataset.gdhNav, document.documentElement.dataset.gdhNavSpaOnly,
    ]));
    window.chrome = {
      runtime: { getURL: name => 'data:,', onMessage: { addListener() {} },
        sendMessage(message, cb) { messages.push(message.type); cb?.({ ok: false }); return Promise.resolve({ ok: false }); } },
      storage: { onChanged: { addListener: cb => changes.push(cb) }, local: {
        get(defaults, cb) {
          const result = Object.fromEntries(Object.entries(defaults).map(([k, v]) => [k, saved[k] ?? v]));
          if (cb) queueMicrotask(() => cb(result)); else return Promise.resolve(result);
        },
        set(values, cb) { Object.assign(saved, values); cb?.(); return Promise.resolve(); },
      } },
    };
  });
  await page.addScriptTag({ content: read('monitor-feed-filters.js') });
  // Test hooks inside the content IIFE, leaving production card rendering, click handlers and badge placement intact.
  await page.addScriptTag({ content: content.replace(/\}\)\(\);\s*$/, [
    'window.arcTest = { buildFomoFeedCard, renderTokenMarkedBadge, scanVisibleCards,',
    '  seed(token) { markedMap.set(token, [{name:"Tester", amount:20, supply:1000, usd:50}]); } };',
    '})();',
  ].join('\n')) });
  assert.deepEqual(errors, []);
  await page.evaluate(({ address, trades }) => {
    arcTest.scanVisibleCards();
    for (const listener of changes) listener({ enableFomoPanel: {newValue:true}, enableFomoShareBadge:{newValue:true} }, 'local');
    arcTest.seed(address);
    arcTest.renderTokenMarkedBadge();
    for (const ev of trades) document.querySelector('#feed').append(arcTest.buildFomoFeedCard(ev));
  }, { address, trades });
  assert.equal(await page.locator('.gdh-fomo-launcher,.gdh-fomo,.gdh-fomo-share,.gdh-fomo-share-badge').count(), 0);
  assert.match(await page.locator('.gdh-token-marked-badges .gdh-marked').textContent(), /2%/);
  assert.equal(await page.locator('[data-gdh-feed-source="fomo"]').count(), 3);
  assert.equal(await page.locator('[data-gdh-feed-source="pump"]').count(), 1);
  assert.equal(await page.locator('[data-gdh-feed-source="fomo"] .gdh-fomofeed__logo img').first().getAttribute('src'), trades[0].img);
  pass('旧配置开启也不出现 FOMO 持仓浮窗和占比；独立标注人物 2% 徽章及转发卡片保留');
  await page.locator('[data-gdh-feed-source="fomo"] .gdh-fomofeed__sym').nth(1).click();
  await page.locator('[data-gdh-feed-source="pump"] .gdh-fomofeed__sym').click();
  assert.deepEqual(await page.evaluate(() => nav), [['/arc/token/' + target, '1'], ['/sol/token/' + sol, '1']]);
  assert.equal(page.url(), url);
  assert.deepEqual(await page.evaluate(() => opened), []);
  assert.deepEqual(await page.evaluate(() => messages.filter(t => /fomo/i.test(t) && t !== 'fomo-feed')), []);
  assert.deepEqual(direct, []);
  assert.deepEqual(errors, []);
  pass('Arc 与 SOL 卡片交给 GMGN 站内导航，未刷新、未直连、未打开 FOMO 登录窗');
} finally { await browser.close(); }
