// Isolated popup fixture only; never reads the installed profile or contacts APIs.
import assert from 'node:assert/strict';import fs from 'node:fs';import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const read=n=>fs.readFileSync(new URL('../'+n,import.meta.url),'utf8');
const browser=await chromium.launch({channel:'chrome',headless:true});let checks=0;const pass=n=>console.log(`PASS ${++checks}: ${n}`);
try {
 const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>r.abort());
 await page.setContent(read('popup.html').replace(/<script[^>]*src="(?:popup|buy-strategies).js"[^>]*><\/script>/g,''));
 await page.addScriptTag({content:`window.retired={enableFomoPanel:true,enableFomoTrending:true,enableFomoTrendingFooter:true,enableFomoShareBadge:true,enableFomoHolderPnl:true,mergeFomoHolders:true,fomoTranslate:true,fomoPanelTransparency:55};
 window.stored={...retired,enableFomoFeed:true,enablePumpFeed:true,feedSound:{on:false,kind:'beep',volume:70,remoteOnly:'keep'}};window.listeners=[];window.patches=[];window.failWrite=false;window.delayWrite=false;
 window.chrome={runtime:{getManifest:()=>({version:'0.46.127'}),sendMessage:(_m,cb)=>cb?.({status:'latest',updaterInstalled:true,currentVersion:'0.46.127',latestVersion:'0.46.127'})},storage:{local:{get:(keys,cb)=>{const r=Array.isArray(keys)?Object.fromEntries(keys.map(k=>[k,stored[k]])):typeof keys==='string'?{[keys]:stored[keys]}:Object.fromEntries(Object.entries(keys).map(([k,v])=>[k,stored[k]??v]));cb?.(structuredClone(r));return Promise.resolve(structuredClone(r));},set:async s=>{if(failWrite)throw Error('fixture write failure');if(delayWrite)await new Promise(r=>window.releaseWrite=r);patches.push(structuredClone(s));Object.assign(stored,s);listeners.forEach(f=>f(Object.fromEntries(Object.entries(s).map(([k,v])=>[k,{newValue:v}])),'local'));}},onChanged:{addListener:f=>listeners.push(f)}},tabs:{create:()=>{}}};
 window.externalSave=(key,value)=>{const oldValue=stored[key];stored[key]=value;listeners.forEach(f=>f({[key]:{oldValue,newValue:value}},'local'));};`});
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
 await page.waitForFunction(()=>stored.similarTokenPanelTransparency===50&&!saveButton.disabled);
 assert.deepEqual(await page.evaluate(()=>patches.at(-1)),{similarTokenPanelTransparency:50});
 pass('legacy direct FOMO controls stay absent; 985 feeds, chart, Brew and independent transparency remain');
 await page.locator('#fomo-feed-sell').uncheck();
 await page.evaluate(()=>{
   externalSave('fomoFeedTypes',{buy:true,sell:true,thesis:false});
   externalSave('enableFomoPanel',true);
 });
 await save.click();
 await page.waitForFunction(()=>stored.fomoFeedTypes.sell===false&&!saveButton.disabled);
 assert.deepEqual(await page.evaluate(()=>Object.keys(patches.at(-1))),['fomoFeedTypes']);
 assert.equal(await page.evaluate(()=>stored.fomoFeedTypes.buy&&!stored.fomoFeedTypes.thesis&&stored.enableFomoFeed),true);
 pass('985 FOMO filters save only their own changes during a legacy settings update');
 await page.evaluate(()=>externalSave('enablePumpFeed',false));assert.equal(await page.locator('#enable-pump-feed').isChecked(),false);
 await page.locator('#highlight-color').fill('#123456');await save.click();await page.waitForFunction(()=>stored.highlightColor==='#123456');
 assert.equal(await page.evaluate(()=>stored.enablePumpFeed),false);assert.deepEqual(await page.evaluate(()=>Object.keys(patches.at(-1))),['highlightColor']);pass('saving a color cannot restore a remotely disabled Pump toggle');
 await page.locator('#enable-pump-feed').check();await page.evaluate(()=>externalSave('enablePumpFeed',false));assert.equal(await page.locator('#enable-pump-feed').isChecked(),true);
 await save.click();await page.waitForFunction(()=>stored.enablePumpFeed===true);pass('a locally edited toggle survives external updates until the user saves it');
 await page.evaluate(()=>{externalSave('feedSound',{on:true,kind:'chime',volume:70,remoteOnly:'keep'});feedSoundVolumeInput.value='100';feedSoundVolumeInput.dispatchEvent(new Event('change',{bubbles:true}));});
 await save.click();await page.waitForFunction(()=>stored.feedSound.volume===100);assert.deepEqual(await page.evaluate(()=>stored.feedSound),{on:true,kind:'chime',volume:100,remoteOnly:'keep'});pass('nested sound edits merge only the edited subfield and preserve other current values');
 await page.locator('#highlight-color').fill('#234567');await page.evaluate(()=>failWrite=true);await save.click();await page.waitForFunction(()=>!saveButton.disabled&&settingEdits.size>0);
 assert.equal(await page.evaluate(()=>stored.highlightColor),'#123456');await page.evaluate(()=>failWrite=false);await save.click();await page.waitForFunction(()=>stored.highlightColor==='#234567');pass('failed saves retain the draft and retry writes it successfully');
 await page.locator('#highlight-color').fill('#345678');await page.evaluate(()=>delayWrite=true);await save.click();await page.waitForFunction(()=>typeof releaseWrite==='function');
 await page.locator('#highlight-color').fill('#456789');await page.evaluate(()=>{delayWrite=false;releaseWrite();});await page.waitForFunction(()=>!saveButton.disabled);
 assert.equal(await page.evaluate(()=>stored.highlightColor),'#345678');assert.equal(await page.evaluate(()=>settingEdits.has('highlightColor')),true);await save.click();await page.waitForFunction(()=>stored.highlightColor==='#456789');pass('edits made while a save is in flight remain dirty for the next save');
 await page.evaluate(() => {
   stored.flapRpc = 'https://old.invalid';
   chrome.permissions = { contains: async () => false, request: async () => false };
 });
 await page.locator('#flap-rpc').fill('https://new.invalid');
 await page.locator('#highlight-color').fill('#56789a');
 await save.click();
 await page.waitForFunction(() => stored.highlightColor === '#56789a' && !saveButton.disabled);
 const denied = await page.evaluate(() => ({ previous: stored.flapRpc, draft: flapRpcInput.value, dirty: settingEdits.has('flapRpc'), status: document.querySelector('#status').textContent }));
 console.log('RPC denied:', JSON.stringify(denied));
 assert.equal(denied.previous, 'https://old.invalid');
 assert.equal(denied.draft, 'https://new.invalid');
 assert.equal(denied.dirty, true); assert.match(denied.status, /权限/);
 await page.evaluate(() => { chrome.permissions.request = async () => true; });
 await save.click(); await page.waitForFunction(() => stored.flapRpc === 'https://new.invalid');
 pass('refused endpoint permission preserves prior config and local draft while other edits save');
 await page.addStyleTag({content:read('popup.css')});
 await page.setViewportSize({width:400,height:640});
 for(const id of ['graduate-four','graduate-flap','graduate-pump','holding-follow-app','holding-price-fallback']) {
   assert.equal(await page.locator('#'+id).isChecked(),false);
 }
 await page.evaluate(()=>{
   chrome.tabs.query=async()=>[{id:1,active:true}];
   chrome.tabs.sendMessage=async(_,m)=>({ok:true,status:'ready',hint:m.type==='graduation-health'?'正在监控 BSC / SOL · 已连接开盘列表':'当前链 6 个持仓，5 个行情就绪'});
 });
 await page.locator('#graduate-four').check();await page.locator('#graduate-pump').check();
 await page.locator('#holding-price-fallback').check();
 await save.click();
 await page.waitForFunction(()=>document.querySelector('#graduate-status').textContent.includes('BSC / SOL'));
 assert.deepEqual(await page.evaluate(()=>patches.at(-1)),{graduateFour:true,graduatePump:true,holdingSurgePriceFallback:true});
 assert.match(await page.locator('#holding-surge-health').innerText(),/5 个行情就绪/);
 const section=page.locator('section.settings-section').filter({has:page.locator('#graduate-four')});
 await section.scrollIntoViewIfNeeded();
 assert.equal(await section.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
 if(process.env.GRAD_UI_PREVIEW)await section.screenshot({path:process.env.GRAD_UI_PREVIEW});
 pass('alerts default off, save independently, and report monitored holdings and chains');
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
   await refreshAlertHealth();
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
   await refreshAlertHealth();
 });
 assert.deepEqual(await states(),['App 已静音','数据已过期','仅部分数据','缺成本 3\n待行情 1','无持仓']);
 assert.deepEqual(await counters(),['7','10','1']);
 const pane=coverage.locator('.surge-breakdown');
 assert.ok(await pane.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
 await page.evaluate(async()=>{
   health.chains.push(...health.chains.map(c=>({...c,chain:c.chain+'test'})));
   await refreshAlertHealth();
   const pane=document.querySelector('.surge-breakdown');
   pane.scrollTop=45;
   await refreshAlertHealth();
 });
 assert.equal(await pane.evaluate(el=>el.scrollTop),45);
 pass('labels disabled, stale, partial, missing cost and zero-balance chains; refresh preserves scroll');
 await page.evaluate(async()=>{
   health={ok:true,status:'missing-panel',hint:'请打开 GMGN 持仓面板，选择要监控的钱包和链',wallets:0,watched:0,priceReady:0,chains:[]};
   await refreshAlertHealth();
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
   const delayed=refreshAlertHealth();
   await Promise.resolve();
   chrome.tabs.sendMessage=async()=>{throw Error('unloaded GMGN page')};
   await refreshAlertHealth();
   release();await delayed;
   chrome.tabs.sendMessage=reply;
 });
 assert.equal(await coverage.isVisible(),false);
 assert.match(await page.locator('#holding-surge-health').innerText(),/未连接/);
 await page.evaluate(async()=>{await refreshAlertHealth();externalSave('enableHoldingSurge',false);});
 assert.equal(await coverage.isVisible(),false);
 assert.match(await page.locator('#holding-surge-health').innerText(),/监控已关闭/);
 await page.evaluate(async()=>{chrome.tabs.query=async()=>[];externalSave('enableHoldingSurge',true);await refreshAlertHealth();});
 assert.equal(await coverage.isVisible(),false);
 assert.match(await page.locator('#holding-surge-health').innerText(),/请打开 GMGN/);
 pass('no stale totals when an old response races a disconnect, external disable or absent tab');
 assert.equal(await page.evaluate(()=>patches.some(p=>Object.keys(p).some(k=>Object.hasOwn(retired,k)))),false);
 assert.deepEqual(errors,[]);console.log(`Popup concurrency: ${checks} checks passed.`);
}finally{await browser.close();}
