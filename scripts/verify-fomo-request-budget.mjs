// The new direct request budget is zero, including pages carrying old opt-ins.
// Run the real content bundles in isolated mock pages. No extension/native host is installed.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const read = file => fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const manifest = JSON.parse(read('manifest.json'));
const browser = await chromium.launch({ headless: true, args: ['--proxy-server=http://127.0.0.1:1'] });
try {
  const address = '0x' + 'b'.repeat(40);
  for (const host of ['gmgn.ai', 'debot.ai']) {
    const ctx = await browser.newContext({ serviceWorkers: 'block' });
    const page = await ctx.newPage();
    const unwanted = [], errors = [];
    const route = 'https://' + host + (host === 'gmgn.ai' ? '/bsc/token/' : '/token/bsc/') + address;
    page.on('pageerror', error => errors.push(error.message));
    ctx.on('page', () => unwanted.push('new page'));
    await ctx.route('**/*', request => {
      const url = new URL(request.request().url());
      if (url.href === route && request.request().isNavigationRequest())
        return request.fulfill({ contentType: 'text/html', body: '<!doctype html><body><main><div data-sentry-component="TrackerListItem"></div></main></body>' });
      if (/(^|\.)fomo\.family$/i.test(url.hostname)) unwanted.push(url.hostname);
      return request.abort();
    });
    await page.clock.install();
    await page.goto(route);
    await page.evaluate(() => {
      const legacy = {
        enableFomoPanel: true, fomoPanelOpen: true, debotFomoPanelOpen: true, enableFomoTrending: true,
        enableFomoTrendingFooter: true, fomoTranslate: true, mergeFomoHolders: true,
        enableFomoHolderPnl: true, enableFomoShareBadge: true, fomoToken: { exp: 1 },
      };
      const state = { ...legacy, enabled: true, enableFomoFeed: true, enablePumpFeed: true };
      const listeners = [], updates = [], messages = [], reads = [], writes = [];
      const reply = (value, done) => done ? queueMicrotask(() => done(value)) : Promise.resolve(value);
      window.chrome ??= {};
      window.chrome.runtime = {
        id: 'fixture',
        onMessage: { addListener(handler) { listeners.push(handler); } },
        sendMessage(message, done) {
          messages.push(message.type);
          return reply({ ok: true, events: [] }, done);
        },
      };
      window.chrome.storage = {
        local: {
          get(keys, done) {
            const names = keys == null ? Object.keys(state) : typeof keys === 'string' ? [keys]
              : Array.isArray(keys) ? keys : Object.keys(keys);
            reads.push(...names);
            return reply(Object.fromEntries(names.map(key => [key, state[key] ?? keys?.[key]])), done);
          },
          set(patch, done) { writes.push(...Object.keys(patch)); return reply(undefined, done); },
        },
        onChanged: { addListener(handler) { updates.push(handler); } },
      };
      window.fixture = { messages, reads, writes,
        restore() {
          const changes = Object.fromEntries(Object.entries(legacy).map(([k, newValue]) => [k, { newValue }]));
          updates.forEach(fn => fn(changes, 'local'));
          document.dispatchEvent(new Event('visibilitychange'));
        },
        notify() {
          const before = messages.length;
          for (const type of ['gdh-fomo-push', 'gdh-pump-push'])
            listeners.forEach(fn => fn({ type }, {}, () => {}));
          return messages.slice(before);
        },
      };
    });
    const bundle = manifest.content_scripts.find(s => s.matches.includes('https://' + host + '/*')
      && s.js.some(file => /^(debot-)?content\.js$/.test(file)));
    for (const file of bundle.js) {
      if (file === 'brew-content.js') continue;
      await page.addScriptTag({ content: read(file) });
    }
    await page.clock.runFor(350);
    await page.evaluate(() => window.fixture.restore());
    await page.clock.fastForward(180000);
    await page.clock.runFor(350);
    const refreshed = await page.evaluate(() => window.fixture.notify());
    await page.clock.runFor(350);
    const { messages, reads, writes, panel } = await page.evaluate(() => ({
      messages: fixture.messages, reads: fixture.reads, writes: fixture.writes,
      panel: !!document.querySelector('.gdh-fomo, .gdh-fomo-launcher, .gdh-fomo-trending-panel, .gdh-fomo-footer, .gdh-debot-fomo, .gdh-debot-fomo-launcher'),
    }));
    assert.deepEqual(errors, [], host);
    assert.deepEqual(unwanted, [], host);
    assert.equal(page.url(), route);
    assert.equal(panel, false, host);
    assert.deepEqual([...reads, ...writes].filter(key => /^(?:fomoToken|fomoSessionRecoveryV1|fomoPage)$/.test(key)), []);
    assert.deepEqual(messages.filter(type => /^fomo-/.test(type) && type !== 'fomo-feed'), []);
    assert.deepEqual(refreshed.filter(type => type === 'fomo-feed' || type === 'pump-feed').sort(),
      ['fomo-feed', 'pump-feed'], host + ': 985 推送到达后，两路快照都应刷新');
    console.log('PASS ' + host + ': 旧开关全开、偏好回写及三分钟定时刷新，零直连、零开窗；两路 985 推送可唤醒');
    await ctx.close();
  }
} finally {
  await browser.close();
}
