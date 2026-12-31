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
const pageGM='<!doctype html><html lang="en"><style>body{font:14px/21px system-ui;background:#111114;color:#fdfbfc}</style><div data-sentry-component="WalletTrack" style="width:280px;height:680px"><div id="stack" style="height:100%;display:flex;flex-direction:column"><b>GMGN · Wallet tracking</b><div style="display:flex;flex:1 1 0%;min-height:0"><div data-sentry-component="TrackingBody" style="flex:1 1 0%;"><div data-gdh-native-recycler="1" style="height:100%;overflow:auto"><div style="position:relative;height:3000px"><a data-sentry-component="TrackerListItem" style="position:absolute;top:0">Native row</a></div></div></div></div></div></div></html>';
async function iframe(page,role){
 for(let i=0;i<50;i++){
  const f=page.frames().find(f=>f.url().includes('panel.html#'+role+'.'));
  if(f && await f.locator('#'+role).count().catch(()=>0))return f;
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

 fs.writeFileSync(sw,"globalThis.stubs=[];\nchrome.runtime.connectNative=(name)=>{\n if(name!=='com.monitor985.wechat_local')throw Error('No other native connections in this test');\n const e={disconnected:false,ids:[],onDisconnect:{addListener(cb){e.stop=cb}},onMessage:{addListener(cb){e.emit=cb}},postMessage(data){e.ids=data.ids;e.people=data.people;e.first=data.first},disconnect(){e.disconnected=true;e.stop?.()}};\n stubs.push(e);\n setTimeout(()=>{e.emit({type:'status',state:'online',first:true});e.emit({type:'rooms',rooms:[{id:'a'.repeat(64),name:'测试群甲'},{id:'b'.repeat(64),name:'测试群乙'}]}); e.emit({type:'members',members:[{room:'a'.repeat(64),id:'c'.repeat(64),name:'Member A'},{room:'b'.repeat(64),id:'c'.repeat(64),name:'Member B'},{room:'b'.repeat(64),id:'d'.repeat(64),name:'Member A'}]})},55);\n return e\n};\n"+'\n'+fs.readFileSync(sw,'utf8'));
 const ctx=await chromium.launchPersistentContext(path.join(dir,'profile'),{headless:true,channel:'chromium',viewport:{width:1024,height:804},
   args:['--host-resolver-rules=MAP * ~NOTFOUND','--disable-extensions-except='+ext,'--load-extension='+ext,'--disable-background-networking']});
 const errors=[],queries=[];
 const sampleImage='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
 try{
  await ctx.routeWebSocket('**/*', ws=>ws.close());
  await ctx.route('**/*',route=>{
   const url=route.request().url();
   if(url==='https://www.985monitor.xyz/'||url==='https://gmgn.ai/'){
    return route.fulfill({contentType:'text/html;charset=utf-8',body:url.includes('gmgn.ai')?pageGM:page985});
   }
   if(url.startsWith('https://gmgn.ai/vas/api/v1/search_v3?')){
     const address=new URL(url).searchParams.get('q');
     if(url!=='https://gmgn.ai/vas/api/v1/search_v3?q='+address)errors.push('unexpected query');
     queries.push(address);
     if(address==='0x'+'ef'.repeat(20))return route.fulfill({json:{code:0,data:{coins:[],wallets:[{chain:'eth',address,last_active_time:1}]}}});
     if(address==='0x'+'de'.repeat(20))return route.fulfill({json:{code:0,data:{coins:[]}}});
     if(address==='0x'+'ce'.repeat(20)){
       return route.fulfill({json:{code:0,data:{coins:['base','bsc'].map(chain=>({address,chain,symbol:'MULTI'}))}}});
     }
     const sol=!address.startsWith('0x');
     return route.fulfill({json:{code:0,data:{coins:[
       {address:'0x'+'55'.repeat(20),chain:'bsc',symbol:address,mcp:'9999999'},
       {address,chain:sol?'sol':'bsc',name:'Demo name',symbol:sol?'DEMO':'SAMPLE',mcp:sol?'125000':'3210000',logo:'/external-res/coin.png'}
     ]}}});
   }
   if(url==='https://gmgn.ai/external-res/coin.png')return route.fulfill({body:Buffer.from(sampleImage,'base64'),contentType:'image/png'});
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
  // Exercise the actual projection against native rows without touching live sites.
  await gm.addScriptTag({path:path.join(root,'tracking-recycler.js')});
  await gm.evaluate(()=>{
    const project=window.GdhTrackingRecycler.create();
    const now=Date.now();
    const data=[{timestamp:now+120000},{timestamp:now-120000}];
    function render(){
      const holder=document.querySelector('[data-gdh-native-recycler] > div');
      project.setConfig({feeds:JSON.parse(document.documentElement.getAttribute('data-gdh-tracker-feeds')||'[]')});
      holder.replaceChildren(...project.project(data).map(row=>{
        const x=document.createElement('div');x.style.height='64px';
        if(row.__gdhFeed)x.dataset.gdhNativeFeedKey=row.key;
        else x.textContent='Native';
        return x;
      }));
    }
    document.addEventListener('gdh-tracker-projection',render);
    render();
  });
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
  await cfg.locator('#rooms input.whole').first().waitFor({timeout:9000});
  const save=async()=>{
   await cfg.locator('#reply').evaluate(e=>e.textContent='');
   await cfg.click('#save');
   await cfg.getByText('已保存到本机',{exact:true}).waitFor();
  };
  await cfg.fill('#search','member A');
  assert.equal(await cfg.locator('#matches input').count(),2);
  await cfg.fill('#search',' ＭＥＭＢＥＲ b ');
  assert.equal(await cfg.locator('#matches input').count(),1);
  await cfg.locator('#matches input').check();
  assert.equal(await cfg.locator('#picked .mode').count(),1);
  await cfg.selectOption('#picked .mode','hot');
  await cfg.fill('#search','Member A');
  assert.equal(await cfg.locator('#matches input:checked').count(),1);
  await cfg.locator('#matches input:not(:checked)').check();
  assert.equal(await cfg.locator('#picked select').count(),2);
  await cfg.fill('#search','Member B');
  assert.equal(await cfg.locator('#picked select').count(),1);
  assert.equal(await cfg.inputValue('#picked select'),'hot');
  await cfg.click('#none');
  assert.equal(await cfg.locator('#matches input:checked').count(),0);
  await cfg.fill('#search','甲');assert.equal(await cfg.locator('#rooms input.whole').count(),1);
  await cfg.locator('#rooms label').first().click();assert.equal(await cfg.locator('#rooms input.whole').first().isChecked(),true);await cfg.fill('#search','');
  await cfg.selectOption('#column','side');await save();

  await cfg.click('#close');
  await home.waitForSelector('[data-history-column=side] .wx985-local-feed',{state:'attached'});
  let left=await iframe(home,'feed');
  const emit=async(room,id,text,ts=Date.now(),person='c'.repeat(64))=>worker.evaluate(item=>stubs.at(-1).emit(item),{type:'message',room,name:'测试群甲',sender:'示例成员',ts,id:id.repeat(64/id.length),text,person});
  await emit(b,'1','blocked');
  await emit(a,'2','wx-private <img src="https://wx-private.invalid">');
  await emit(a,'2','duplicated');
  await emit(a,'3','第二条 · 同一发送者');
  for(const feed of [left]){
   await feed.locator('.body').nth(1).waitFor();
   assert.equal(await feed.locator('.body').count(),2);
   assert.equal(await feed.locator('article').count(),1);
   assert.match(await feed.locator('#stream').textContent(),/wx-private/);
   assert.doesNotMatch(await feed.locator('#stream').textContent(),/blocked|duplicated/);
   assert.equal(await feed.locator('img').count(),0);
  }
  assert.equal(await worker.evaluate(()=>stubs.length),1);
  assert.deepEqual(await worker.evaluate(()=>stubs[0].ids),[a]);
  assert.equal(await home.evaluate(()=>!!document.querySelector('.wx985-local-feed').shadowRoot),false);
  assert.equal(await gm.locator('.wx985-local-feed,.gdh-wx-ca').count(),0);
  const cells=gm.locator('[data-gdh-native-feed-key] > .gdh-wx-ca');
  const ca='0x'+'AB'.repeat(20),sol='So11111111111111111111111111111111111111112';
  await emit(a,'4','wx-private '+ca+'00 https://etherscan.io/address/'+ca+' '+sol+'1');
  await left.locator('.body').nth(2).waitFor();
  assert.equal(await cells.count(),0);
  await emit(a,'6','wx-private '+ca+' / '+ca.toLowerCase()+' 和 '+sol);
  await cells.nth(1).waitFor();
  assert.equal(await cells.count(),2);
  await worker.evaluate(data=>stubs.at(-1).emit({type:'avatar',room:'a'.repeat(64),person:'c'.repeat(64),data}),'data:image/png;base64,'+sampleImage);
  await left.locator('article .avatar img').first().waitFor();
  await left.locator('article .origin strong').first().waitFor();
  await gm.bringToFront();
  for(let i=0;i<35&&queries.length<2;i++)await gm.waitForTimeout(120);
  assert.deepEqual(queries.sort(),[ca.toLowerCase(),sol].sort());
  const coinAt=address=>left.locator('article > .ca-row').filter({hasText:address}).first().locator('.ca-coin');
  await coinAt(ca).first().waitFor();
  await coinAt(sol).first().waitFor();
  assert.equal(await coinAt(ca).locator('b').textContent(),'$SAMPLE');
  assert.equal(await coinAt(ca).locator('.coin-name').textContent(),'Demo name');
  assert.equal(await coinAt(ca).locator('strong').textContent(),'市值 $3.21M');
  assert.equal(await coinAt(sol).locator('strong').textContent(),'市值 $125K');
  assert.equal(await coinAt(sol).locator('small').textContent(),'SOL');
  await left.waitForFunction(()=>document.querySelector('.coin-logo img')?.naturalWidth===1);
  const mirror=await ctx.newPage();
  await mirror.goto('https://www.985monitor.xyz/');
  const mirrorFeed=await iframe(mirror,'feed');
  await mirrorFeed.locator('.ca-coin').nth(1).waitFor({timeout:5000});
  assert.equal(await mirrorFeed.locator('.ca-coin b').first().textContent(),'$SAMPLE');
  assert.equal(queries.length,2,'reuse results across two monitor tabs');
  await mirror.close();
  await gm.waitForTimeout(260);
  const ax=await gm.context().newCDPSession(gm);
  const visible=(await ax.send('Accessibility.getFullAXTree')).nodes.map(n=>n.name?.value||'').join(' ');
  assert.doesNotMatch(visible,/WeChat CA|WeChat · New|Priority|★/);
  assert.match(visible,/示例成员/);assert.match(visible,/SAMPLE/);assert.match(visible,/Demo name/);assert.match(visible,/DEMO/);
  assert.match(visible,/MC \$125K/);assert.match(visible,/MC \$3.21M/);
  assert.doesNotMatch(visible,/wx-private|测试群甲/);
  // Real pointer events through the closed shadow root and the installed MAIN-world bridge.
  await gm.evaluate(()=>{
    window.wxRoutes=[];
    window.next={router:{push:url=>{window.wxRoutes.push(url);return Promise.resolve(true);}}};
  });
  const routes=()=>gm.evaluate(()=>window.wxRoutes);
  const resize=async (card,h)=>card.evaluate((el,h)=>el.parentElement.style.height=h+'px',h);
  const card=cells.first();
  await resize(card,102);
  if(process.env.WX_MOCK_PREVIEW)await card.screenshot({path:path.join(process.env.WX_MOCK_PREVIEW,'wx-normal.png')});
  await card.click({position:{x:30,y:12}});
  await cells.nth(1).click({position:{x:86,y:32}});
  assert.deepEqual((await routes()).sort(),['/bsc/token/'+ca.toLowerCase(),'/sol/token/'+sol].sort());
  const assertBadge=async (height,size,bottom)=>{
    const tree=await ax.send('Accessibility.getFullAXTree');
    const badges=tree.nodes.filter(n=>n.role?.value==='image' && n.name?.value==='WeChat');
    assert.equal(badges.length,2);
    const {model}=await ax.send('DOM.getBoxModel',{backendNodeId:badges[0].backendDOMNodeId});
    const box=await card.boundingBox();
    assert.equal(box.height,height);
    assert.equal(model.width,size);assert.equal(model.height,size);
    assert.equal(Math.round(box.x+box.width-model.border[2]),7);
    assert.equal(Math.round(box.y+box.height-model.border[5]),bottom+1); // 1px row border
  };
  await assertBadge(102,16,12);
  await card.click({position:{x:238,y:84}});
  assert.equal((await routes()).length,2,'copy must not navigate');
  await card.click({position:{x:266,y:81}});
  assert.equal((await routes()).length,3,'badge does not intercept the card link');
  await resize(card,64);
  await assertBadge(64,16,5);
  if(process.env.WX_MOCK_PREVIEW)await card.screenshot({path:path.join(process.env.WX_MOCK_PREVIEW,'wx-mid.png')});
  await home.bringToFront();
  assert.deepEqual(await gm.locator('[data-gdh-native-recycler] > div > div').evaluateAll(es=>es.map(e=>e.hasAttribute('data-gdh-native-feed-key'))),[false,true,true,false]);
  assert.equal(await cells.first().evaluate(el=>el.shadowRoot),null);
  assert.equal(await cells.first().evaluate(el=>el.getBoundingClientRect().height),64);
  for(const p of [home,gm])assert.doesNotMatch(await p.content(),/测试群甲|wx-private|示例成员|0xABABAB|So11111111111|Member A/);
  assert.doesNotMatch(await worker.evaluate(async()=>JSON.stringify(await chrome.storage.local.get(null))),/测试群甲|wx-private|示例成员/);
  await cells.first().evaluate(el=>el.parentElement.style.height='44px');
  assert.equal(await cells.first().evaluate(el=>el.getBoundingClientRect().height),44);
  await assertBadge(44,14,4);
  await ax.detach();
  assert.ok(await cells.first().evaluate(el=>el.scrollHeight<=el.clientHeight));
  if(process.env.WX_MOCK_PREVIEW)await card.screenshot({path:path.join(process.env.WX_MOCK_PREVIEW,'wx-small.png')});
  await card.click({position:{x:28,y:31}});
  assert.equal((await routes()).length,4,'compact token click');
  await gm.evaluate(()=>document.dispatchEvent(new Event('gdh-tracker-projection')));
  await cells.nth(1).waitFor();
  const persisted=await worker.evaluate(async()=>await new Promise((res,rej)=>{
    const q=indexedDB.open('gdh-local-wechat');
    q.onsuccess=()=>{const db=q.result;const op=db.transaction('prefs').objectStore('prefs').get('selection');op.onsuccess=()=>{db.close();res(op.result);}};
    q.onerror=()=>rej(q.error);
  }));
  assert.deepEqual(persisted.ids,[a]);assert.equal(persisted.column,'side');
  assert.equal(JSON.stringify(persisted).includes('测试群甲'),false);
  await home.reload();
  left=await iframe(home,'feed');assert.equal(await left.locator('.body').count(),4);
  await home.click('#wx985-open');cfg=await iframe(home,'settings');
  await cfg.uncheck('#gmgn');await save();
  await cells.first().waitFor({state:'detached'});
  await coinAt(ca).waitFor({state:'detached'});
  // Same per-tab token index as a tweet. No GMGN lookup when forwarding is off.
  const localCA='0x'+'aa'.repeat(20),beforeLookup=queries.length;
  await emit(a,'a1',localCA);
  await home.evaluate(address=>document.dispatchEvent(new CustomEvent('gdh-985-mention-trades',{detail:JSON.stringify([
   {address,source:'pump',chain:'bsc',side:'buy',at:Date.now(),key:'wx1',name:'Pump Token',symbol:'LOCAL',logo:'https://img.invalid/blocked',mc:12500},
   {address,source:'fomo',chain:'base',side:'buy',at:Date.now(),key:'wx2',name:'Fomo Token',symbol:'LOCAL',mc:80000}
  ])})),localCA);
  await coinAt(localCA).nth(1).waitFor();
  assert.deepEqual(await coinAt(localCA).locator('.coin-name').allTextContents(),['Fomo Token','Pump Token']);
  assert.equal(await coinAt(localCA).locator('img').count(),0);
  assert.equal(queries.length,beforeLookup);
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
  await cfg.locator('#rooms input.whole').first().uncheck();
  await cfg.locator('#rooms input.whole').nth(1).check();
  await save();await left.locator('.body').waitFor({state:'detached'});
  await emit(a,'7','old group');await emit(b,'8','changed group');
  await left.locator('.body').waitFor();
  assert.equal(await left.locator('.body').textContent(),'changed group');
  await cfg.click('#clear');await left.locator('.body').waitFor({state:'detached'});
  await cfg.click('#none');
  const roomA=cfg.locator('.room-toggle[data-room="'+a+'"]');
  const roomB=cfg.locator('.room-toggle[data-room="'+b+'"]');
  const groupA=cfg.locator('#rooms input.whole[value="'+a+'"]');
  await roomA.click();
  assert.equal(await groupA.isChecked(),false);
  assert.equal(await roomA.getAttribute('aria-expanded'),'true');
  assert.equal(await cfg.locator('#people input').count(),1);
  assert.ok(await cfg.evaluate(()=> {
    const box=q=>document.querySelector(q).getBoundingClientRect();
    const picker=box('#memberPicker');
    return picker.top>=box('.room-toggle[aria-expanded=true]').bottom-1 &&
      picker.bottom<=box('.room-toggle[aria-expanded=false]').top+1;
  }));
  await cfg.fill('#personSearch','Member B');
  assert.equal(await cfg.locator('#people input').count(),0);
  await roomB.click();
  assert.equal(await cfg.inputValue('#personSearch'),'');
  assert.equal(await cfg.locator('#people input').count(),2);
  await roomB.click();assert.equal(await cfg.isVisible('#memberPicker'),false);
  await groupA.check();
  await roomA.click();assert.equal(await cfg.isVisible('#membersOnly'),true);
  await cfg.fill('#personSearch','member a');
  await cfg.locator('#people input').first().check();
  assert.equal(await groupA.isChecked(),false);
  await roomA.click();await roomA.click();
  assert.equal(await cfg.locator('#people input:checked').count(),1);
  await cfg.check('#gmgn');await save();
  const who='c'.repeat(64),other='d'.repeat(64);
  assert.deepEqual(await worker.evaluate(()=>stubs.at(-1).people),[{room:a,id:who}]);
  await emit(b,'a','wrong group '+ca);await emit(a,'b','same nickname '+ca,Date.now(),other);
  await emit(a,'c','from a');
  await left.locator('.body').waitFor();assert.equal(await left.locator('.body').textContent(),'from a');
  assert.equal(await cells.count(),0);
  await cfg.click('#none');await cfg.click('#globalPeople');
  await cfg.fill('#personSearch','Member B');
  await cfg.locator('#people input').first().check();
  await cfg.check('#caOnly');await save();
  assert.deepEqual(await worker.evaluate(()=>stubs.at(-1).people),[{room:'*',id:who}]);
  assert.deepEqual(await worker.evaluate(()=>stubs.at(-1).ids),[]);
  await emit(b,'d','no address');await emit(b,'e','wrong person '+ca,Date.now(),other);
  await emit(b,'f','selected global '+ca);
  await left.locator('.body').waitFor();
  assert.equal(await left.locator('.body').count(),1);
  assert.match(await left.locator('.body').textContent(),/selected global/);
  await cells.first().waitFor();
  await cfg.fill('#addresses','not-an-address');await cfg.click('#save');
  await cfg.locator('#reply.error').waitFor();
  assert.equal(await cells.count(),1);
  await cfg.fill('#addresses',ca.toLowerCase());await cfg.uncheck('#caOnly');await save();
  await cells.first().waitFor({state:'detached'});
  await emit(a,'ab','wrong address '+sol);await emit(a,'bc','matched '+ca+' '+sol);
  await cells.first().waitFor();
  assert.equal(await cells.count(),1);
  assert.equal(await left.locator('.body').count(),1);
  assert.match(await left.locator('.body').textContent(),/matched/);
  await emit(a,'de','new caller '+ca,Date.now()+601000);
  await left.locator('article').nth(1).waitFor();
  await cfg.click('#close');
  await left.locator('article').first().locator('.context').click();
  assert.match(await left.locator('article').first().locator('.earlier').textContent(),/matched/);
  await left.locator('article').first().locator('.earlier .ca-coin').first().waitFor();
  await home.click('#wx985-open');cfg=await iframe(home,'settings');
  await cfg.uncheck('#monitor');await save();
  await home.waitForSelector('.wx985-local-feed',{state:'detached'});
  await emit(b,'cd','wx-private '+ca);await cells.first().waitFor();
  await cfg.click('#clear');await cells.first().waitFor({state:'detached'});
  await cfg.click('#none');await cfg.fill('#addresses','');await cfg.check('#monitor');
  await cfg.fill('#search','member b');await cfg.locator('#matches input').check();
  await cfg.check('#remember');
  await cfg.selectOption('#picked .mode','hot');await save();
  await cfg.click('#close');await home.click('#wx985-open');cfg=await iframe(home,'settings');
  assert.equal(await cfg.inputValue('#picked .mode'),'hot');
  assert.equal(await cfg.isChecked('#remember'),true);
  await worker.evaluate(()=>stubs.at(-1).emit({type:'members',members:[]}));
  await cfg.waitForFunction(()=>document.querySelector('.room-count')?.textContent.includes('0'));
  await cfg.fill('#search','Member B');
  assert.equal(await cfg.locator('#matches input:checked').count(),1);
  await gm.evaluate(()=>document.querySelector('[data-sentry-component=WalletTrack] b').textContent='钱包追踪');
  await emit(b,'01','not CA');
  await emit(b,'02','hot '+ca);
  await cells.first().waitFor();left=await iframe(home,'feed');
  if(process.env.WX_MOCK_PREVIEW){
    await resize(cells.first(),102);
    await cells.first().screenshot({path:path.join(process.env.WX_MOCK_PREVIEW,'wx-hot.png')});
  }
  await left.locator('article[data-mode=hot] .priority').waitFor();
  const starProbe=await gm.context().newCDPSession(gm);
  const hotNodes=(await starProbe.send('Accessibility.getFullAXTree')).nodes;
  assert.equal(hotNodes.filter(n=>n.role?.value==='image' && n.name?.value==='重点提醒').length,1);
  assert.ok(hotNodes.some(n=>n.role?.value==='image' && n.name?.value==='微信'));
  assert.doesNotMatch(hotNodes.map(n=>n.name?.value||'').join(' '),/微信 CA|微信 · 首见/);
  await starProbe.detach();
  assert.equal(await left.locator('.body').count(),1);
  assert.equal(await home.locator('.wx985-priority').count(),1);
  assert.equal(await home.locator('.wx985-priority').textContent(),'');
  await cfg.selectOption('#picked .mode','first');await save();
  assert.equal(await worker.evaluate(()=>stubs.at(-1).first),true);
  await cells.first().waitFor({state:'detached'});
  await emit(b,'03',ca);
  const fresh=async(id,firstCas)=>worker.evaluate(item=>stubs.at(-1).emit(item),{type:'message',room:b,
   name:'测试群乙',sender:'示例成员',ts:Date.now(),id:id.repeat(32),text:ca+' '+sol,person:who,firstCas});
  await fresh('04',[]);await fresh('05',[sol]);
  await cells.first().waitFor();await left.locator('article[data-mode=first]').waitFor();
  assert.equal(await cells.count(),1);
  assert.equal(await left.locator('.body').textContent(),sol);
  await cfg.selectOption('#picked .mode','quiet');await save();
  await emit(b,'06','quiet');await left.locator('article[data-mode=quiet]').waitFor();
  assert.equal(await cells.count(),0);
  await cfg.selectOption('#picked .mode','focus');await save();await emit(b,'07','focus');
  await left.locator('article[data-mode=focus]').waitFor();
  assert.equal(await cells.count(),0);
  await gm.bringToFront();
  const multi='0x'+'ce'.repeat(20);
  await emit(b,'08',multi);
  await cells.first().waitFor();
  // The closed shadow deliberately prevents page locators from finding the links.
  const probe=await gm.context().newCDPSession(gm);
  let baseLink;
  for(let i=0;i<40 && !baseLink;i++){
    const tree=await probe.send('Accessibility.getFullAXTree');
    baseLink=tree.nodes.find(n=>n.role?.value==='link' && n.name?.value==='BASE');
    if(!baseLink)await gm.waitForTimeout(125);
  }
  assert.ok(baseLink,'explicit Base link in closed shadow');
  const {model}=await probe.send('DOM.getBoxModel',{backendNodeId:baseLink.backendDOMNodeId});
  await probe.detach();
  if(process.env.WX_MOCK_PREVIEW)await cells.first().screenshot({path:path.join(process.env.WX_MOCK_PREVIEW,'wx-multi.png')});
  await cells.first().click({position:{x:12,y:10}});
  assert.equal((await routes()).length,4,'ambiguous address must not guess a chain');
  await gm.mouse.click((model.content[0]+model.content[4])/2,(model.content[1]+model.content[5])/2);
  assert.equal((await routes()).at(-1),'/base/token/'+multi);
  await emit(b,'09','0x'+'de'.repeat(20));
  await cells.nth(1).waitFor();
  const checkZh=await gm.context().newCDPSession(gm);
  let labels='';
  for(let i=0;i<45;i++){
    labels=(await checkZh.send('Accessibility.getFullAXTree')).nodes.map(n=>n.name?.value||'').join(' ');
    if(labels.includes('链未确认'))break;
    await gm.waitForTimeout(125);
  }
  assert.doesNotMatch(labels,/微信 CA|微信 · 首见|WeChat CA|WeChat · New/);assert.match(labels,/市值:/);assert.match(labels,/链未确认/);
  await checkZh.detach();
  await cells.first().click({position:{x:30,y:20}});
  assert.equal((await routes()).length,5,'unknown chain must not route to BSC');
  await home.bringToFront();
  await cfg.click('#close');
  // 985 WeChat uses an isolated extension iframe, not the website's CA anchors.
  await gm.evaluate(()=>{window.next.router.push=async url=>{
    history.pushState({},'',url);window.wxRoutes.push(url);return true;
  }});
  await emit(b,'10',ca+' / '+ca.toLowerCase()+' / '+sol,Date.now()+660000);
  const wxRow=address=>left.locator('article > .ca-row').filter({hasText:address});
  const clickTrade=async address=>{
    await home.bringToFront();
    await wxRow(address).locator('.ca-trade').first().click();
  };
  const checkPath=async path=>{
    await gm.waitForFunction(path=>location.pathname===path,path);
    assert.equal((await routes()).at(-1),path);
  };
  await wxRow(sol).waitFor();
  await coinAt(sol).first().waitFor();
  assert.equal(await coinAt(multi).count(),2);
  assert.equal(await coinAt(multi).first().locator('strong').textContent(),'市值 —');
  assert.equal(await coinAt('0x'+'de'.repeat(20)).count(),0);
  assert.equal(await wxRow(ca).count(),1);
  assert.equal(await wxRow(ca).locator('.ca-trade').textContent(),'↗ 交易');
  await home.locator('.feed-col').last().evaluate(el=>el.style.width='246px');
  await left.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>window.copied=text}}));
  await wxRow(ca).locator('.ca').click();
  assert.equal(await left.evaluate(()=>window.copied),ca);
  await wxRow(ca).locator('.ca-trade').evaluate(el=>el.click());
  await home.waitForTimeout(120);
  assert.equal((await routes()).length,5,'copy and untrusted clicks never route');
  await clickTrade(ca);
  await checkPath('/bsc/token/'+ca.toLowerCase());
  await clickTrade(sol);
  await checkPath('/sol/token/'+sol);
  assert.equal(await left.evaluate(()=>window.copied),ca);
  await home.bringToFront();
  const latest=left.locator('article').first();
  await latest.locator('.context').click();
  assert.ok(await latest.locator('.earlier .ca-trade').count()>=2);
  await latest.locator('.context').click();
  assert.ok(await wxRow(ca).evaluate(el=>el.scrollWidth<=el.clientWidth && el.querySelector('.ca').getBoundingClientRect().right<el.querySelector('.ca-trade').getBoundingClientRect().left));
  if(process.env.WX_MOCK_PREVIEW)await latest.screenshot({path:path.join(process.env.WX_MOCK_PREVIEW,'wx-985-trade.png')});
  if(process.env.WX_COIN_PREVIEW)await latest.screenshot({path:path.join(process.env.WX_COIN_PREVIEW,'wx-coins.png')});
  await home.waitForTimeout(500);
  await clickTrade(multi);
  const choices=wxRow(multi).locator('.ca-options button');
  await choices.first().waitFor();
  assert.equal(await choices.count(),2);
  assert.equal((await routes()).length,7);
  await choices.filter({hasText:'BASE'}).click();
  await checkPath('/base/token/'+multi);
  const wallet='0x'+'ef'.repeat(20);
  await emit(b,'11',wallet);
  await home.waitForTimeout(550);
  // Chrome can start tabs.create navigation before Playwright attaches to the
  // new tab. Inspect the exact requested destination without making a request.
  await worker.evaluate(()=>{
    globalThis.wxOpened=[];
    chrome.tabs.create=async options=>{wxOpened.push(options.url);return {};};
  });
  const opened=async(address,url)=>{
    await clickTrade(address);
    await wxRow(address).locator('.ca-trade:enabled').first().waitFor();
    assert.deepEqual(await worker.evaluate(()=>wxOpened.splice(0)),[url]);
    assert.equal((await routes()).length,8,'wallet and unknown addresses are not tokens');
  };
  await opened(wallet,'https://gmgn.ai/eth/address/'+wallet);
  await home.waitForTimeout(500);
  await opened('0x'+'de'.repeat(20),'https://dexscreener.com/search?q=0x'+'de'.repeat(20));
  await home.bringToFront();
  await home.click('#wx985-open');cfg=await iframe(home,'settings');
  await cfg.uncheck('#remember');
  await cfg.click('#none');await save();
  assert.equal(await cfg.locator('#matches input').count(),0);
  await cfg.click('#close');
  await home.waitForSelector('.wx985-local-feed',{state:'detached'});
  assert.ok(await worker.evaluate(()=>stubs.at(-1).disconnected));
  assert.deepEqual(errors,[]);
  console.log('PASS: 985 WeChat token metadata, logo, market cap, per-tab Pump/FOMO, shared lookup, BSC/SOL navigation, copy isolation, multi-chain choice and unknown CA, Chinese locale, sender rules, CA filter + allowlist, mixed GMGN recycler, opt in, search, column, isolation, grouping, dedup, remount, toggle, pause, reconnect, long text, switch rooms, clear, deselect.');
 } finally {await ctx.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>{
 if(path.dirname(dir)===os.tmpdir()&&path.basename(dir).startsWith('wx985-check-'))fs.rmSync(dir,{recursive:true,force:true,maxRetries:2});
});
