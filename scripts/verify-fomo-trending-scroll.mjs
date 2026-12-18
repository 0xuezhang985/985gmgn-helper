// Offline legacy-settings replay. Run the real GMGN content script against a native Trending fixture.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = process.env.BGM_TEST_SOURCE || fileURLToPath(new URL('../', import.meta.url));
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
const legacy = { enableFomoTrending: true, enableFomoTrendingFooter: true, enableFomoPanel: true,
  enableFomoShareBadge: true, enableFomoHolderPnl: true, mergeFomoHolders: true, fomoTranslate: true };
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const context = await browser.newContext({ serviceWorkers: 'block' });
  const errors = [], network = [];
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  page.on('pageerror', e => errors.push(e.message));
  const url = 'https://gmgn.ai/trending';
  await context.route('**/*', route => {
    if (route.request().url() !== url) { network.push(route.request().url()); return route.abort(); }
    return route.fulfill({ contentType: 'text/html', body:
      '<!doctype html><style>.native-body{height:420px;overflow:auto}</style>' +
      '<main data-sentry-component="Main"><nav><button data-testid="filter-tag-trending">Hot</button><button>Favorites</button></nav>' +
      '<div class="native-body"><div style="height:3000px">Native content untouched</div></div></main>' +
      '<footer><div><div><button data-testid="holding-float-toggle">Holdings</button></div></div>' +
      '<div><div data-sentry-component="WsStatusCom">Stable</div></div></footer>' });
  });
  await page.goto(url);
  await page.clock.install();
  await page.addStyleTag({ content: read('styles.css') });
  await page.evaluate(legacy => {
    const store = { ...legacy, enableFomoFeed: true, enablePumpFeed: true };
    window.messages = []; window.opened = []; window.listeners = []; window.runtimeListeners = [];
    window.open = url => { opened.push(url); return null; };
    window.chrome = {
      runtime: { onMessage: { addListener: cb => runtimeListeners.push(cb) }, getURL: s => 'data:,',
        sendMessage(message, cb) {
          messages.push(message.type);
          const answer = { ok: true, events: [], defaultWallets: [] };
          if (cb) queueMicrotask(() => cb(answer)); else return Promise.resolve(answer);
        } },
      storage: { onChanged: { addListener: cb => listeners.push(cb) }, local: {
        get(defaults, cb) {
          const result = Object.fromEntries(Object.entries(defaults).map(([k, v]) => [k, store[k] ?? v]));
          if (cb) queueMicrotask(() => cb(result)); else return Promise.resolve(result);
        },
        set(values, cb) { Object.assign(store, values); cb?.(); return Promise.resolve(); },
      } },
    };
    window.nativeBody = document.querySelector('.native-body');
    nativeBody.scrollTop = 1040;
    window.nativeClicks = 0;
    document.querySelector('nav button').addEventListener('click', () => nativeClicks++);
    document.documentElement.setAttribute('data-gdh-buy-aggregate-active', '1');
  }, legacy);
  for (const name of ['monitor-feed-filters.js', 'content.js']) await page.addScriptTag({ content: read(name) });
  await page.clock.fastForward(3000);
  assert.deepEqual(errors, []);
  assert.ok(await page.evaluate(() => messages.includes('fomo-feed') && messages.includes('pump-feed')),
    'the active aggregate monitor must still request both 985 feeds');
  console.log('PASS 1: full content scan retains both 985 feeds even with legacy storage');
  await page.locator('[data-testid="filter-tag-trending"]').click();
  await page.evaluate(legacy => {
    for (const enabled of [false, true]) {
      const changes = Object.fromEntries(Object.keys(legacy).map(k => [k, { newValue: enabled }]));
      for (const listener of listeners) listener(changes, 'local');
    }
    document.querySelector('footer').replaceWith(document.querySelector('footer').cloneNode(true));
    messages.length = 0;
    for (const type of ['gdh-fomo-push', 'gdh-pump-push']) {
      for (const listener of runtimeListeners) listener({ type }, {}, () => {});
    }
  }, legacy);
  assert.ok(await page.evaluate(() => messages.includes('fomo-feed') && messages.includes('pump-feed')),
    '985 push notifications still request their own feeds');
  await page.clock.fastForward(65000);
  assert.equal(await page.evaluate(() => nativeClicks), 1);
  assert.ok(await page.evaluate(() => nativeBody === document.querySelector('.native-body') && nativeBody.scrollTop === 1040));
  assert.equal(await page.locator('nav button').count(), 2);
  assert.equal(await page.locator('[data-testid="holding-float-toggle"]').isVisible(), true);
  assert.equal(await page.locator('[data-testid="gdh-fomo-trending"],.gdh-fomo-trending-panel,.gdh-fomo-footer,.gdh-fomo-launcher').count(), 0);
  console.log('PASS 2: native Trending tab, scrolling and footer survive settings changes and 985 pushes');
  assert.deepEqual(await page.evaluate(() => messages.filter(t => /fomo/i.test(t) && t !== 'fomo-feed')), []);
  assert.deepEqual(await page.evaluate(() => opened), []);
  assert.equal(context.pages().length, 1);
  assert.deepEqual(network, []);
  assert.equal(await page.locator('html').getAttribute('data-gdh-scan-error'), null);
  assert.deepEqual(errors, []);
  assert.doesNotMatch(read('popup.html'), /id="enable-fomo-trending(?:-footer)?"/);
  assert.doesNotMatch(read('background.js'), /['"]fomo-trending['"]|fetchFomoTrending\b/);
  console.log('PASS 3: no retired controls, requests, sign-in windows or scan errors after a polling interval');
} finally { await browser.close(); }
