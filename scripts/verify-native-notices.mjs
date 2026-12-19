// Local DOM fixture only. No network, real profile, trading or actual audio.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const read = name => fs.readFileSync(new URL('../' + name, import.meta.url), 'utf8');
const src = read('content.js');
const code = src.slice(src.indexOf('  const noticePositions ='), src.indexOf('  function showRemindCard('));
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const page = await browser.newPage({viewport:{width:1000,height:710}});
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.setDefaultTimeout(4500);
  await page.route('**/*', r => r.fulfill({contentType:'text/html',body:`
    <!doctype html><meta charset="UTF-8"><style>
    body{background:#101010;color:#eee;font:13px/20px system-ui}
    section{position:absolute;top:55px;left:40px;padding:16px;background:#181818;border:1px solid #303030;border-radius:9px;width:376px}
    h3{margin:0 0 20px}section div{display:flex;align-items:center;justify-content:space-between;min-height:42px}
    section input{width:80px;height:28px;background:#252525;border:none;border-radius:6px;text-align:center;color:#eee;box-sizing:border-box}
    </style><section role="dialog"><h3>通知设置</h3>
    <div>信号通知<button role="switch" aria-checked="true">开</button></div>
    <div>显示弹窗数量<input value="2" id="count"></div><div>提示位置</div>
    </section>`}));
  await page.goto('https://gmgn.ai/');
  await page.addStyleTag({content:read('styles.css')});
  await page.addScriptTag({content:`
    const settings = {alertDurationSec: 15}, patches = [], sounds = [], actions = [];
    chrome.storage = {local:{set:async patch=>{patches.push(patch)}}};
    window.Audio = class { constructor(url){ this.src=url } async play(){sounds.push([this.src,this.volume])} };
    const gdhSpaNavigate = href=>actions.push('self:'+href);
    window.open = href=>actions.push('blank:'+href);
    const put = (k,v)=>localStorage.setItem(k,JSON.stringify(v));
    const prefs = (position,extra={})=>put('gmgn-toast-setting',{position,openLinkType:'self',rightClickBehavior:'skip',...extra});
    const href='/bsc/token/0x'+'a'.repeat(40);
    const grad = {tagText:'毕业提醒',symbol:'CRANE',href,label:'Four.meme · BSC',value:'已开盘'};
    const surge = {tagText:'持仓暴涨',symbol:'ORBIT',href,value:'成本 +52.8% · 5m +11.6%  $0.00128'};
    ${code}
    function clearAll(){document.querySelectorAll('.gdh-notice-close').forEach(b=>b.click())}
    syncNoticeDialog();syncNoticeDialog();
  `});
  const input=page.locator('.gdh-native-duration input');
  assert.equal(await input.count(),1);
  assert.equal(await input.inputValue(),'15');
  await input.fill('181');await input.blur();
  assert.equal(await input.inputValue(),'15');
  await input.fill('24');await input.press('Enter');
  assert.deepEqual(await page.evaluate(()=>patches),[{alertDurationSec:24}]);
  assert.equal(await page.locator('#count').inputValue(),'2');
  await page.evaluate(()=>{
    put('soundConfig',{bsc:{signalType:'Bell',signalState:true,notificationVolume:33}});
    prefs('top-right');
    for (const item of [grad,grad,surge]) showSignalNotice(item);
  });
  const cards = page.locator('.gdh-signal-notice');
  assert.equal(await cards.count(),2);
  assert.equal(await cards.first().evaluate(el=>el.style.getPropertyValue('--gdh-life')),'24000ms');
  assert.deepEqual(await page.evaluate(()=>sounds),[['/static/sounds/Bell.mp3',0.33]]);
  // Wait for the entry transform, not the notification lifetime countdown.
  await cards.evaluateAll(els => Promise.all(els.flatMap(el => el.getAnimations()
    .filter(animation => animation.animationName === 'gdh-notice-in')
    .map(animation => animation.finished))));
  assert.deepEqual(await page.locator('.gdh-notice-change').allTextContents(),['+52.8%','+11.6%','已开盘']);
  if (process.env.OUT19) {
    await page.screenshot({path:path.join(process.env.OUT19,'cards.png'),clip:{x:618,y:40,width:380,height:164}});
    await page.locator('section').screenshot({path:path.join(process.env.OUT19,'native-field.png')});
  }
  for (const v of ['top','bottom']) for (const h of ['left','center','right']) {
    await page.evaluate(pos=>{prefs(pos);layoutNotices()},v+'-'+h);
    const box=await cards.first().boundingBox();
    assert.equal(box.x,h==='left'?14:h==='center'?324:634);
    assert.equal(v==='top'?box.y:710-box.y-box.height,v==='top'?56:46);
  }
  await page.evaluate(()=>{
    const toast=document.createElement('div');
    toast.dataset.sentryComponent='ToastLinkWrapper';
    toast.style.cssText='position:fixed;top:52px;right:14px;width:300px;height:60px';
    document.body.append(toast);
    prefs('top-right',{limit:1});layoutNotices();
  });
  assert.equal(await cards.count(),1);
  assert.equal((await cards.first().boundingBox()).y,120);
  const link=page.locator('.gdh-notice-link').first();
  await link.click({button:'right'});
  assert.deepEqual(await page.evaluate(()=>actions),[]);
  await link.click();
  assert.equal(await cards.count(),0);
  await page.evaluate(()=>{
    prefs('top-left',{rightClickBehavior:'blank',openLinkType:'blank'});
    put('soundConfig',{signalType:'Bell',signalState:false});lastNoticeSound=0;
    showSignalNotice(surge);showSignalNotice(grad);
  });
  await link.click({button:'right'});await link.click();
  assert.deepEqual(await page.evaluate(()=>actions.map(a=>a.split(':')[0])),['self','blank','blank']);
  await page.evaluate(()=>{
    prefs('top-left',{signal:false});showSignalNotice(grad);
    prefs('top-right');showSignalNotice({...grad,href:'https://not-gmgn.invalid/'});
    put('soundConfig',{signalType:'Bell',signalState:true,notificationVolume:0});playNoticeSound('sol');
    put('soundConfig',{signalType:'custom_1',signalState:true});
    put('custom_sounds',[{id:'custom_1',url:'https://gmgn.ai.invalid/sound'}]);playNoticeSound('bsc');
  });
  assert.equal(await cards.count(),0);
  assert.equal(await page.evaluate(()=>sounds.length),1);
  await page.evaluate(()=>{
    put('custom_sounds',[{id:'custom_1',url:'https://gmgn.ai/local.mp3'}]);playNoticeSound('bsc');
    put('soundConfig',{});settings.alertDurationSec=2;
    document.querySelector('section').remove();showSignalNotice(surge);
  });
  assert.deepEqual(await page.evaluate(()=>sounds.at(-1)),['https://gmgn.ai/local.mp3',0.5]);
  await cards.first().hover();
  await page.waitForTimeout(2100);
  assert.equal(await cards.count(),1);
  await page.mouse.move(2,2);
  await cards.first().waitFor({state:'detached',timeout:2800});
  assert.deepEqual(errors,[]);
  console.log('PASS: duration, both cards, six anchors, cap, native overlap, click behavior, audio, mute, custom, pause and dismissal');
} finally { await browser.close(); }
