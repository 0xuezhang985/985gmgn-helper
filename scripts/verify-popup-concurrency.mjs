// Isolated popup fixture only; never reads the installed profile or contacts APIs.
import assert from 'node:assert/strict';import fs from 'node:fs';import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const read=n=>fs.readFileSync(new URL('../'+n,import.meta.url),'utf8');
const browser=await chromium.launch({channel:process.env.PLAYWRIGHT_HEADLESS_SHELL==='1'?undefined:'chrome',headless:true});let checks=0;const pass=n=>console.log(`PASS ${++checks}: ${n}`);
try {
 const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>r.abort());
 await page.setContent(read('popup.html').replace(/<script[^>]*src="(?:popup|buy-strategies).js"[^>]*><\/script>/g,''));
 await page.addScriptTag({content:`window.retired={enableFomoPanel:true,enableFomoTrending:true,enableFomoTrendingFooter:true,enableFomoShareBadge:true,enableFomoHolderPnl:true,mergeFomoHolders:true,fomoTranslate:true,fomoPanelTransparency:55};
 window.stored={...retired,enableFomoFeed:true,enablePumpFeed:true,feedSound:{on:false,kind:'beep',volume:70,remoteOnly:'keep'}};window.listeners=[];window.patches=[];window.failWrite=false;window.delayWrite=false;
 window.chrome={runtime:{getManifest:()=>({version:'0.46.127'}),sendMessage:(_m,cb)=>cb?.({status:'latest',updaterInstalled:true,currentVersion:'0.46.127',latestVersion:'0.46.127'})},storage:{local:{get:(keys,cb)=>{const r=Array.isArray(keys)?Object.fromEntries(keys.map(k=>[k,stored[k]])):typeof keys==='string'?{[keys]:stored[keys]}:Object.fromEntries(Object.entries(keys).map(([k,v])=>[k,stored[k]??v]));cb?.(structuredClone(r));return Promise.resolve(structuredClone(r));},set:async s=>{if(failWrite)throw Error('fixture write failure');if(delayWrite)await new Promise(r=>window.releaseWrite=r);patches.push(structuredClone(s));Object.assign(stored,s);listeners.forEach(f=>f(Object.fromEntries(Object.entries(s).map(([k,v])=>[k,{newValue:v}])),'local'));}},onChanged:{addListener:f=>listeners.push(f)}},tabs:{create:()=>{}}};
 window.externalSave=(key,value)=>{const oldValue=stored[key];stored[key]=value;listeners.forEach(f=>f({[key]:{oldValue,newValue:value}},'local'));};
 // Trigger a real storage listener and let the mocked tab replies settle before inspecting the DOM.
 window.pollAlerts=()=>{
   externalSave('holdingSurgeFollowApp',document.querySelector('#holding-follow-app').checked);
   return new Promise(resolve=>setTimeout(resolve,0));
 };`});
 await page.addScriptTag({content:read('buy-strategies.js')});await page.addScriptTag({content:read('popup.js')});
 const save=page.getByRole('button',{name:'保存全部设置',exact:true});
 await save.click();assert.equal(await page.evaluate(()=>patches.length),0);pass('saving an untouched popup writes nothing');
 const retiredUI='#enable-fomo-panel,#enable-fomo-trending,#enable-fomo-trending-footer,#enable-fomo-share-badge,#enable-fomo-holder-pnl,#enable-merge-fomo-holders,#fomo-translate,#fomo-panel-transparency,#fomo-label-color,#rank-badge-color';
 assert.equal(await page.locator(retiredUI).count(),0);
 assert.equal(await page.locator('#enable-fomo-feed').isChecked(),true);
 assert.equal(await page.locator('#enable-pump-feed').isChecked(),true);
 assert.equal(await page.locator('#enable-brew-panel,#enable-similar-token-panel,#similar-token-panel-transparency,#enable-marked-holders,#enable-chart-tracked-holdings').count(),5);
 await page.evaluate(()=>{
   for(const [key,val] of Object.entries(retired))externalSave(key,val);
   externalSave('similarTokenPanelTransparency',35);
 });
 assert.equal(await page.locator(retiredUI).count(),0);
 assert.equal(await page.locator('#similar-token-panel-transparency').inputValue(),'35');
 await page.locator('#similar-token-panel-transparency').fill('50');
 await page.evaluate(()=>{externalSave('fomoPanelTransparency',70);externalSave('similarTokenPanelTransparency',10)});
 await save.click();
 await page.waitForFunction(()=>stored.similarTokenPanelTransparency===50&&!document.querySelector('#save').disabled);
 assert.deepEqual(await page.evaluate(()=>patches.at(-1)),{similarTokenPanelTransparency:50});
 pass('legacy direct FOMO controls stay absent; 985 feeds, chart, Brew and independent transparency remain');
 await page.locator('#fomo-feed-sell').uncheck();
 await page.evaluate(()=>{
   externalSave('fomoFeedTypes',{buy:true,sell:true,thesis:false});
   externalSave('enableFomoPanel',true);
 });
 await save.click();
 await page.waitForFunction(()=>stored.fomoFeedTypes.sell===false&&!document.querySelector('#save').disabled);
 assert.deepEqual(await page.evaluate(()=>Object.keys(patches.at(-1))),['fomoFeedTypes']);
 assert.equal(await page.evaluate(()=>stored.fomoFeedTypes.buy&&!stored.fomoFeedTypes.thesis&&stored.enableFomoFeed),true);
 pass('985 FOMO filters save only their own changes during a legacy settings update');
 await page.evaluate(()=>externalSave('enablePumpFeed',false));assert.equal(await page.locator('#enable-pump-feed').isChecked(),false);
 await page.locator('#highlight-color').fill('#123456');await save.click();await page.waitForFunction(()=>stored.highlightColor==='#123456');
 assert.equal(await page.evaluate(()=>stored.enablePumpFeed),false);assert.deepEqual(await page.evaluate(()=>Object.keys(patches.at(-1))),['highlightColor']);pass('saving a color cannot restore a remotely disabled Pump toggle');
 await page.locator('#enable-pump-feed').check();await page.evaluate(()=>externalSave('enablePumpFeed',false));assert.equal(await page.locator('#enable-pump-feed').isChecked(),true);
 await save.click();await page.waitForFunction(()=>stored.enablePumpFeed===true);pass('a locally edited toggle survives external updates until the user saves it');
 await page.evaluate(()=>{externalSave('feedSound',{on:true,kind:'chime',volume:70,remoteOnly:'keep'});});
 await page.locator('#feed-sound-volume').selectOption('100');
 await save.click();await page.waitForFunction(()=>stored.feedSound.volume===100);assert.deepEqual(await page.evaluate(()=>stored.feedSound),{on:true,kind:'chime',volume:100,remoteOnly:'keep'});pass('nested sound edits merge only the edited subfield and preserve other current values');
 await page.locator('#highlight-color').fill('#234567');await page.evaluate(()=>failWrite=true);await save.click();await page.waitForFunction(()=>!document.querySelector('#save').disabled&&document.querySelector('#status').textContent.includes('保存失败'));
 assert.equal(await page.evaluate(()=>stored.highlightColor),'#123456');await page.evaluate(()=>failWrite=false);await save.click();await page.waitForFunction(()=>stored.highlightColor==='#234567');pass('failed saves retain the draft and retry writes it successfully');
 await page.locator('#highlight-color').fill('#345678');await page.evaluate(()=>delayWrite=true);await save.click();await page.waitForFunction(()=>typeof releaseWrite==='function');
 await page.locator('#highlight-color').fill('#456789');await page.evaluate(()=>{delayWrite=false;releaseWrite();});await page.waitForFunction(()=>!document.querySelector('#save').disabled);
 assert.equal(await page.evaluate(()=>stored.highlightColor),'#345678');assert.equal(await page.locator('#highlight-color').inputValue(),'#456789');await save.click();await page.waitForFunction(()=>stored.highlightColor==='#456789');pass('edits made while a save is in flight remain dirty for the next save');
 await page.evaluate(() => {
   stored.flapRpc = 'https://old.invalid';
   chrome.permissions = { contains: async () => false, request: async () => false };
 });
 await page.locator('#flap-rpc').fill('https://new.invalid');
 await page.locator('#highlight-color').fill('#56789a');
 await save.click();
 await page.waitForFunction(() => stored.highlightColor === '#56789a' && !document.querySelector('#save').disabled);
 const denied = await page.evaluate(() => ({ previous: stored.flapRpc, draft: document.querySelector('#flap-rpc').value, status: document.querySelector('#status').textContent }));
 console.log('RPC denied:', JSON.stringify(denied));
 assert.equal(denied.previous, 'https://old.invalid');
 assert.equal(denied.draft, 'https://new.invalid');
 assert.match(denied.status, /权限/);
 await page.evaluate(() => { chrome.permissions.request = async () => true; });
 await save.click(); await page.waitForFunction(() => stored.flapRpc === 'https://new.invalid');
 pass('refused endpoint permission preserves prior config and local draft while other edits save');
 await page.addStyleTag({content:read('popup.css')});
 await page.setViewportSize({width:400,height:640});
 assert.equal(await page.locator('label:has(#graduate-pump) span').evaluate(el=>el.firstChild.textContent),'普通 Pump');
 assert.match(await page.locator('.graduation-settings').innerText(),/不含 Mayhem 和 Agent/);
 for(const id of ['graduate-four','graduate-flap','graduate-pump','holding-follow-app','holding-hide-panel']) {
   assert.equal(await page.locator('#'+id).isChecked(),false);
 }
 await page.evaluate(()=>{
   chrome.tabs.query=async()=>[{id:1,active:true}];
   chrome.tabs.sendMessage=async(_,m)=>({ok:true,status:'ready',hint:m.type==='graduation-health'?'正在监控 BSC / SOL · 已连接开盘列表':'当前链 6 个持仓，5 个行情就绪'});
 });
 await page.locator('#graduate-four').check();await page.locator('#graduate-pump').check();
 assert.equal(await page.locator('#holding-price-fallback').count(),0);
 assert.equal(await page.locator('#holding-surge-5m').inputValue(),'5');
 await page.locator('#holding-surge-threshold').selectOption('50');
 await page.locator('#holding-surge-5m').selectOption('10');
 await page.locator('#alert-duration-sec').fill('24');
 await save.click();
 await page.waitForFunction(()=>document.querySelector('#graduate-status').textContent.includes('BSC / SOL'));
 assert.deepEqual(await page.evaluate(()=>patches.at(-1)),{graduateFour:true,graduatePump:true,holdingSurgeThreshold:50,holdingSurge5mThreshold:10,alertDurationSec:24});
 assert.match(await page.locator('#holding-surge-health').innerText(),/5 个行情就绪/);
 const section=page.locator('section.settings-section').filter({has:page.locator('#graduate-four')});
 await section.scrollIntoViewIfNeeded();
 assert.equal(await section.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
 const heights=await page.locator('.graduation-options span').evaluateAll(els=>els.map(el=>el.offsetHeight));
 assert.equal(new Set(heights).size,1,'graduation platform names should stay on one line');
 if(process.env.GRAD_UI_PREVIEW){
   await page.setViewportSize({width:400,height:600});
   await page.locator('.settings-nav a[href="#notice-heading"]').click();
   await page.waitForFunction(()=>document.querySelector('#notice-heading').getBoundingClientRect().top<60);
   const layout=await page.evaluate(()=>{
     const rect=q=>document.querySelector(q).getBoundingClientRect();
     return [rect('.settings-nav').bottom<=rect('#notice-heading').top,rect('.surge-criteria').bottom<=rect('.save-bar').top];
   });
   assert.deepEqual(layout,[true,true]);
   await page.screenshot({path:process.env.GRAD_UI_PREVIEW});
   await page.setViewportSize({width:1280,height:720});
 }
 pass('alerts default off, save independently, and report monitored holdings and chains');
 const guard=page.locator('#graduate-pump-filter');
 const guardBox=page.locator('#pump-filter-settings');
 const values=()=>guardBox.locator('input').evaluateAll(els=>els.map(e=>Number(e.value)));
 assert.equal(await guard.isChecked(),true);
 assert.deepEqual(await values(),[40,5,30,50]);
 await guardBox.locator('summary').click();
 assert.equal(await section.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
 if(process.env.PUMP_UI_PREVIEW)await page.locator('.graduation-settings').screenshot({path:process.env.PUMP_UI_PREVIEW});
 const bundle=page.locator('#pump-bundle');
 for(const v of ['', '-1', '101','2.5']){
   await bundle.fill(v);
   const n=await page.evaluate(()=>patches.length);
   await save.click();
   assert.equal(await page.evaluate(()=>patches.length),n);
   assert.equal(await page.evaluate(()=>document.activeElement.id),'pump-bundle');
 }
 await bundle.fill('25');
 await page.locator('#pump-seconds').fill('0');
 await page.evaluate(()=>{externalSave('graduatePumpBundle',80);externalSave('graduatePumpMinHolders',22)});
 assert.deepEqual(await values(),[25,0,22,50]);
 await save.click();await page.waitForFunction(()=>stored.graduatePumpBundle===25&&!document.querySelector('#save').disabled);
 assert.deepEqual(await page.evaluate(()=>patches.at(-1)),{graduatePumpBundle:25,graduatePumpMinSeconds:0});
 await guard.uncheck();await save.click();
 await page.waitForFunction(()=>stored.graduatePumpFilter===false&&!document.querySelector('#save').disabled);
 assert.equal(await page.locator('#pump-filter-summary').textContent(),'过滤已关闭');
 await page.locator('#pump-filter-reset').click();
 assert.deepEqual(await values(),[40,5,30,50]);
 assert.equal(await guard.isChecked(),true);
 await save.click();
 await page.waitForFunction(()=>stored.graduatePumpFilter===true&&!document.querySelector('#save').disabled);
 assert.deepEqual(await page.evaluate(()=>patches.at(-1)),{graduatePumpFilter:true,graduatePumpBundle:40,graduatePumpMinSeconds:5,graduatePumpMinHolders:30,graduatePumpTop10:50});
 assert.equal(await page.locator('#graduate-pump').isChecked(),true);
 await guardBox.locator('summary').click();
 pass('Pump filters: defaults, range validation, concurrent edit, zero, off and reset');
 const hidePanel=page.locator('#holding-hide-panel');
 const hideRow=page.locator('label:has(#holding-hide-panel)');
 assert.match(await hideRow.locator('strong').innerText(),/隐藏持仓浮窗\s*NEW/);
 assert.match(await hideRow.locator('small').innerText(),/手动打开一次.*暂时显示.*关闭此开关并保存/);
 await hidePanel.check();
 await page.evaluate(()=>externalSave('holdingSurgeHidePanel',false));
 assert.equal(await hidePanel.isChecked(),true);
 await save.click();
 await page.waitForFunction(()=>stored.holdingSurgeHidePanel===true&&!document.querySelector('#save').disabled);
 assert.deepEqual(await page.evaluate(()=>patches.at(-1)),{holdingSurgeHidePanel:true});
 await page.evaluate(()=>externalSave('holdingSurgeHidePanel',false));
 assert.equal(await hidePanel.isChecked(),false);
 await page.evaluate(()=>externalSave('holdingSurgeHidePanel',true));
 assert.equal(await hidePanel.isChecked(),true);
 await hidePanel.uncheck();await save.click();
 await page.waitForFunction(()=>stored.holdingSurgeHidePanel===false&&!document.querySelector('#save').disabled);
 assert.deepEqual(await page.evaluate(()=>patches.at(-1)),{holdingSurgeHidePanel:false});
 assert.equal(await page.locator('#enable-holding-surge').isChecked(),true);
 pass('hide holdings defaults off, preserves local drafts, syncs external changes and restores independently');
 const coverage=page.locator('#holding-coverage');
 const counters=()=>coverage.locator('dd').allTextContents();
 const states=()=>coverage.locator('td:last-child').allTextContents();
 assert.equal(await coverage.isVisible(),false);
 await page.evaluate(async()=>{
   window.health={ok:true,status:'waiting',hint:'等待原生行情 · 建议在持仓面板按持仓价值排序',
     wallets:18,watched:126,priceReady:119,chains:[
       {chain:'bsc',wallets:14,watched:68,priceReady:68},
       {chain:'sol',wallets:4,watched:42,priceReady:35},
       {chain:'base',wallets:2,watched:16,priceReady:16},
     ]};
   chrome.tabs.sendMessage=async(_,m)=>m.type==='holding-surge-health'?health
     :{ok:true,status:'ready',hint:'正在监控 BSC / SOL · 已连接开盘列表'};
   await pollAlerts();
 });
 assert.deepEqual(await counters(),['18','126','119']);
 assert.deepEqual(await states(),['就绪','待行情 7','就绪']);
 assert.equal(await section.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
 const monitor=page.locator('.surge-monitor');
 if(process.env.HOLDING_COVERAGE_PREVIEW) {
   await monitor.evaluate(node=>node.scrollIntoView({block:'center'}));
   await monitor.screenshot({path:process.env.HOLDING_COVERAGE_PREVIEW});
 }
 pass('uses deduplicated cross-chain totals, not sum of wallet rows, and labels missing quotes');
 await page.evaluate(async()=>{
   health={...health,status:'partial',partial:true,wallets:7,watched:10,priceReady:1,hint:'部分持仓尚未就绪',chains:[
     {chain:'base',wallets:2,watched:2,priceReady:0,muted:true},
     {chain:'arbitrum',wallets:1,watched:1,priceReady:0,stale:true},
     {chain:'robinhood',wallets:2,watched:3,priceReady:1,partial:true},
     {chain:'sol',wallets:2,watched:4,priceReady:0,missingCost:3},
     {chain:'eth',wallets:1,watched:0,priceReady:0},
   ]};
   await pollAlerts();
 });
 assert.deepEqual(await states(),['App 已静音','数据已过期','仅部分数据','缺成本 3\n待行情 1','无持仓']);
 assert.deepEqual(await counters(),['7','10','1']);
 const pane=coverage.locator('.surge-breakdown');
 assert.ok(await pane.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 await page.evaluate(async()=>{
   health.chains.push(...health.chains.map(c=>({...c,chain:c.chain+'test'})));
   await pollAlerts();
   const pane=document.querySelector('.surge-breakdown');
   pane.scrollTop=45;
   await pollAlerts();
 });
 assert.equal(await pane.evaluate(el=>el.scrollTop),45);
 pass('labels disabled, stale, partial, missing cost and zero-balance chains; refresh preserves scroll');
 await page.evaluate(async()=>{
   health={ok:true,status:'missing-panel',hint:'请打开 GMGN 持仓面板，选择要监控的钱包和链',wallets:0,watched:0,priceReady:0,chains:[]};
   await pollAlerts();
 });
 assert.equal(await pane.isVisible(),false);
 assert.deepEqual(await counters(),['0','0','0']);
 assert.match(await page.locator('#holding-surge-health').innerText(),/选择要监控的钱包和链/);
 pass('an empty native report shows zero counts and names the missing selection');
 await page.evaluate(async()=>{
   const reply=chrome.tabs.sendMessage;
   let release;
   chrome.tabs.sendMessage=(_,m)=>m.type!=='holding-surge-health'?reply(_,m)
      :new Promise(done=>release=()=>done(health));
   const delayed=pollAlerts();
   await Promise.resolve();
   chrome.tabs.sendMessage=async()=>{throw Error('unloaded GMGN page')};
   await pollAlerts();
   release();await delayed;
   chrome.tabs.sendMessage=reply;
 });
 assert.equal(await coverage.isVisible(),false);
 assert.match(await page.locator('#holding-surge-health').innerText(),/未连接/);
 await page.evaluate(async()=>{await pollAlerts();externalSave('enableHoldingSurge',false);});
 assert.equal(await coverage.isVisible(),false);
 assert.match(await page.locator('#holding-surge-health').innerText(),/监控已关闭/);
 await page.evaluate(async()=>{chrome.tabs.query=async()=>[];externalSave('enableHoldingSurge',true);await pollAlerts();});
 assert.equal(await coverage.isVisible(),false);
 assert.match(await page.locator('#holding-surge-health').innerText(),/请打开 GMGN/);
 pass('no stale totals when an old response races a disconnect, external disable or absent tab');
 assert.equal(await page.evaluate(()=>patches.some(p=>Object.keys(p).some(k=>Object.hasOwn(retired,k)))),false);
 const rules=await browser.newPage({offline:true});
 rules.on('pageerror',e=>errors.push(e.message));
 await rules.route('**/*',route=>route.request().resourceType()==='document'
   ?route.fulfill({contentType:'text/html',body:read('popup.html').replace(/<script[^>]*src="(?:popup|buy-strategies).js"[^>]*><\/script>/g,'')})
   :route.abort());
 for(const lang of ['en','zh'])for(const enabled of [true,false]){
   await rules.goto('https://popup.invalid/popup.html?rules=1');
   await rules.evaluate(({lang,enabled})=>{
     window.fixture={walletRulesLangV1:lang,walletRulesV1:{enabled,rev:3,groups:[],personal:{},labels:{}}};
     window.writes=[];
     window.chrome={storage:{local:{
       get:async()=>structuredClone(fixture),
       set:async patch=>{writes.push(Object.keys(patch));Object.assign(fixture,structuredClone(patch))},
     },onChanged:{addListener(){}}}};
   },{lang,enabled});
   await rules.addScriptTag({content:read('popup.js')});
   const toggle=rules.locator('#wr-enabled');
   const verify=async on=>{
     assert.equal(await toggle.isChecked(),on);
     assert.equal(await rules.locator('#wr-state').innerText(),lang==='zh'?(on?'已开启':'已暂停'):(on?'Enabled':'Paused'));
     assert.equal(await rules.evaluate(()=>fixture.walletRulesV1.enabled),on);
   };
   await verify(enabled);
   assert.deepEqual(await rules.evaluate(()=>writes),[]);
   await toggle.click();
   await rules.waitForFunction(()=>fixture.walletRulesV1.rev===4&&!document.querySelector('.wr-shell').inert);
   await verify(!enabled);
   assert.deepEqual(await rules.evaluate(()=>writes),[['walletRulesV1']]);
 }
 pass('rules master switch matches storage on first paint and first click in both languages');
 assert.deepEqual(errors,[]);console.log(`Popup concurrency: ${checks} checks passed.`);
}finally{await browser.close();}
