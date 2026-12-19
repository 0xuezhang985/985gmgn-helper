// 真 MV3 扩展、临时配置、离线 GMGN 页面。持仓来自原生表，行情来自页面唯一的模拟连接。
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = fileURLToPath(new URL('..', import.meta.url)).replace(/[\\/]$/, '');
const socketUrl = 'wss://ws.gmgn.ai/ws';
const addresses = ['a', 'b'].map(c => '0x' + c.repeat(40));
const subscription = { channel: 'token_stat', action: 'subscribe', data: [{ chain: 'bsc', addresses }] };
const html = `<!doctype html><meta charset="utf-8">
<style>
  #behind, #positions { position:fixed; top:80px; left:90px; width:320px; height:210px; }
  #positions { background:white; z-index:20; }
  #table { width:300px; height:160px; }
  #close { visibility:visible; pointer-events:auto; width:100px; height:32px; }
  #other, #dock { position:fixed; top:100px; left:500px; }
  #dock { left:700px; }
  #toggle { position:fixed; bottom:8px; left:100px; }
</style>
<body>
<button id="behind">底层图表</button>
<div id="other" data-sentry-component="CustomRndView"><button>交易浮窗</button></div>
<aside id="dock"><div data-sentry-component="CustomRndView">
  <div data-sentry-component="PositionView"><button data-testid="position-table-floating">停靠持仓</button></div>
</div></aside>
<button id="toggle" data-testid="holding-float-toggle" aria-pressed="false"><span>持仓</span></button>
<template id="panel">
  <div id="positions" data-sentry-component="CustomRndView">
    <div data-sentry-component="PositionView">
      <button id="close">关闭</button>
      <div id="table" data-testid="position-table-floating"><div data-sentry-component="SmToken">TEST</div></div>
    </div>
  </div>
</template>
<script>
  localStorage.setItem('tgInfo', JSON.stringify({token:{access_token:'x'.repeat(24)}}));
  const toggle = document.querySelector('#toggle');
  const wallet = '0x' + 'c'.repeat(40);
  const rows = ${JSON.stringify(addresses)}.map((token_address,i) => ({
    chain:'bsc', wallet_address:wallet, token_address, symbol:'TEST' + i, balance:10,
    details:[{address:wallet, balance:10, accu_amount:10, accu_cost:10, accu_fee:0}]
  }));
  window.positions = [rows[0]];
  window.clicks = { behind:0, other:0, dock:0, toggle:0, modified:0, close:0 };
  for (const id of ['behind','other','dock']) document.getElementById(id).onclick = () => clicks[id]++;
  function closePanel() {
    document.querySelector('#positions').remove();
    toggle.setAttribute('aria-pressed','false');
  }
  function openPanel(alternate = false) {
    document.body.append(document.querySelector('#panel').content.cloneNode(true));
    if (alternate) {
      const wrapper = document.querySelector('#positions');
      wrapper.removeAttribute('data-sentry-component');
      wrapper.className = 'float-outline cursor-move';
      wrapper.setAttribute('role', 'button');
    }
    document.querySelector('#close').onclick = () => { clicks.close++; closePanel(); };
    document.querySelector('#table > div').__reactFiber$fixture = { return:{memoizedProps:{data:window.positions}} };
    toggle.setAttribute('aria-pressed','true');
  }
  toggle.onclick = e => {
    if (e.shiftKey || e.ctrlKey || e.altKey || e.metaKey) { clicks.modified++; return; }
    clicks.toggle++;
    if (document.querySelector('#positions')) closePanel(); else openPanel(true);
  };
  openPanel();
  window.original = document.querySelector('#positions');
  window.originalTable = document.querySelector('#table');
  window.addPosition = () => { window.positions.push(rows[1]); originalTable.firstChild.textContent = 'TEST0, TEST1'; };
  const socket = new WebSocket('${socketUrl}');
  socket.onopen = () => socket.send(JSON.stringify(${JSON.stringify(subscription)}));
</script>`;

