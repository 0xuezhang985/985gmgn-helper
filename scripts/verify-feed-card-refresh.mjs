// Isolated production card builders. No external requests or audio.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const read = name => fs.readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const audit = read('scripts/verify-audit-fixes.mjs');
const take = vm.runInNewContext(audit.slice(audit.indexOf('function extractFunction('), audit.indexOf('function evaluate(')) + ';extractFunction', { assert });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const results = [];
try {
  for (const mode of ['gmgn-list', 'gmgn-card', 'debot-main', 'debot-sidebar', 'debot-list']) {
    const gmgn = mode.startsWith('gmgn');
    const code = read(gmgn ? 'content.js' : 'debot-content.js');
    const names = gmgn
      ? ['trackingFeedNormalizedAddress', 'trackingFeedNormalizedTx', 'trackingFeedEventIdentity', 'trackingFeedProfileMeta',
        'appendTrackingFeedIcons', 'buildFomoFeedTableRow', 'buildFomoFeedCard', 'attachFomoFeedCardBehavior', 'fomoFeedCardFor']
      : ['safeText', 'safeMultilineText', 'validImageUrl', 'normalizeAddress', 'eventIdentity', 'profileMeta', 'feedCell',
        'buildFeedCard', 'feedCard', 'sidebarFeedCard'];
    const page = await browser.newPage();
    const images = [];
    await page.route('**/*', route => {
      const url = route.request().url();
      if (!gmgn || route.request().resourceType() !== 'image') return route.abort();
      images.push(url);
      return url.startsWith('https://www.985monitor.xyz/')
        ? route.fulfill({contentType:'image/png',body:fs.readFileSync(new URL('../icons/icon32.png',import.meta.url))})
        : route.abort();
    });
    await page.setContent('<!doctype html><div id="root"></div>');
    await page.addScriptTag({ content: read('monitor-feed-filters.js') });
    await page.addScriptTag({ content: `
      let clock = '1m', tones = 0, jumped = '';
      const fomoFeedCards = new Map(), feedCards = new Map(), sidebarFeedCards = new Map();
      const fomoFeedSeen = new Set(), feedSeen = new Set(), FOMO_FEED_SEEN_MAX = 600;
      const FOMO_FEED_TAGS = { buy: { label: 'Buy', cls: 'is-buy' } }, FEED_TAGS = FOMO_FEED_TAGS;
      const CHAIN_COLORS = {}, fomoFeedChainColor = () => '#123456', settings = {};
      const isTrackerTableMode = () => ${mode === 'gmgn-list'}, fomoUsd = v => '$' + v;
      const relativeTime = () => clock, fomoFeedRelTime = relativeTime, announceFeedEvent = () => tones++;
      const rememberBoundedSet = (set, key) => set.add(key), gdhSpaNavigate = href => jumped = href;
      const attachFeedSoundButton = () => {}, applyFomoFeedTableLayout = () => {};
      const applyTrackerTokenRelation = () => {}, applyTrackerSideColor = () => {}, trackerRowSide = () => 'buy';
      const bindDebotNavigation = () => {}, debotTokenHref = (chain, token) => '/token/' + chain + '/' + token;
      ${names.map(n => take(code,n)).join('\n')}
    ` });
    const observed = await page.evaluate(mode => {
      const gmgn = mode.startsWith('gmgn');
      const render = gmgn ? fomoFeedCardFor : mode === 'debot-main' ? feedCard
        : e => sidebarFeedCard(e, { mode: mode.endsWith('list') ? 'list' : 'card' });
      const raw = { key: 'upstream', source:'pump', chain:'bsc', addr:'0xabc', type:'buy', tx:'0x123',
        pumpWallet:'0xdef', ts:1800000000000, usd:12, mc:34, name:'Trader', symbol:'TEST' };
      const prepare = event => GdhMonitorFeedFilters.prepareCards
        ? GdhMonitorFeedFilters.prepareCards([event], gmgn ? trackingFeedEventIdentity : eventIdentity)[0] : event;
      const identify = gmgn ? trackingFeedEventIdentity : eventIdentity;
      const missing = { ...raw, key: '', source: 'fomo', handle: 'alice', pumpWallet: '' };
      const recovered = prepare(missing)?.key === identify(missing);
      const unidentifiable = !prepare({ ...missing, tx: '' });
      const separateChains = identify({ ...raw, tx: '' }) !== identify({ ...raw, tx: '', chain: 'eth' })
        && prepare({ ...raw, tx: '' }).key !== prepare({ ...raw, tx: '', chain: 'eth' }).key;
      const long = 'x'.repeat(100);
      const longTx = identify({ ...raw, tx: long + 'A' }) !== identify({ ...raw, tx: long + 'B' });
      const a = render(prepare(raw));
      document.querySelector('#root').append(a);
      clock = '2m';
      const b = render(prepare({...raw}));
      const time = b.querySelector('.gdh-fomofeed__time,.gdh-fomofeed__ttime,.gdh-debot-feed__time,.gdh-debot-sidefeed__time')?.textContent;
      const update = {...raw, usd:87, mc:321, name:'Updated'};
      const c = render(prepare(update));
      const enriched = c.textContent.includes('$87') && c.textContent.includes('$321') && c.textContent.includes('Updated');
      const d = render(prepare({...update, key:'replayed'}));
      const e = render(prepare({...raw, addr:'0x999'}));
      if (gmgn) e.click();
      const target = gmgn ? jumped : e.getAttribute('href');
      const replaySame = c === d;
      const events = [prepare(raw), prepare({...raw, type:'sell'}), prepare({...raw,pumpWallet:'0x987'})];
      return { mode, recovered, unidentifiable, separateChains, longTx, stable: a === b, time, enriched, replaySame, correctLink: target.endsWith('/0x999'),
        unique: new Set(events.map(x => x.key)).size, tones };
    }, mode);
    if (gmgn) {
      await page.addStyleTag({content:read('styles.css')});
      const sol = 'HbF1o9Mgwibv9JcQzEVUs52d9z1ibYQpdx8bY8Ntpump';
      const ca = '0x'+'AD'.repeat(20);
      const base = 'https://www.985monitor.xyz/api/trade-icon?chain=';
      const urls = [base+'solana&ca='+sol, base+'bsc&ca='+ca.toLowerCase(), base+'base&ca='+ca.toLowerCase()];
      await page.evaluate(({sol,ca,urls}) => {
        const row = {type:'buy',symbol:'COIN',name:'Trader',mc:600000,usd:80,ts:Date.now(),
          avatar:'https://www.985monitor.xyz/media-cache/trader.png'};
        const feed = document.querySelector('#root');
        feed.style.cssText='width:'+(isTrackerTableMode()?520:266)+'px;background:#111;color:white;font:12px Arial';
        feed.replaceChildren(...[
          {key:'pump',source:'pump',chain:'sol',addr:sol,img:urls[0]},
          {key:'fomo',source:'fomo',chain:'bsc',addr:ca,img:'https://broken.test/coin.png'},
          {key:'base',source:'pump',chain:'base',addr:ca,img:''}
        ].map(e=>fomoFeedCardFor({...row,...e})));
      },{sol,ca,urls});
      await page.waitForFunction(()=>document.querySelectorAll('.gdh-fomofeed__logo img').length===3 &&
        [...document.querySelectorAll('#root img')].every(i=>i.complete && i.naturalWidth>0),null,{timeout:4500});
      const facts = await page.locator('#root .gdh-fomofeed').evaluateAll(cards => cards.map(card=>{
        const src = card.querySelector('.gdh-fomofeed__src'), icon=card.querySelector('.gdh-fomofeed__logo img');
        const box = src.getBoundingClientRect(), rect = card.getBoundingClientRect();
        const range=document.createRange();range.selectNodeContents(card.querySelector('.gdh-fomofeed__mc,.gdh-fomofeed__tmc'));
        const mc = range.getBoundingClientRect();
        return {badge:src.getAttribute('aria-label'),image:getComputedStyle(src).backgroundImage,
          noText:!src.textContent&&!/pump|fomo/i.test(card.textContent),
          corner:rect.right-box.right<10 && rect.bottom-box.bottom<14 && box.width>=12,
          clear:mc.right<=box.left || mc.bottom<=box.top, logo:icon.src, policy:icon.referrerPolicy,
          avatar:card.querySelector('.gdh-fomofeed__av img').src};
      }));
      assert.deepEqual(facts.map(f=>f.logo),urls);
      assert.deepEqual(facts.map(f=>f.badge),['Pump','fomo','Pump']);
      assert.notEqual(facts[0].image,facts[1].image);
      assert.equal(facts[0].image,facts[2].image);
      assert(facts.every(f=>f.noText && f.corner && f.clear && f.image.includes('svg') &&
        f.policy==='no-referrer' && f.avatar.endsWith('/media-cache/trader.png')));
      assert.equal(images.filter(u=>u.startsWith(base)).length,3);
      assert.equal(images.filter(u=>u.includes('broken.test')).length,1);
      if (process.env.GDH_XXYY_SHOTS) await page.locator('#root').screenshot({path:process.env.GDH_XXYY_SHOTS+'/'+mode+'.png',animations:'disabled'});
      console.log('PASS',mode,'985 images + exact chain fallback + distinct corner badges clear of market cap');
    }
    results.push(observed);
    console.log(JSON.stringify(observed));
    await page.close();
  }
  for (const r of results) {
    assert.equal(r.recovered, true);
    assert.equal(r.unidentifiable, true);
    assert.equal(r.separateChains, true);
    assert.equal(r.longTx, true);
    assert.equal(r.stable, true);
    assert.equal(r.time, '2m');
    assert.equal(r.enriched, true);
    assert.equal(r.replaySame, true);
    assert.equal(r.correctLink, true);
    assert.equal(r.unique, 3);
    assert.equal(r.tones, r.mode.startsWith('gmgn') ? 2 : 0);
  }
  console.log('PASS five card layouts: updates, stable replay, time, links and distinct trade keys');
} finally { await browser.close(); }
