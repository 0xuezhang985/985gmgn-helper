// Offline production-function replay; no real wallets, FOMO login or API calls.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const root = process.env.BGM_TEST_SOURCE || fileURLToPath(new URL('../', import.meta.url));
const read = name => fs.readFileSync(path.join(root, name), 'utf8').replace(/\r\n/g, '\n');
const source = read('content.js'), monitor = read('monitor-aggregate.js'), popup = read('popup.js');
const audit = fs.readFileSync(new URL('./verify-audit-fixes.mjs', import.meta.url), 'utf8');
const take = vm.runInNewContext(audit.slice(audit.indexOf('function extractFunction('), audit.indexOf('function evaluate(')) + ';extractFunction', { assert });
let checks = 0;
const check = (condition, label) => { assert.ok(condition, label); console.log(`PASS ${++checks}: ${label}`); };
const A = '0x' + 'ab'.repeat(20), B = '0x' + 'cd'.repeat(20);
const rows = name => Array.from({ length: 6 }, (_, i) => ({ name: `${name}${i}`, holdingPercent: 6 - i, profit: 100 + i, profitPercent: 0.1, avatar: '' }));
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const errors = [];
const footer = `<footer><div class="native-lane"><div class="native-controls"><button id="native-holding" data-testid="holding-float-toggle">Holdings</button><button>Favorites</button><button>Trading</button><button>Trending</button><button>BTC $84.6K</button><button>SOL $119.17</button><button>BNB $768.55</button></div></div><div class="native-status"><div data-sentry-component="WsStatusCom">Stable · 60 FPS</div><button>About</button></div></footer>`;
async function setup(saved = {}) {
  const page = await browser.newPage({ viewport: { width: 2200, height: 850 } });
  page.on('pageerror', e => errors.push(e.message));
  await page.route('**/*', route => route.fulfill({ contentType: 'text/html', body: `<style>
    *{box-sizing:border-box}body{margin:0;background:#111;color:#ccc;font:12px Arial}
    #chart{position:relative;margin:40px;width:650px;height:350px}.chart-anchor-main{position:absolute;inset:0;background:#17191d;z-index:800}
    footer{display:flex;gap:12px;justify-content:space-between;position:fixed;bottom:0;width:100%;height:36px;padding:0 6px;border-top:1px solid #333;overflow:hidden}
    .native-lane{display:flex;flex:1;min-width:0;overflow-x:auto;scrollbar-width:none}.native-controls{display:flex;align-items:center;gap:4px;width:1138px}
    .native-controls button{flex:none;white-space:nowrap}.native-status{display:flex;gap:4px;align-items:center;flex-shrink:0;width:280px}
    button{background:#222;color:inherit;border:1px solid #444;padding:3px 8px}
    </style><div id="chart"><div class="chart-anchor-main">Chart hit-test surface</div></div>${footer}` }));
  await page.goto('https://gmgn.ai/bsc/token/' + A);
  await page.addStyleTag({ content: read('styles.css') + '\n' + read('monitor-aggregate.css') });
  const closeStart = source.indexOf("  document.addEventListener('gdh-chart-holdings-close'");
  assert.ok(closeStart >= 0, 'close action must be connected to extension storage');
  const closeListener = source.slice(closeStart, source.indexOf('\n  });', closeStart) + 6);
  const monitorNames = ['formatSignedMoney', 'formatSignedPercent', 'currentTokenRoute', 'removeChartHoldings', 'isChartHoldingsEnabled', 'closeChartHoldings', 'renderChartHoldings', 'refreshChartHoldings', 'scanChartHoldings'];
  const js = `
    let settings={enableChartTrackedHoldings:true,enableMonitorAggregate:false,enableFomoTrending:true,enableFomoTrendingFooter:true,...${JSON.stringify(saved)}};
    window.saved=${JSON.stringify(saved)};window.holderRequests=[];window.messages=[];window.opened=[];
    const chrome={runtime:{sendMessage(message){messages.push(message)}},storage:{local:{set(values,cb){Object.assign(window.saved,values);cb?.()}}}};
    const MONITOR_AGGREGATE_ATTR='data-gdh-monitor-aggregate-enabled',CHART_HOLDINGS_CONFIG_ATTR='data-gdh-chart-holdings-enabled',CHART_HOLDINGS_SELECTOR='.chart-anchor-main',CHART_HOLDINGS_TTL_MS=30000;
    let chartHoldingsInflight=null,chartHoldingsKey='',chartHoldingsFetchedAt=0,chartHoldingsGeneration=0;
    const trackedHolderApi=(chain,address)=>new Promise((resolve,reject)=>holderRequests.push({chain,address,resolve,reject}));
    const discoverTrackedHolderApi=()=>true,extractTrackedHoldingRows=r=>r.list,readTrackedHoldingMarks=()=>new Map(),applyTrackedHoldingMark=x=>x,sanitizeTrackedHolding=x=>x;
    const escapeHtml=x=>{const e=document.createElement('span');e.textContent=x;return e.innerHTML};
    ${monitorNames.map(n => take(monitor, n)).join('\n')}
    ${take(source, 'syncMonitorAggregateSetting')}
    ${closeListener}
    document.addEventListener('gdh-monitor-config-changed',scanChartHoldings);
    window.open=url=>{opened.push(url);return null};
    window.api={
      tracked(on){settings.enableChartTrackedHoldings=on;syncMonitorAggregateSetting()},
      route(address){history.replaceState({},'', '/bsc/token/'+address);scanChartHoldings()},
      layout(){return [...document.querySelectorAll('.native-controls,.native-controls button,.native-status')].map(e=>({x:e.getBoundingClientRect().x,w:e.getBoundingClientRect().width,h:e.getBoundingClientRect().height}))}
    };`;
  new vm.Script(js);
  await page.addScriptTag({ content: js });
  return page;
}
try {
  const page = await setup();
  const before = await page.evaluate(() => api.layout());
  await page.evaluate(() => scanChartHoldings());
  check(await page.evaluate(() => holderRequests.length === 0), 'no request before saved settings reach MAIN');
  await page.evaluate(() => api.tracked(false));
  check(await page.evaluate(() => holderRequests.length === 0), 'disabled setting does not call holder API');
  await page.evaluate(() => api.tracked(true));
  await page.evaluate(rows => holderRequests[0].resolve({ list: rows }), rows('Alice'));
  await page.waitForSelector('.gdh-chart-tracked-close');
  check(await page.locator('.gdh-chart-tracked-holder').count() === 5, 'existing top-five display preserved with aggregate disabled');
  check(await page.evaluate(() => {const e=document.querySelector('.gdh-chart-tracked-holder'),r=e.getBoundingClientRect();return document.elementFromPoint(r.x+30,r.y+5).classList.contains('chart-anchor-main')}), 'holding text does not intercept chart gestures');
  await page.locator('.gdh-chart-tracked-close').click();
  check(await page.evaluate(() => !document.querySelector('.gdh-chart-tracked-holdings') && saved.enableChartTrackedHoldings === false), 'close button immediately removes overlay and persists disabled switch');
  await page.evaluate(B => {for(let i=0;i<10;i++)scanChartHoldings();api.route(B)}, B);
  check(await page.evaluate(() => holderRequests.length === 1), 'disabled remains quiet over repeated scans and token navigation');
  const fresh = await setup(await page.evaluate(() => saved));
  await fresh.evaluate(() => syncMonitorAggregateSetting());
  check(await fresh.evaluate(() => holderRequests.length === 0), 'new document respects persisted disabled preference');
  await fresh.close();
  await page.evaluate(() => {api.tracked(true);api.tracked(false);api.tracked(true)});
  await page.evaluate(rows => holderRequests[2].resolve({ list: rows }), rows('New'));
  await page.waitForFunction(() => document.querySelector('.gdh-chart-tracked-holdings')?.textContent.includes('New0'));
  await page.evaluate(rows => holderRequests[1].resolve({ list: rows }), rows('Stale'));
  check(await page.locator('.gdh-chart-tracked-holdings').textContent().then(t=>t.includes('New0')&&!t.includes('Stale')), 'late result from before close/reopen cannot overwrite new holdings');
  await page.evaluate(() => {api.tracked(false);api.tracked(true);api.tracked(false);api.tracked(true)});
  await page.evaluate(rows => holderRequests[4].resolve({ list: rows }), rows('Latest'));
  await page.waitForFunction(() => document.querySelector('.gdh-chart-tracked-holdings')?.textContent.includes('Latest0'));
  await page.evaluate(() => holderRequests[3].reject(new Error('late failure')));
  check(await page.locator('.gdh-chart-tracked-holdings').count() === 1, 'late failed request cannot remove newly rendered overlay');
  await page.locator('.gdh-chart-tracked-close').click();
  await page.evaluate(() => api.tracked(true));
  await page.evaluate(() => holderRequests[5].resolve({ list: [] }));
  await page.waitForSelector('.gdh-chart-tracked-holdings.is-empty');
  check(await page.locator('.gdh-chart-tracked-close').isVisible(), 'empty holdings state can also be closed');
  await page.locator('.gdh-chart-tracked-close').click();

  check(!/function (?:scan|render|remove)FomoTrendingFooter\b|settings\.enableFomoTrendingFooter\b/.test(source),
    'no footer rendering or polling path in GMGN content script');
  check(await page.evaluate(() => !document.querySelector('.gdh-fomo-footer,.gdh-fomo-footer-lane')
    && !messages.length && !opened.length), 'legacy footer-on setting cannot trigger requests or open sign-in windows from the chart');
  assert.deepEqual(await page.evaluate(() => api.layout()), before, 'native footer geometry is unchanged by chart updates');
  check(await page.locator('#native-holding').isVisible(), 'native holdings control stays visible');

  const pop = await browser.newPage();
  pop.on('pageerror', e => errors.push(e.message));
  await pop.route('**/*',route=>route.abort());
  await pop.setContent(read('popup.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,''));
  const defs=popup.slice(popup.indexOf('const DEFAULTS ='),popup.indexOf('const devListInput ='));
  const cbStart=popup.indexOf('chrome.storage.onChanged.addListener((changes, areaName) => {');
  const changeListener=popup.slice(cbStart,popup.indexOf('\n});',cbStart)+4);
  await pop.addScriptTag({content:`const settingEdits=new Map();window.changeListeners=[];const chrome={storage:{onChanged:{addListener:f=>changeListeners.push(f)}}};${defs};for(const [key,input] of Object.entries(featureInputs))input.checked=DEFAULTS[key]!==false;${changeListener}`});
  check(await pop.locator('#enable-chart-tracked-holdings').isChecked() && !await pop.locator('#enable-fomo-trending-footer').count(),
    'chart defaults on; retired footer is not offered');
  await pop.evaluate(()=>changeListeners[0]({enableChartTrackedHoldings:{newValue:false},enableFomoTrendingFooter:{newValue:true}},'local'));
  check(!await pop.locator('#enable-chart-tracked-holdings').isChecked() && !await pop.locator('#enable-fomo-trending-footer').count(),
    'popup syncs chart preference while ignoring retired footer settings');
  check(await pop.locator('label:has(#enable-chart-tracked-holdings) .new-badge').count() === 1,
    'independent chart preference remains discoverable');
  check(errors.length===0,'no browser exceptions: '+errors.join(';'));
  console.log(`Chart holdings and footer: ${checks} checks passed`);
} finally {await browser.close()}