const ctx = await chromium.launchPersistentContext('', {
  headless: true, channel: 'chromium', viewport: { width: 1200, height: 780 },
  args: ['--disable-extensions-except=' + root, '--load-extension=' + root,
    '--disable-background-networking', '--proxy-server=http://127.0.0.1:1'],
});
try {
  const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker', { timeout: 8000 });
  const errors = [], sockets = [], sent = [], extra = [];
  await ctx.routeWebSocket('**/*', socket => {
    sockets.push(socket);
    socket.onMessage(frame => sent.push(JSON.parse(frame)));
  });
  await ctx.route('**/*', route => {
    const request = route.request(), url = new URL(request.url());
    if (url.protocol === 'chrome-extension:') return route.continue();
    if (url.origin === 'https://gmgn.ai' && request.isNavigationRequest()) {
      return route.fulfill({ contentType: 'text/html; charset=utf-8', body: html });
    }
    if (url.hostname.endsWith('gmgn.ai') && /holdings|token_stat|token_price/.test(url.pathname)) extra.push(url.pathname);
    return route.abort();
  });
  // 先等扩展首次安装初始化，避免升级重载把测试页的原生连接替换掉。
  const popup = await ctx.newPage();
  popup.setDefaultTimeout(8000);
  popup.on('pageerror', error => errors.push(error.message));
  await popup.goto('chrome-extension://' + new URL(sw.url()).hostname + '/popup.html');
  await popup.waitForFunction(() => document.querySelector('#enable-holding-surge').checked);
  assert.equal(await popup.locator('#holding-hide-panel').isChecked(), false);
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', error => errors.push(error.message));
  const settings = patch => sw.evaluate(values => chrome.storage.local.set(values), patch);
  const toggle = page.locator('#toggle span');
  const checkPanel = async hidden => {
    await page.waitForFunction(hide => {
      const panel = document.querySelector('#positions');
      if (!panel) return false;
      const css = getComputedStyle(panel);
      const target = document.elementFromPoint(110, 94)?.id;
      return hide ? css.visibility === 'hidden' && +css.opacity === 0 && target === 'behind'
        : css.visibility === 'visible' && +css.opacity === 1 && target === 'close';
    }, hidden);
    assert.deepEqual(await page.evaluate(() => ['#positions', '#table'].map(selector => {
      const rect = document.querySelector(selector).getBoundingClientRect();
      return [rect.width, rect.height];
    })), [[320, 210], [300, 160]], '隐藏不能破坏虚拟列表测量');
  };
  async function coverage(watched, ready) {
    let health;
    for (let i = 0; i < 40; i++) {
      health = await sw.evaluate(async () => {
        const [tab] = await chrome.tabs.query({ url: 'https://gmgn.ai/*' });
        return chrome.tabs.sendMessage(tab.id, { type: 'holding-surge-health' });
      });
      if (health.wallets === 1 && health.watched === watched && health.priceReady === ready) return;
      await page.waitForTimeout(150);
    }
    assert.fail('持仓覆盖异常：' + JSON.stringify(health));
  }
  await page.goto('https://gmgn.ai/?chain=bsc');
  await coverage(1, 0);
  await checkPanel(false);
  await popup.locator('#holding-hide-panel').check({ force: true });
  await popup.locator('#save').click();
  await popup.waitForFunction(async () => (await chrome.storage.local.get('holdingSurgeHidePanel')).holdingSurgeHidePanel === true);
  await popup.close();
  await checkPanel(true);
  await page.mouse.click(110, 94);
  await page.locator('#other button').click();
  await page.locator('#dock button').click();
  await toggle.click({ modifiers: ['Shift'] });
  await checkPanel(true);
  assert.deepEqual(await page.evaluate(() => window.clicks),
    { behind:1, other:1, dock:1, toggle:0, modified:1, close:0 });
  console.log('PASS 默认显示；开启后透传点击，不影响停靠持仓、其他浮窗及修饰键操作');

  await page.evaluate(() => window.addPosition());
  await coverage(2, 0);
  const quote = p => sockets[0].send(JSON.stringify({
    channel: 'token_stat', data: addresses.map((a, i) => ({ a, n: 'bsc', p: i ? p : 1.03, p5m: 1 })),
  }));
  quote(1.05);
  await coverage(2, 2);
  quote(1.26);
  const alert = page.locator('[data-gdh-holding-surge]');
  await alert.waitFor();
  assert.match(await alert.innerText(), /\+26\.0%/);
  await checkPanel(true);
  assert.deepEqual(sockets.map(socket => socket.url()), [socketUrl]);
  assert.deepEqual(sent, [subscription]);
  assert.deepEqual(extra, []);
  console.log('PASS 隐藏时原生表新增持仓仍被识别，行情就绪并触发暴涨提醒，未追加持仓/行情请求或订阅');

  await toggle.click();
  await checkPanel(false);
  await toggle.click();
  await checkPanel(true);
  assert.ok(await page.evaluate(() => window.original === document.querySelector('#positions') &&
    window.originalTable === document.querySelector('#table') && window.clicks.toggle === 0));
  await toggle.click();
  await page.locator('#close').click();
  assert.equal(await page.locator('#positions').count(), 0);
  assert.equal(await page.locator('#toggle').getAttribute('aria-pressed'), 'false');
  await toggle.click();
  await checkPanel(true);
  assert.ok(await page.evaluate(() => !window.original.isConnected && clicks.close === 1 && clicks.toggle === 1));
  assert.equal(await page.locator('body > #positions.float-outline.cursor-move[role="button"]').count(), 1);
  await toggle.click();
  await checkPanel(false);
  await toggle.click();
  await checkPanel(true);
  console.log('PASS 临时显示与再隐藏复用原节点；原生关闭、重新创建第二种浮窗后自动恢复隐藏');

  await settings({ enableHoldingSurge: false });
  await checkPanel(false);
  await settings({ enableHoldingSurge: true });
  await checkPanel(true);
  await page.reload();
  await coverage(1, 0);
  await checkPanel(true);
  await settings({ holdingSurgeHidePanel: false });
  await checkPanel(false);
  await toggle.click();
  assert.equal(await page.locator('#positions').count(), 0);
  assert.deepEqual(errors, []);
  console.log('PASS 主开关、隐藏开关及刷新初始化有效；停用后底栏按钮恢复原生行为');
} finally {
  await ctx.close();
}
