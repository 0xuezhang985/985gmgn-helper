// Offline browser fixture. No personal profile, trading, or live HTTP.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const read = (name) => fs.readFileSync(new URL('../' + name, import.meta.url), 'utf8');
function cut(file, start, end) {
  const s = read(file),
    i = s.indexOf(start),
    j = s.indexOf(end, i + 1);
  assert.ok(i >= 0 && j > i, start);
  return s.slice(i, j);
}
const content = (a, b) => cut('content.js', a, b);
const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1024, height: 740 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*', (route) => route.abort());
  await page.setContent(
    '<header><button aria-haspopup="dialog" aria-controls=":alert:" aria-expanded="true"><svg data-icon="IconAlerton16pxRegular"></svg></button></header><div role="dialog" data-state="open" id=":alert:"><section style="width:420px;height:420px"><div><span>通知</span><button id="clear">清空</button><svg data-icon="IconClose16pxRegular"></svg></div><div class="overflow-auto no-scrollbar">原生历史</div></section></div>',
  );
  await page.addStyleTag({ content: read('styles.css') });
  await page.evaluate(() => {
    window.state = {
      enabled: false,
      graduateFour: true,
      graduateFlap: false,
      graduatePump: true,
      enableRemindAlert: false,
    };
    window.events = [];
    window.sent = [];
    window.now = 1808000000400;
    Date.now = () => now;
    window.fixture = { code: 0, data: [] };
    window.fetch = async (url, opts) => {
      if (url.startsWith('/static/config/'))
        return { ok: true, json: async () => ({ networks: { sol: [{ quoteAddressTypes: [4, 0, 100] }] } }) };
      window.req = JSON.parse(opts.body);
      return { ok: true, json: async () => fixture };
    };
    window.chrome = {
      runtime: { id: 'fixture', onMessage: { addListener: (f) => events.push(f) } },
      storage: {
        local: {
          get: async () => structuredClone(state),
          set: async (p) => {
            Object.assign(state, structuredClone(p));
            window.sync?.();
          },
        },
      },
      tabs: {
        query: async () => [{ id: 5, windowId: 88 }],
        sendMessage: async (id, msg) => {
          sent.push({ id, msg });
          events.forEach((fn) => fn(msg, {}, () => {}));
        },
      },
    };
    document.querySelector('#clear').onclick = () => (window.nativeDeleted = true);
  });
  await page.addScriptTag({
    content:
      '(()=>{' +
      cut('background.js', 'const NOTIFICATION_HISTORY_KEY =', '// BEGIN 985 GMGN FOLLOW BACKGROUND') +
      'Object.assign(window,{acceptGraduations,claimGraduationPoll,clearNotificationHistory,markNotificationHistoryRead});})();',
  });
  await page.evaluate(() => {
    window.senderTab = { tab: { id: 3, windowId: 88 } };
    chrome.runtime.sendMessage = (m, cb) => {
      if (m.type === 'graduation-poll') return Promise.resolve({ ok: claimGraduationPoll(Date.now()) });
      if (m.type === 'graduation-events') return acceptGraduations(m.rows, senderTab).then(cb);
      if (m.type === 'notification-history-read') return markNotificationHistoryRead().then(cb);
      if (m.type === 'notification-history-add') throw Error('duplicate history');
    };
  });
  await page.addScriptTag({
    content: [
      'const settings=state, currentTokenRoute=()=>null, gdhSpaNavigate=x=>window.route=x, scheduleScan=()=>{}, gmgnApiQuery=()=>"client_id=test";',
      content('const EVM_ADDR_RE =', '  /** 从 /xxx/address'),
      cut('page-bridge.js', '  // ---- Graduation bridge:', '  // 战壕卡：'),
      content('  const REMIND_TOAST_SELECTOR', '  // GMGN 代币路由与标注持仓使用的链映射。'),
      content('  function normalizedNotificationHistory(', '  function fomoUsd('),
      content('  function scanRemindToasts(', '  function scanFrontrunLightning('),
      'window.sync=()=>{notificationHistory=state.notificationHistoryV1||[];renderNotificationPanel()};configureGraduations();window.clearTimeout(graduationPollTimer);',
    ].join('\n'),
  });
  const result = await page.evaluate(async () => {
    const ca = '0x' + 'A'.repeat(40),
      sol = 'aBcD'.repeat(9),
      flap = '0x' + 'b'.repeat(40);
    const msg = (fid, id, label, ot, added = true) =>
      forwardGraduationMessage(
        JSON.stringify({
          channel: 'trenches_delta',
          data: [{ fid, a: added ? [id] : [], t: [{ a: id, c: 'bsc', f: { lpp: label, s: 'FOUR', ot } }] }],
        }),
      );
    const pump = (t) =>
      forwardGraduationMessage(
        JSON.stringify({
          channel: 'new_launched_info',
          data: [{ ba: sol, c: 'sol', lpp: 'Pump.fun', ot: t, s: 'SOL' }],
        }),
      );
    const flush = () => new Promise((res) => setTimeout(res, 0));
    const count = () => state.notificationHistoryV1?.length || 0;
    now += 10000;
    msg('bsc_ncp_1', ca, 'fourmeme', now);
    msg('bsc_cp_1', ca, 'fourmeme', now, false);
    msg('bsc_cp_1', ca, 'fourmeme', now - 50000);
    msg('bsc_cp_1', ca, 'fourmeme', 0);
    msg('bsc_cp_1', ca, 'openfour', now);
    msg('bsc_cp_1', flap, 'flap', now);
    msg('bsc_cp_1', ca, 'pump', now);
    pump(now - 1000000);
    await flush();
    const initial = count();
    msg('bsc_cp_1', ca, 'fourmeme', Math.floor(now / 1000));
    msg('bsc_cp_1', ca.toLowerCase(), 'fourmeme_agent', now * 1000);
    pump(now);
    await flush();
    const same = { platform: 'four', chain: 'bsc', address: ca, symbol: 'FOUR', opened: now };
    await Promise.all([acceptGraduations([same], senderTab), acceptGraduations([same], senderTab)]);
    const after = count();
    state.graduateFlap = true;
    configureGraduations();
    clearTimeout(graduationPollTimer);
    now += 2000;
    const card = document.createElement('a');
    card.href = '/bsc/token/' + flap;
    card.dataset.testid = 'trench-token-card';
    card['__reactFiber$test'] = {
      memoizedProps: {
        item: {
          address: flap,
          symbol: 'Flap',
          launchpad_platform: 'flap_stocks',
          open_timestamp_us: now * 1000,
        },
      },
    };
    document.body.appendChild(card);
    scanGraduationCards();
    scanGraduationCards();
    await flush();
    const cards = count();
    const extra = '0x' + 'd'.repeat(40);
    fixture.data = [
      {
        chain: 'bsc',
        near_completion: { tokens: [{ a: ca, lpp: 'four', ot: now }] },
        completed: {
          tokens: [
            { a: extra, lpp: 'bn_fourmeme', s: 'extra', ot: now },
            { a: flap, lpp: 'flap', ot: now },
          ],
        },
      },
      { chain: 'sol', completed: { tokens: [] } },
    ];
    await pollGraduations();
    clearTimeout(graduationPollTimer);
    await flush();
    const other = '0x' + 'c'.repeat(40);
    const parallel = await Promise.all(
      [1, 2, 3].map(() => acceptGraduations([{ ...same, address: other }], senderTab)),
    );
    scanRemindToasts();
    ensureNotificationLauncher();
    return {
      initial,
      after,
      cards,
      total: count(),
      parallel: parallel.map((i) => i.count),
      sol: state.notificationHistoryV1.find((i) => i.symbol === 'SOL')?.href,
      dest: sent.map((i) => i.id),
      visible: document.querySelectorAll('[data-gdh-graduated]').length,
      chains: req.params.map((p) => p.chain),
    };
  });
  assert.deepEqual(result, {
    initial: 0,
    after: 2,
    cards: 3,
    total: 5,
    parallel: [1, 0, 0],
    sol: '/sol/token/' + 'aBcD'.repeat(9),
    dest: [5, 5, 5, 5, 5],
    visible: 3,
    chains: ['bsc', 'sol'],
  });
  console.log(
    'PASS graduation: live delta, snapshot, mounted card, disabled launchpad, old timestamps, chain casing, cross-tab dedup and visibility',
  );
  assert.deepEqual(
    await page.evaluate(() =>
      req.params.map((p) => p.completed.quote_address_type.includes(p.chain === 'bsc' ? 6 : 100)),
    ),
    [true, true],
  );
  assert.deepEqual(
    await page.evaluate(() =>
      req.params.map((p) => p.completed.launchpad_platform.includes(p.chain === 'bsc' ? 'flap' : 'Pump.fun')),
    ),
    [true, true],
  );
  await page.locator('.gdh-remind-card__close').evaluateAll((nodes) => nodes.forEach((n) => n.click()));
  await page.locator('.gdh-native-alert-tab').click();
  assert.equal(await page.locator('.gdh-native-history .gdh-notification__item').count(), 5);
  assert.equal(await page.locator('#clear').isVisible(), false);
  await page.locator('.gdh-native-history .gdh-notification__close').click();
  assert.equal(await page.locator('#clear').isVisible(), true);
  await page.evaluate(() => {
    const dialog = document.getElementById(':alert:');
    dialog.innerHTML =
      '<section style="width:340px;height:410px"><div class="flex justify-between items-center border-b"><div>消息中心</div><button id="read">全部已读</button></div><div><div><span class="pi-tabs-tab">公告</span></div><div>通知</div></div></section>';
    syncNativeAlertHistory();
  });
  await page.locator('.gdh-native-alert-tab').click();
  assert.equal(await page.locator('#read').isVisible(), false);
  await page.locator('.gdh-native-history .gdh-notification__item').filter({ hasText: 'SOL' }).click();
  assert.equal(await page.evaluate(() => window.route), result.sol);
  assert.ok(!(await page.evaluate(() => window.nativeDeleted)));
  assert.equal(
    await page.evaluate(async () => {
      await clearNotificationHistory();
      await acceptGraduations(
        [{ chain: 'bsc', platform: 'four', address: '0x' + 'a'.repeat(40), opened: now }],
        senderTab,
      );
      return state.notificationHistoryV1.length;
    }),
    0,
  );
  assert.deepEqual(
    await page.evaluate(async () => {
      const empty = graduationSnapshot({ data: [{ chain: 'bsc', completed: { tokens: [] } }] }, ['bsc']);
      const addr = '0x' + 'e'.repeat(40);
      state.graduateFour = false;
      configureGraduations();
      clearTimeout(graduationPollTimer);
      const disabled = await graduationQueries(['bsc']);
      const send = () =>
        forwardGraduationMessage(
          JSON.stringify({
            channel: 'trs_delta',
            data: {
              fid: 'bsc_cp_1',
              a: [addr],
              t: [{ a: addr, n: 'bsc', f: { lpp: 'fourmeme', s: 'Four', ot: now } }],
            },
          }),
        );
      send();
      const before = graduationRecent.has('bsc:' + addr);
      state.graduateFour = true;
      configureGraduations();
      clearTimeout(graduationPollTimer);
      now += 2000;
      send();
      return [
        empty,
        disabled[0].completed.launchpad_platform.includes('fourmeme'),
        before,
        graduationRecent.has('bsc:' + addr),
      ];
    }),
    [null, false, false, true],
  );
  assert.deepEqual(errors, []);
  console.log(
    'PASS native alert entry, separate local list, open token, original controls and clear without replay',
  );
} finally {
  await browser.close();
}
