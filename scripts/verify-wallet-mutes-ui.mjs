// node scripts/verify-wallet-mutes-ui.mjs — 本地文件、隔离的 Chromium 和模拟的扩展 API。
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const mixed = '0x' + 'aB'.repeat(20), wallet = mixed.toLowerCase(), other = '0x' + '12'.repeat(20);
const ca = '0x' + 'cD'.repeat(20), token = ca.toLowerCase(), next = '0x' + 'eF'.repeat(20);
const sol = 'Ab' + '3'.repeat(30), mint = 'Zz' + '5'.repeat(42);
const hostile = '<img src=x onerror=alert(1)>' + '超长'.repeat(600);
const rules = { enabled: false, rev: 7, groups: [], personal: {}, labels: { [wallet]: 'Saved label' } };
const pairs = [
  { wallet, chain: 'bsc', token, symbol: 'Gem', label: 'Whale', at: 1700000000000 },
  { wallet, chain: 'eth', token, symbol: hostile, label: hostile, at: 1700000000001 },
  { wallet: other, chain: 'bsc', token, symbol: 'Twin', label: 'Another', at: 1700000000002 },
  { wallet: sol, chain: 'sol', token: mint, symbol: 'Cloud', label: '晴天', at: 1700000000003 }
];
const errors = [];
const browser = await chromium.launch({
  headless: true, executablePath: chromium.executablePath(),
  args: ['--disable-background-networking', '--host-resolver-rules=MAP * ~NOTFOUND']
});
try {
  const page = await browser.newPage({ offline: true, serviceWorkers: 'block', viewport: { width: 1150, height: 790 } });
  page.setDefaultTimeout(4000);
  page.on('pageerror', err => errors.push(err.message));
  page.on('dialog', dialog => { errors.push(dialog.message()); return dialog.dismiss(); });
  await page.route('**/*', route => {
    if (route.request().url().startsWith('file:')) return route.continue();
    errors.push('非本地请求：' + route.request().url());
    return route.abort();
  });
  await page.addInitScript(({ rules, pairs }) => {
    const data = { walletRulesV1: rules, walletTokenMutesV1: pairs }, listeners = [];
    window.writes = [];
    window.messages = [];
    window.reply = { ok: true };
    window.publish = (patch, area = 'local') => {
      if (area === 'local') Object.assign(data, patch);
      const changes = Object.fromEntries(Object.entries(patch).map(([k, newValue]) => [k, { newValue }]));
      for (const cb of listeners) cb(structuredClone(changes), area);
    };
    window.chrome = {
      storage: {
        local: {
          get: async keys => structuredClone(Object.fromEntries([].concat(keys).map(k => [k, data[k]]))),
          set: async patch => { writes.push(patch); publish(patch); }
        },
        onChanged: { addListener: cb => listeners.push(cb) }
      },
      // A response does not imply an onChanged event. Tests issue them separately.
      runtime: { sendMessage: async msg => { messages.push(structuredClone(msg)); return reply; } }
    };
    URL.createObjectURL = blob => { window.backup = blob.text(); return '#'; };
    HTMLAnchorElement.prototype.click = () => {};
  }, { rules, pairs });
  const $ = id => page.locator('#wr-' + id);
  const rows = page.locator('.wr-mute-pair');
  const publish = items => page.evaluate(value => publish({ walletTokenMutesV1: value }), items);
  const search = async (query, expected) => {
    await $('mute-search').fill(query);
    assert.equal(await rows.count(), expected, query);
  };
  const draftIntact = async () => {
    assert.equal(await $('label').inputValue(), 'Draft label');
    assert.equal(await $('min').inputValue(), '987');
    assert.match(await $('status').innerText(), /Unsaved|未保存/);
    assert.equal(await $('conflict').isVisible(), false);
    assert.equal(await $('enabled').isChecked(), false);
    assert.equal(await $('wallet-count').innerText(), '1');
  };
  await page.goto(new URL('../popup.html?rules=1&wallet=' + mixed, import.meta.url).href);
  assert.equal(await $('mutes').innerText(), 'Muted pairs');
  assert.equal(await $('state').innerText(), 'Paused');
  await $('export').click();
  assert.deepEqual(JSON.parse(await page.evaluate(() => backup)), rules);
  await $('label').fill('Draft label');
  await $('min').fill('987');
  await $('mutes').click();
  assert.equal(await rows.count(), pairs.length);
  assert.match(await $('mute-help').innerText(), /paused.*JSON/);
  assert.equal(await $('mute-dialog').locator('img,svg,script').count(), 0);
  assert.ok((await rows.allTextContents()).some(s => s.includes(hostile)));
  for (const width of [1150, 840, 700]) {
    await page.setViewportSize({ width, height: 740 });
    for (const id of ['mute-dialog', 'mute-list']) {
      assert.ok(await $(id).evaluate(el => el.scrollWidth <= el.clientWidth + 1), id + ' @ ' + width);
    }
  }
  await page.setViewportSize({ width: 1150, height: 790 });
  await search('whALE', 1);
  for (const field of ['Whale', wallet, 'Gem', 'BSC', token, 'Unmute']) assert.ok((await rows.innerText()).includes(field));
  await search('gEm', 1);
  await search(mixed, 2);
  await search(ca, 3);
  await search('晴天', 1);
  await search(sol.toLowerCase(), 0);
  await search(mint, 1);
  await search(mint.toLowerCase(), 0);
  await search('', 4);
  await $('mute-filter').selectOption('bsc');
  assert.equal(await rows.count(), 2);
  await $('mute-filter').selectOption('');
  console.log('通过：默认英文、总开关暂停、备份隔离、五字段展示、搜索筛选、长文本与注入。');

  for (const [addr, chain, contract] of [[mixed.slice(0, -1), 'bsc', ca], [mixed, 'bsc', '0x123'],
    [mixed, 'bad chain', ca], [mixed, 'sol', mint], [sol, 'sol', ca], [sol, 'sol', '0' + mint.slice(1)]]) {
    await $('mute-wallet').fill(addr);
    await $('mute-chain').fill(chain);
    await $('mute-token').fill(contract);
    await $('mute-add').click();
    assert.ok(await $('mute-status').evaluate(el => el.classList.contains('wr-error')));
  }
  assert.deepEqual(await page.evaluate(() => messages), []);
  await $('mute-wallet').fill(' ' + mixed + ' ');
  await $('mute-chain').fill(' BASE ');
  await $('mute-token').fill(next);
  await $('mute-symbol').fill(' Amber ');
  await page.evaluate(error => { window.reply = { ok: false, error }; }, hostile);
  await $('mute-add').click();
  assert.ok((await $('mute-status').innerText()).includes(hostile));
  assert.equal(await $('mute-status').locator('img').count(), 0);
  assert.equal(await $('mute-token').inputValue(), next);
  await page.evaluate(() => { window.reply = { ok: true }; });
  await $('mute-add').click();
  const item = { wallet, chain: 'base', token: next.toLowerCase(), symbol: 'Amber', label: 'Saved label' };
  const add = { type: 'gdh-wallet-token-mute', action: 'add', item };
  assert.deepEqual(await page.evaluate(() => messages), [add, add]);
  assert.equal(await rows.count(), 4);
  await page.evaluate(() => publish({ walletTokenMutesV1: [] }, 'sync'));
  assert.equal(await rows.count(), 4);
  await publish([...pairs, { ...item, at: Date.now() }]);
  assert.equal(await rows.count(), 5);
  await $('mute-close').click();
  await draftIntact();
  assert.deepEqual(await page.evaluate(() => writes), []);
  console.log('通过：输入校验、EVM 小写、失败保留输入，仅 local.onChanged 更新列表。');

  await $('lang').click();
  assert.equal(await $('mutes').innerText(), '单币屏蔽');
  await $('wallet-mutes').click();
  assert.match(await $('mute-help').innerText(), /独立.*总开关.*JSON/);
  assert.equal(await rows.count(), 3);
  assert.equal(await $('mute-wallet').inputValue(), wallet);
  assert.equal(await $('mute-wallet').isEditable(), false);
  await $('mute-token').fill(ca);
  await $('mute-filter').selectOption('bsc');
  await search('Whale', 1);
  await publish(pairs);
  assert.equal(await $('mute-token').inputValue(), ca);
  assert.equal(await $('mute-search').inputValue(), 'Whale');
  assert.equal(await $('mute-filter').inputValue(), 'bsc');
  await rows.getByRole('button', { name: '解除' }).click();
  const { at, ...removed } = pairs[0];
  assert.deepEqual(await page.evaluate(() => messages.at(-1)), { ...add, action: 'remove', item: removed });
  assert.equal(await rows.count(), 1);
  await publish(pairs.slice(1));
  assert.equal(await rows.count(), 0);
  await $('mute-filter').selectOption('');
  await search('', 1);
  await $('mute-all').click();
  assert.equal(await rows.count(), 3);
  await $('mute-wallet').fill(sol);
  await $('mute-chain').fill('SOL');
  await $('mute-token').fill(mint.toLowerCase());
  await $('mute-label').fill('夜航');
  await $('mute-add').click();
  assert.deepEqual(await page.evaluate(() => messages.at(-1)), {
    ...add, item: { wallet: sol, chain: 'sol', token: mint.toLowerCase(), label: '夜航', symbol: '' }
  });
  await page.keyboard.press('Escape');
  await draftIntact();
  assert.deepEqual(await page.evaluate(() => writes), [{ walletRulesLangV1: 'zh' }]);
  console.log('通过：中文、个人钱包限定、精确解除、Sol 大小写、外部变化不覆盖两个表单。');

  const many = Array.from({ length: 85 }, (_, i) => ({ ...pairs[0], token: '0x' + String(i).padStart(40, '0'), symbol: 'Coin' + i }));
  await publish(many);
  await $('mutes').click();
  assert.equal(await rows.count(), 80);
  await $('mute-list').locator('.wr-more').click();
  assert.equal(await rows.count(), 85);
  await search('Coin84', 1);
  await publish(undefined);
  assert.equal(await rows.count(), 0);
  await $('mute-close').click();
  await draftIntact();
  assert.deepEqual(errors, []);
  assert.deepEqual(await page.evaluate(() => writes), [{ walletRulesLangV1: 'zh' }]);
  console.log('通过：分页、全名单搜索、清空存储；无规则写入或页面错误。');
} finally {
  await browser.close();
}
