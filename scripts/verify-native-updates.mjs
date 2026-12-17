import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const read = name => fs.readFileSync(path.join(process.env.BGM_TEST_SOURCE || fileURLToPath(new URL('../', import.meta.url)), name), 'utf8');
const content = read('content.js');
function section(start, end) {
  const i = content.indexOf(start), j = content.indexOf(end, i + 1);
  assert(i >= 0 && j > i);
  return content.slice(i, j);
}
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', r => r.fulfill({ contentType: 'text/html', body: '<body></body>' }));
  await page.goto('https://gmgn.ai/');
  const source = read('aggregate-monitor.js').replace('  // Bounded, visible-page-only maintenance.', `
  window.sample = () => { collectNative(); return engine.snapshot({ minBuyers: 1 }); };
  window.filtered = () => engine.snapshot({ minBuyers: 2, chain: 'eth' });
  // Bounded, visible-page-only maintenance.`);
  await page.addScriptTag({ content: source });
  const results = await page.evaluate(() => {
    const wallet = '0x' + 'a'.repeat(40), token = '0x' + 'b'.repeat(40);
    const stamp = Date.now() - 1000;
    const trade = { side: 'buy', chain: 'bsc', maker: wallet, base_address: token, timestamp: stamp, transaction_hash: '0x1' };
    function panel(data) {
      const el = document.createElement('section');
      el.setAttribute('data-sentry-component', 'TrackingBody');
      el.__reactFiber$test = { memoizedProps: { data } };
      document.body.appendChild(el);
      return el;
    }
    const rows = [trade];
    const root = panel(rows);
    const missing = sample().rows[0].unknownAmounts;
    trade.amount_usd = 45;
    const filled = sample().rows[0].buyUsd;
    rows.unshift({ ...trade, transaction_hash: '0x2', amount_usd: 60 });
    const added = sample().rows[0].buyUsd;
    root.__reactFiber$test.memoizedProps.data = [null, { ...trade, __gdhFeed: true, transaction_hash: '0x3' },
      { side: 'sell', chain: 'bsc', token_address: token, maker_info_address: wallet, timestamp: stamp + 1, tx_hash: '0x4', cost_usd: 20, is_open_or_close: 1 }];
    panel([{ ...trade, chain: 'eth', transaction_hash: '0x5', amount_usd: 12 }]);
    const both = sample().rows;
    const latest = both.find(row => row.chain === 'bsc');
    const selected = filtered();
    return { missing, filled, added, total: both.length, net: latest.netUsd, closed: latest.closedCount,
      count: latest.buyCount, repeated: sample().events, chains: [...(selected.chains || [])].sort(), filtered: selected.rows.length };
  });
  console.log('Aggregate:', JSON.stringify(results));
  await page.addScriptTag({ content: `
    const settings = {}, REMIND_TOAST_SELECTOR = '[data-sentry-component="RemindToast"]';
    let remindContainer = null, fail = false;
    const seen = [];
    function showRemindCard(info) { if (fail) throw new Error('simulated render error'); seen.push(info); }
    ${section('  function remindInfoFromToast(', '  function showRemindCard(')}
    ${section('  function scanRemindToasts(', '  function scanFrontrunLightning(')}
  ` });
  const reminders = await page.evaluate(() => {
    const node = document.createElement('a');
    node.setAttribute('data-sentry-component', 'RemindToast');
    node.style.setProperty('display', 'flex', 'important');
    document.body.appendChild(node);
    scanRemindToasts();
    const empty = [seen.length, node.style.display];
    const route = '/bsc/token/0x' + 'a'.repeat(40) + '?src=alert';
    node.href = location.origin + route;
    const update = value => {
      node.innerHTML = '<span>AMCO</span><span>Market Cap</span><span class="text-increase-100">$' + value + '</span>';
      scanRemindToasts(); scanRemindToasts();
    };
    update(11);
    const valid = seen[0]?.href === route && seen[0]?.symbol === 'AMCO' && seen[0]?.label === 'Market Cap' && seen[0]?.value === '$11';
    const hidden = node.style.display;
    update(22);
    node.href = 'https://example.org' + route;
    update(33);
    const safe = seen.at(-1)?.href === '';
    fail = true;
    update(44);
    const fallback = node.style.display;
    fail = false;
    scanRemindToasts();
    settings.enableRemindAlert = false;
    scanRemindToasts();
    return { empty, valid, hidden, safe, fallback, values: seen.map(i => i.value), restored: [node.style.display, node.style.getPropertyPriority('display')] };
  });
  console.log('Reminders:', JSON.stringify(reminders));
  assert.deepEqual(errors, []);
  assert.deepEqual(results, { missing: 1, filled: 45, added: 105, total: 2, net: 85, closed: 1, count: 2, repeated: 4, chains: ['bsc', 'eth'], filtered: 0 });
  assert.deepEqual(reminders, { empty: [0, 'flex'], valid: true, hidden: 'none', safe: true, fallback: 'flex', values: ['$11', '$22', '$33', '$44'], restored: ['flex', 'important'] });
  console.log('PASS native arrays update in place; fallback fields, multiple panels and all-chain selection; reused, late and failed price toasts');
} finally { await browser.close(); }
