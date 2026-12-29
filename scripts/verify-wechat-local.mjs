// Run with Node and playwright-core. No user profile or live sites.
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const fs=require('node:fs'), os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const root=fileURLToPath(new URL('../',import.meta.url));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'wx985-check-'));
const ext=path.join(dir,'extension');

const a='a'.repeat(64),b='b'.repeat(64);
const ref='bdhjiabmohplopjledcagfaejbgdeonf';
const page985='<!doctype html><html lang="zh-CN"><style>body{background:#0a0a09;color:#eee}main{display:flex;gap:10px}.feed-col{width:290px}.card{background:#202120;padding:20px}</style><div id="user-config-modal"><nav class="uc-tabs"><button id="uc-billing-open">额度</button></nav></div><main id="feed" class="feed-split"><div class="feed-col" data-history-column="main"><div class="card">985 · Main</div></div><div class="feed-col" data-history-column="side"><div class="card">985 · Side</div></div></main></html>';
const pageGM='<!doctype html><html lang="en"><style>body{background:#101015;color:#eee}</style><div data-sentry-component="WalletTrack" style="width:280px;height:680px"><div id="stack" style="height:100%;display:flex;flex-direction:column"><b>GMGN · Wallet tracking</b><div style="display:flex;flex:1 1 0%;min-height:0"><div data-sentry-component="TrackingBody" style="flex:1 1 0%;"><div data-gdh-native-recycler="1" style="height:100%;overflow:auto"><div style="position:relative;height:3000px"><a data-sentry-component="TrackerListItem" style="position:absolute;top:0">Native row</a></div></div></div></div></div></div></html>';
async function iframe(page,role){
 for(let i=0;i<50;i++){
  const f=page.frames().find(f=>f.url().includes('panel.html#'+role+'.'));
  if(f && await f.locator('#'+role).isVisible().catch(()=>false))return f;
  await page.waitForTimeout(125);
 }
 throw Error('No loaded '+role+' panel. Frame count: '+page.frames().length+'; mount: '+await page.locator('.wx985-local-'+role).count());
}
async function run(){
 const manifest=JSON.parse(fs.readFileSync(path.join(root,'manifest.json'),'utf8'));
 const files=fs.readFileSync(path.join(root,'scripts/build-release.ps1'),'utf8').split('$files = @(')[1].split(')')[0];
 for(const [,name] of files.matchAll(/'([a-z0-9./_-]+)'/gi)){
    const dest=path.join(ext,name);
    fs.mkdirSync(path.dirname(dest),{recursive:true});
    fs.copyFileSync(path.join(root,name),dest);
 }
 assert.deepEqual(manifest.web_accessible_resources.flatMap(x=>x.resources),['wechat-local/panel.html']);
 assert.ok(!manifest.content_scripts.find(x=>x.js.includes('wechat-local/mount.js')).matches.some(u=>/debot|twitter|x\.com/.test(u)));
 const sw=path.join(ext,'wechat-local/worker.js');
 // Keep the other helper features offline. Intercept only in this disposable clone.
 const bg=path.join(ext,'background.js');
 fs.writeFileSync(bg,"globalThis.fetch=async()=>new Response('{}',{status:503});chrome.runtime.sendNativeMessage=(_name,_action,cb)=>cb?.({ok:false});\n"+fs.readFileSync(bg,'utf8'));

 fs.writeFileSync(sw,"globalThis.stubs=[];\nchrome.runtime.connectNative=(name)=>{\n if(name!=='com.monitor985.wechat_local')throw Error('No other native connections in this test');\n const e={disconnected:false,ids:[],onDisconnect:{addListener(cb){e.stop=cb}},onMessage:{addListener(cb){e.emit=cb}},postMessage(data){e.ids=data.ids},disconnect(){e.disconnected=true;e.stop?.()}};\n stubs.push(e);\n setTimeout(()=>{e.emit({type:'status',state:'online'});e.emit({type:'rooms',rooms:[{id:'a'.repeat(64),name:'测试群甲'},{id:'b'.repeat(64),name:'测试群乙'}]})},55);\n return e\n};\n"+'\n'+fs.readFileSync(sw,'utf8'));
 const ctx=await chromium.launchPersistentContext(path.join(dir,'profile'),{headless:true,channel:'chromium',viewport:{width:1024,height:804},
   args:['--host-resolver-rules=MAP * ~NOTFOUND','--disable-extensions-except='+ext,'--load-extension='+ext,'--disable-background-networking']});
 const errors=[];
 try{
  await ctx.routeWebSocket('**/*', ws=>ws.close());
  await ctx.route('**/*',route=>{
   const url=route.request().url();
   if(url==='https://www.985monitor.xyz/'||url==='https://gmgn.ai/'){
    return route.fulfill({contentType:'text/html;charset=utf-8',body:url.includes('gmgn.ai')?pageGM:page985});
   }
   if(url.startsWith('chrome-extension://'))return route.continue();
   if(/wx-private|%E6%B5%8B%E8%AF%95/i.test(url))errors.push('exfil');
   return route.abort();
  });
  ctx.on('weberror',err=>errors.push(err.error().name));
  ctx.on('console',m=>{if(m.type()==='error')console.log('console',m.text().slice(0,65));});
  const worker=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker',{timeout:6500});
  assert.ok(worker.url().includes(ref));
  const home=await ctx.newPage(),gm=await ctx.newPage();
  home.setDefaultTimeout(4500);gm.setDefaultTimeout(4500);
  await worker.evaluate(async()=>{await chrome.storage.local.set({wxNonRegression:'passed'});});
  await worker.evaluate(async()=>{
    for(let i=0;i<100;i++){
      if((await chrome.storage.local.get('gdhRunningVersion')).gdhRunningVersion===chrome.runtime.getManifest().version)break;
      await new Promise(r=>setTimeout(r,40));
    }
  });
  await home.waitForTimeout(650);
  await home.goto('https://www.985monitor.xyz/');
  await gm.goto('https://gmgn.ai/');
  await home.waitForSelector('#wx985-open');
  assert.equal(await home.locator('.wx985-local-feed').count(),0);
  assert.equal(await worker.evaluate(()=>stubs.length),0);
  await home.click('#wx985-open');
  let cfg=await iframe(home,'settings');
  assert.equal(await worker.evaluate(()=>chrome.runtime.getManifest().action.default_popup),'popup.html');
  assert.equal(await worker.evaluate(()=>chrome.runtime.getManifest().version),manifest.version);
  assert.equal(await worker.evaluate(async()=>(await chrome.storage.local.get('wxNonRegression')).wxNonRegression),'passed');
  assert.equal(await home.locator('#wx985-open').count(),1);
  await home.bringToFront();


  const online=await cfg.locator('#status').evaluate(el=>el.textContent);
  console.log('Settings mounted','stub',online);
  await cfg.locator('body[data-state="online"]').waitFor({timeout:9000});
  await cfg.locator('#rooms input').first().waitFor({timeout:9000});
  const save=async()=>{
   await cfg.locator('#reply').evaluate(e=>e.textContent='');
   await cfg.click('#save');
   await cfg.getByText('已保存到本机',{exact:true}).waitFor();
  };
  await cfg.fill('#search','甲');assert.equal(await cfg.locator('#rooms input').count(),1);
  await cfg.locator('#rooms label').first().click();assert.equal(await cfg.locator('#rooms input').first().isChecked(),true);await cfg.fill('#search','');
  await cfg.selectOption('#column','side');await save();

  await cfg.click('#close');
  await home.waitForSelector('[data-history-column=side] .wx985-local-feed');
  let left=await iframe(home,'feed'),right=await iframe(gm,'feed');
  const emit=async(room,id,text,ts=Date.now())=>worker.evaluate(item=>stubs.at(-1).emit(item),{type:'message',room,name:'测试群甲',sender:'示例成员',ts,id:id.repeat(64),text});
  await emit(b,'1','blocked');
  await emit(a,'2','wx-private <img src="https://wx-private.invalid">');
  await emit(a,'2','duplicated');
  await emit(a,'3','第二条 · 同一发送者');
  for(const feed of [left,right]){
   await feed.locator('.body').nth(1).waitFor();
   assert.equal(await feed.locator('.body').count(),2);
   assert.equal(await feed.locator('article').count(),1);
   assert.match(await feed.locator('#stream').textContent(),/wx-private/);
   assert.doesNotMatch(await feed.locator('#stream').textContent(),/blocked|duplicated/);
   assert.equal(await feed.locator('img').count(),0);
  }
  assert.equal(await worker.evaluate(()=>stubs.length),1);
  assert.deepEqual(await worker.evaluate(()=>stubs[0].ids),[a]);
  for (const p of [home,gm]) {
    assert.doesNotMatch(await p.content(),/测试群甲|wx-private|示例成员/);
    assert.equal(await p.evaluate(()=>!!document.querySelector('.wx985-local-feed').shadowRoot),false);
  }
  assert.doesNotMatch(await worker.evaluate(async()=>JSON.stringify(await chrome.storage.local.get(null))),/测试群甲|wx-private|示例成员/);
  assert.equal(await gm.evaluate(()=>document.querySelector('.wx985-local-feed').getBoundingClientRect().bottom<=document.querySelector('[data-sentry-component="TrackingBody"]').getBoundingClientRect().top+1),true);

  await gm.evaluate(()=>{document.querySelector('.wx985-local-feed').remove();document.querySelector('#stack').outerHTML=document.querySelector('#stack').outerHTML;});
  await gm.waitForTimeout(450);
  right=await iframe(gm,'feed');
  assert.equal(await right.locator('.body').count(),2);
  const persisted=await worker.evaluate(async()=>await new Promise((res,rej)=>{
    const q=indexedDB.open('gdh-local-wechat');
    q.onsuccess=()=>{const db=q.result;const op=db.transaction('prefs').objectStore('prefs').get('selection');op.onsuccess=()=>{db.close();res(op.result);}};
    q.onerror=()=>rej(q.error);
  }));
  assert.deepEqual(persisted.ids,[a]);assert.equal(persisted.column,'side');
  assert.equal(JSON.stringify(persisted).includes('测试群甲'),false);
  await home.reload();
  left=await iframe(home,'feed');assert.equal(await left.locator('.body').count(),2);
  await home.click('#wx985-open');cfg=await iframe(home,'settings');
  await cfg.uncheck('#gmgn');await save();
  await gm.waitForSelector('.wx985-local-feed',{state:'detached'});
  await cfg.check('#paused');await save();
  await home.waitForSelector('.wx985-local-feed',{state:'detached'});
  assert.deepEqual(await worker.evaluate(()=>stubs.at(-1).ids),[]);
  await cfg.uncheck('#paused');await save();
  left=await iframe(home,'feed');assert.equal(await left.locator('.body').count(),0);
  await worker.evaluate(()=>stubs.at(-1).disconnect());
  await cfg.locator('body[data-state="missing"]').waitFor();
  await cfg.locator('body[data-state="online"]').waitFor();
  assert.deepEqual(await worker.evaluate(()=>stubs.at(-1).ids),[a]);
  await emit(a,'5','new item'+'长'.repeat(16000));await left.locator('.body').waitFor();
  assert.equal((await left.locator('.body').textContent()).length,16008);
  await cfg.locator('#rooms input').first().uncheck();
  await cfg.locator('#rooms input').nth(1).check();
  await save();await left.locator('.body').waitFor({state:'detached'});
  await emit(a,'7','old group');await emit(b,'8','changed group');
  await left.locator('.body').waitFor();
  assert.equal(await left.locator('.body').textContent(),'changed group');
  await cfg.click('#clear');await left.locator('.body').waitFor({state:'detached'});
  await cfg.click('#none');await save();await cfg.click('#close');
  await home.waitForSelector('.wx985-local-feed',{state:'detached'});
  assert.ok(await worker.evaluate(()=>stubs.at(-1).disconnected));
  assert.deepEqual(errors,[]);
  console.log('PASS: opt in, search, column, two sites, isolation, grouping, dedup, remount, toggle, pause, reconnect, long text, switch rooms, clear, deselect.');
 } finally {await ctx.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{
 if(path.dirname(dir)===os.tmpdir()&&path.basename(dir).startsWith('wx985-check-'))fs.rmSync(dir,{recursive:true,force:true,maxRetries:2});
});
