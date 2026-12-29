// Offline full MV3 test: fixture tracker records, isolated profile, no accounts or network.
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const {chromium} = createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || 'playwright');
const ext=fileURLToPath(new URL('../',import.meta.url));
const ctx=await chromium.launchPersistentContext('',{headless:true,executablePath:chromium.executablePath(),
  args:['--disable-extensions-except='+ext,'--load-extension='+ext,'--host-resolver-rules=MAP * ~NOTFOUND']});
try {
  ctx.setDefaultTimeout(11000);
  const ca='0x834727eb96df5ad1e0957cce260bf470f4f287c0', sol='So11111111111111111111111111111111111111112';
  const gm='https://gmgn.ai', monitor='https://www.985monitor.xyz/';
  const worker=ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
  const requests=[];
  await ctx.route('**/*',r=>{
    if (r.request().url().startsWith('chrome-extension://')) return r.continue();
    if (!r.request().isNavigationRequest()) {
      if (r.request().url()==='https://img.gmgn.ai/tokens/example.png') {
        return r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><circle cx="16" cy="16" r="16" fill="orange"/></svg>'});
      }
      requests.push(r.request().url().split('?')[0]);return r.abort();
    }
    return r.fulfill({contentType:'text/html',body:'<!doctype html><html lang="zh-CN"><head><style>body{background:#0b0b0b;color:#faf6ef;font:14px/1.48 sans-serif}.card{background:#131312;border:1px solid #353532;margin:12px;padding:12px;border-radius:9px;width:258px}.card header{color:#a1a1aa;font-size:12px;margin-bottom:6px} .em-body{background:#212120;padding:7px;} .ca-trade-btn{padding:1px 6px;border:1px solid #25567b;background:#142539;color:#8acefc;border-radius:5px;text-decoration:none}</style></head><body><script>window.next={router:{push:async path=>{history.pushState({},"",path);return true}}}</script></body></html>'});
  });
  await worker.evaluate(async()=>{for(let i=0;i<80;i++){
    if ((await chrome.storage.local.get('gdhMonitorSyncBridgeV2')).gdhMonitorSyncBridgeV2) return;
    await new Promise(r=>setTimeout(r,50));
  }});
  await new Promise(r=>setTimeout(r,550));
  const main=ctx.pages()[0], trader=await ctx.newPage();
  await main.goto(monitor);
  await main.evaluate(()=>{
    document.body.innerHTML='<article class="card" data-source="twitter"><header>X · 推文</header><div class="body">今天 <mark class="token-symbol-highlight">$INTERA</mark> 上线，Intera Network 发布了公告。</div></article>'+
      '<article class="card" data-source="tg"><header>TG · 频道消息</header><div class="body">Intera Network 的最新进展</div><div class="em-body">今天小企鹅又出现了</div></article>'+
      '<article class="card"><header>微信 · 群消息</header><div class="wechat-text">朋友们在讨论 INTERA</div></article>'+
      '<article class="card" id="neg"><div class="body">INTERACTIVE @INTERA #intera https://example.com/intera <a href="https://example.com">INTERA</a></div></article>';
    document.addEventListener('click',e=>{if(e.target.dataset.ca)window.copied=e.target.dataset.ca},true);
  });
  // No GMGN tab needed. The highest cap arrives last and still makes the cut.
  const send985=rows=>main.evaluate(rows=>document.dispatchEvent(
    new CustomEvent('gdh-985-mention-trades',{detail:JSON.stringify(rows)})),rows);
  const observed=Date.now()-1500;
  const base={chain:'bsc',symbol:'CHIP',name:'大股东',side:'buy',source:'pump',at:observed};
  const series=Array.from({length:14},(_,i)=>({...base,mc:i*1000,tx:'trade'+i,address:'0x'+(10+i).toString(16).padStart(40,'0')}));
  await main.evaluate(()=>{
    const test=document.createElement('article');
    test.className='card';test.id='solo';
    test.innerHTML='<div class="em-body">大股东</div><div class="body">$CHIP</div>';
    document.body.prepend(test);
  });
  await send985(series);
  await main.waitForFunction(()=>document.querySelectorAll('#solo .gdh-track-entry').length===24);
  assert.deepEqual(await main.locator('#solo .em-body + .gdh-track-links .gdh-coin-mc').allTextContents(),
    Array.from({length:12},(_,i)=>'MC $'+(13-i)+'K'));
  await send985([{...series[0],source:'fomo',action:'open',at:observed+1,mc:50300},
    {...series[0],source:'fomo',action:'open',at:observed+1,mc:50300},
    {...series[0],source:'fomo',side:'sell',tx:'out',at:observed+2}]);
  await main.waitForFunction(()=>document.querySelector('#solo .gdh-coin-moves')?.textContent==='回看 1h建仓 1卖出 1');
  assert.equal(await main.locator('#solo .gdh-coin-mc').first().textContent(),'MC $50.3K');
  // A token never seen live must map to an already visible post when the window grows.
  await main.evaluate(()=>{
    const test=document.createElement('article');
    test.id='archive-only'; test.className='card';
    test.innerHTML='<div class="body">$ARCHIVEONLY</div>';
    document.body.prepend(test);
    document.addEventListener('gdh-985-mention-start',function history({detail:minutes}){
      if (!test.isConnected) return document.removeEventListener('gdh-985-mention-start',history);
      const at=Date.now()-7200000;
      const item={chain:'bsc',address:'0x'+'9'.repeat(40),symbol:'ARCHIVEONLY',name:'Archive',mc:16500,at,fills:[['b1.2',at,0]]};
      const send=(m)=>document.dispatchEvent(new CustomEvent('gdh-985-mention-history',{detail:JSON.stringify({minutes:m,rows:[item,item]})}));
      send(minutes); send(1440); // ignore a late response for another window
    });
  });
  const picker=main.locator('#solo .gdh-ca-window select').first();
  assert.equal(await picker.inputValue(),'60');
  await picker.press('Home');
  await main.waitForFunction(()=>document.querySelector('#solo .gdh-coin-moves')?.textContent==='回看 5m建仓 1卖出 1');
  assert.equal(await worker.evaluate(async()=>(await chrome.storage.local.get('trackedCaMinutes')).trackedCaMinutes),5);
  await main.waitForFunction(()=>{
    const elements=document.querySelectorAll('#solo .gdh-ca-window select');
    return elements.length===24 && [...elements].every(x=>x.value==='5');
  });
  const popup=await ctx.newPage();
  await popup.goto(new URL('popup.html',worker.url()).href);
  const setting=popup.locator('#tracked-ca-minutes');
  await popup.waitForFunction(()=>document.querySelector('#tracked-ca-minutes')?.value==='5');
  await setting.selectOption('1440');
  await popup.click('#save');
  await popup.waitForFunction(async()=>(await chrome.storage.local.get('trackedCaMinutes')).trackedCaMinutes===1440);
  await popup.reload();
  await popup.waitForFunction(()=>document.querySelector('#tracked-ca-minutes')?.value==='1440');
  await worker.evaluate(()=>chrome.storage.local.set({trackedCaMinutes:180}));
  await popup.waitForFunction(()=>document.querySelector('#tracked-ca-minutes').value==='180');
  await popup.close();
  await main.bringToFront();
  await main.waitForFunction(()=>document.querySelector('#solo .gdh-ca-window select')?.value==='180');
  await main.waitForFunction(()=>document.querySelector('#archive-only .gdh-coin-moves')?.textContent==='回看 3h建仓 1');
  await send985([{...series[0],source:'fomo',side:'sell',tx:'earlier',at:Date.now()-7200000,mc:0}]);
  await main.waitForFunction(()=>document.querySelector('#solo .gdh-coin-moves')?.textContent==='回看 3h建仓 1卖出 2');
  await worker.evaluate(()=>chrome.storage.local.remove('trackedCaMinutes'));
  await main.waitForFunction(()=>!document.querySelector('#archive-only .gdh-track-entry'));
  await main.evaluate(()=>document.querySelector('#archive-only').remove());
  await main.waitForFunction(()=>document.querySelector('#solo .gdh-coin-moves')?.textContent==='回看 1h建仓 1卖出 1');
  await main.evaluate(()=>{document.querySelector('#solo').remove();document.dispatchEvent(new Event('gdh-985-mention-reset'));});
  // CA-only posts use the tracked contract, not its symbol or a remote lookup.
  const exact=main.locator('#exact');
  const direct=async(address,href,extra='')=>main.evaluate(({address,href,extra})=>{
    let card=document.querySelector('#exact');
    if(!card){card=document.createElement('article');card.className='card';card.id='exact';document.body.prepend(card);}
    card.innerHTML='<div class="em-body">'+extra+'<mark class="token-ca-highlight">'+address+'</mark>'+
      '<a class="ca-trade-btn" data-ca="'+address+'" href="'+href+'">交易</a></div>';
  },{address,href,extra});
  const bsc='0x'+'a'.repeat(40),mixed='0x'+'Aa'.repeat(20);
  await direct(mixed,'https://dexscreener.com/search?q='+mixed);
  const only={...base,address:bsc,tx:'inline',mc:7900,symbol:'我们',name:'特别测试',logo:'https://img.gmgn.ai/tokens/example.png'};
  await send985([only]);
  await main.waitForFunction(()=>document.querySelector('#exact .gdh-coin-icon img')?.naturalWidth>0);
  assert.equal(await exact.locator('.gdh-ca-name').textContent(),'特别测试');
  assert.equal(await exact.locator('b').textContent(),'$我们');
  assert.equal(await exact.locator('.gdh-coin-mc').textContent(),'MC $7.9K');
  assert.equal(await exact.locator('a').count(),1);
  await send985([{...only,chain:'base',source:'fomo',symbol:'OTHER',tx:'cross',mc:25000}]);
  await main.waitForFunction(()=>document.querySelectorAll('#exact .gdh-ca-info').length===2);
  assert.deepEqual(await exact.locator('.gdh-coin-mc').allTextContents(),['MC $25K','MC $7.9K']);
  await exact.locator('a').evaluate((a,url)=>{a.href=url},gm+'/bsc/token/'+mixed);
  await main.waitForFunction(()=>document.querySelectorAll('#exact .gdh-ca-info').length===1);
  assert.equal(await exact.locator('b').textContent(),'$我们');
  await exact.locator('mark').evaluate(m=>m.insertAdjacentHTML('afterend','<span class="ca-token-meta">旧标签</span>'));
  await main.waitForFunction(()=>!document.querySelector('#exact .ca-token-meta').offsetWidth);
  await send985([{...only,source:'fomo',at:Date.now(),mc:55500}]);
  await main.waitForFunction(()=>document.querySelector('#exact .gdh-coin-mc')?.innerText==='MC $55.5K');
  await exact.locator('a').evaluate((a,url)=>{a.href=url},gm+'/bsc/address/'+mixed);
  await main.waitForFunction(()=>!document.querySelector('#exact .gdh-ca-info'));
  assert.ok(await exact.locator('.ca-token-meta').isVisible());
  await send985([{...only,chain:'sol',address:sol,tx:'mint',symbol:'SOLTEST',name:'Only Sol',mc:0,logo:''}]);
  await direct(sol,gm+'/sol/token/'+sol,'$SOLTEST ');
  await main.waitForFunction(()=>document.querySelector('#exact .gdh-ca-info b')?.innerText==='$SOLTEST');
  assert.equal(await exact.locator('a').count(),1);
  assert.equal(await exact.locator('.gdh-coin-mc').textContent(),'MC —');
  const wrong=sol.replace('So','so');
  await direct(wrong,gm+'/sol/token/'+wrong);
  await main.waitForFunction(()=>!document.querySelector('#exact .gdh-ca-info'));
  await main.evaluate(()=>{document.querySelector('#exact').remove();document.dispatchEvent(new Event('gdh-985-mention-reset'));});
  // A common word is not an implicit cashtag for every small token with that name.
  const word=(n,symbol,mc,at=observed)=>({...base,tx:'word'+n,address:'0x'+n.toString(16).padStart(40,'0'),
    symbol,name:symbol,at,mc});
  const small=word(111,'我们',4700), unknown=word(112,'我们',0), large=word(113,'我们',1000000);
  await main.evaluate(()=>{
    const test=document.createElement('article');
    test.className='card';test.dataset.source='twitter';test.id='words';
    test.innerHTML='<div class="em-body">暗物质构成了宇宙中的大部分物质，但我们不知道它是什么。</div>'+
      '<div class="body">$我们</div><div class="wechat-text">WE 我們 现在 这个 THE</div>'+
      '<div class="body dc-bilingual"><span class="dc-original">我们认为</span><button class="dc-translate">原文</button></div>'+
      '<div class="card-text">我们的小企鹅</div>';
    test.querySelector('button').onclick=()=>test.querySelector('.dc-bilingual').classList.add('dc-show-original');
    document.body.prepend(test);
  });
  await send985([small,unknown,word(114,'WE',1500),word(115,'我們',8000),
    word(116,'现在',999999),word(117,'这个',0),word(118,'THE',2000),word(119,'我们的小企鹅',8000)]);
  const implicit=main.locator('#words .em-body + .gdh-track-links a');
  const explicit=main.locator('#words .body:not(.dc-bilingual) + .gdh-track-links a');
  await main.waitForFunction(()=>document.querySelectorAll('#words .body:not(.dc-bilingual) + .gdh-track-links a').length===2);
  assert.equal(await implicit.count(),0,'low/unknown MC must not match ordinary 我们');
  assert.equal(await main.locator('#words .wechat-text + .gdh-track-links').count(),0);
  assert.equal(await main.locator('#words .dc-show-original').count(),0);
  assert.equal(await main.locator('#words .card-text + .gdh-track-links a').count(),1);
  await send985([large]);
  await main.waitForFunction(()=>document.querySelectorAll('#words .body:not(.dc-bilingual) + .gdh-track-links a').length===3);
  assert.equal(await implicit.count(),1);
  assert.equal(await implicit.getAttribute('href'),gm+'/bsc/token/'+large.address);
  assert.equal(await main.locator('#words .dc-show-original').count(),1);
  await send985([{...large,at:observed+1,tx:'lower',mc:999999}]);
  await main.waitForFunction(()=>!document.querySelector('#words .em-body + .gdh-track-links'));
  assert.equal(await explicit.count(),3);
  await main.evaluate(()=>{document.querySelector('#words').remove();document.dispatchEvent(new Event('gdh-985-mention-reset'));});
  await trader.goto(gm+'/follow');
  const stamp=await trader.evaluate(()=>performance.timeOrigin);
  const inject=async (chain,address,symbol,name)=>trader.evaluate(({chain,address,symbol,name})=>{
    const row=document.createElement('div');
    row.setAttribute('data-sentry-component','TrackerListItem');
    row.innerText=symbol;
    row.__reactFiber$fixture={memoizedProps:{record:{base_name:name,base_symbol:symbol,base_address:address,
      chain,side:'buy',maker:'fixture-maker',timestamp:Math.floor(Date.now()/1000)}}};
    document.body.append(row);
  },{chain,address,symbol,name});
  await inject('robinhood',ca,'INTERA','Intera Network');
  await inject('sol',sol,'PINGU','小企鹅');
  await trader.waitForSelector('[data-gdh-track-name="小企鹅"]');
  await main.bringToFront();
  await main.waitForFunction(()=>document.querySelectorAll('.gdh-track-links a').length===4);
  assert.equal(await main.locator('#neg .gdh-track-links').count(),0);
  assert.equal(await main.locator('.em-body + .gdh-track-links a').getAttribute('href'),gm+'/sol/token/'+sol);
  assert.equal(await main.locator('.card').first().locator('.gdh-track-links a').count(),1);
  assert.ok(await main.evaluate(()=>[...document.querySelectorAll('.gdh-track-links')].every(r=>r.scrollWidth<=r.clientWidth+1)));
  await main.waitForFunction(()=>document.querySelectorAll('.gdh-coin-moves .gdh-buy').length===4);
  const items=await worker.evaluate(async()=>(await chrome.storage.session.get('gdhTrackedTokensV1:regular'))['gdhTrackedTokensV1:regular']);
  assert.equal(items.length,2);
  for(const item of items)assert.deepEqual(Object.keys(item).sort(),['address','aliases','at','chain','counts','fills','logo','mc','mcAt','name','symbol','until','validTo']);
  assert.ok(!JSON.stringify(items).includes('fixture-maker'));
  assert.deepEqual(items.find(i=>i.address===ca).counts,[0,0,0,0,1,0]);
  const testCards = await main.evaluate(()=>{
    const mk=(id,source,quote,text)=>{
      const card=document.createElement('article');
      card.className='card dc-card';
      card.id=id; card.dataset.source=source; card.dataset.eventKey=id;
      const btn='<button class="dc-translate">原文</button>';
      const content='<span class="dc-original">'+text+'</span><div class="translation">一条译文</div>';
      card.innerHTML='<header class="dc-head">Vlad Tenev <span class="dc-end">'+(quote?'':btn)+'</span></header>'+
        (quote?'<div class="embed"><div class="em-handle">'+btn+'</div><div class="em-body dc-bilingual">'+content+'</div></div>':'<div class="body dc-bilingual">'+content+'</div>');
      const toggle=card.querySelector('button');
      toggle.onclick=()=>{toggle.textContent=card.querySelector('.dc-bilingual').classList.toggle('dc-show-original')?'译文':'原文'};
      document.body.append(card);return id;
    };
    return [mk('reply','twitter',true,'This is an INTERA update.'),mk('self','twitter',false,'$INTERA launches'),
      mk('tg','tg',false,'$INTERA launches'),mk('miss','twitter',false,'No match.')];
  });
  await main.evaluate(()=>document.querySelector('#reply').scrollIntoView({block:'start'}));
  await main.waitForFunction(()=>document.querySelectorAll('.dc-show-original').length===2);
  for (const id of testCards) assert.equal(await main.locator('#'+id+' .dc-show-original').count(),['reply','self'].includes(id)?1:0);
  await main.locator('#reply .dc-translate').click();
  await trader.bringToFront();
  await trader.evaluate(({ca})=>{
    const insert=(maker,side,flag,delay,tx_hash)=>{
      const row=document.createElement('div');row.setAttribute('data-sentry-component','TrackerListItem');
      row.__reactFiber$fixture={memoizedProps:{record:{chain:'robinhood',maker,side,is_open_or_close:flag,tx_hash,
        base_symbol:'INTERA',base_name:'Intera Network',base_address:ca,base_logo:'https://img.gmgn.ai/tokens/example.png',
        price_usd:0.000253,base_total_supply:1000000000,timestamp:Math.floor(Date.now()/1000)-delay}}};
      document.body.append(row);
    };
    insert('second','buy',1,30,'0x'+'d'.repeat(64));insert('second','buy',0,15);
    insert('third','sell',1,5);insert('fourth','buy',1,60);insert('old','buy',1,4000);
    insert('fourth','buy',1,60);
    document.dispatchEvent(new Event('gdh-track-request'));
  },{ca});
  const metrics=main.locator('#reply .gdh-coin-moves');
  await main.waitForFunction(()=>document.querySelector('#reply .gdh-coin-moves')?.textContent.includes('清仓 1'));
  assert.equal(await metrics.textContent(),'回看 1h建仓 2加仓 1清仓 1买入 1');
  const duplicate={chain:'robinhood',address:ca,symbol:'INTERA',name:'OnlyOnPump',side:'buy',source:'pump',
    at:Date.now()-30000,tx:'0x'+'D'.repeat(64)};
  await send985([duplicate,{...duplicate,source:'fomo'},{...duplicate,source:'fomo',tx:'2',side:'sell',action:'reduce'}]);
  await main.waitForFunction(()=>document.querySelector('#reply .gdh-coin-moves')?.textContent.includes('减仓 1'));
  assert.equal(await metrics.textContent(),'回看 1h建仓 2加仓 1减仓 1清仓 1买入 1');
  assert.equal(await main.locator('#reply .gdh-track-entry').count(),1);
  assert.equal(await main.locator('#reply .gdh-coin-mc').innerText(),'MC $253K');
  await main.bringToFront();
  await main.waitForFunction(()=>document.querySelector('#reply .gdh-coin-icon img')?.naturalWidth>0);
  assert.equal(await main.locator('#reply .gdh-coin-icon img').getAttribute('referrerpolicy'),'no-referrer');
  assert.equal(await main.locator('#reply .dc-show-original').count(),0);
  assert.ok(await main.locator('#reply .gdh-track-entry').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
  await direct(ca,gm+'/robinhood/token/'+ca);
  await exact.scrollIntoViewIfNeeded();
  await main.waitForFunction(()=>document.querySelector('#exact .gdh-ca-info .gdh-coin-mc')?.textContent==='MC $253K');
  assert.equal(await exact.locator('.gdh-ca-name').textContent(),'Intera Network');
  assert.equal(await exact.locator('.gdh-coin-icon img').count(),1);
  await exact.evaluate(e=>e.remove());
  await main.locator('#reply').scrollIntoViewIfNeeded();
  // A full re-render must not undo a manual translation choice.
  await main.evaluate(()=>{
    const old=document.querySelector('#reply'),card=old.cloneNode(true);
    card.querySelector('.gdh-track-links').remove();
    card.querySelector('.dc-translate').onclick=()=>card.querySelector('.em-body').classList.toggle('dc-show-original');
    old.replaceWith(card);
  });
  await main.waitForFunction(()=>document.querySelector('#reply .gdh-track-entry'));
  assert.equal(await main.locator('#reply .dc-show-original').count(),0);
  await main.locator('#reply .dc-translate').click();
  assert.equal(await main.locator('#reply .dc-show-original').count(),1);
  await main.evaluate(()=>{
    const pin=document.querySelector('#miss');
    pin.innerHTML='<header class="dc-head"><span class="dc-end"><button class="dc-translate">原文</button></span></header><div class="event-spotlight-pin"><div class="event-spotlight-value">INTERA</div></div>';
    pin.scrollIntoView({block:'center'});
    pin.querySelector('.dc-translate').onclick=()=>pin.querySelector('.event-spotlight-value').classList.toggle('dc-show-original');
  });
  await main.waitForFunction(()=>document.querySelector('#miss .gdh-track-entry'));
  await main.evaluate(()=>{
    const box=document.querySelector('#miss .event-spotlight-value');
    box.classList.add('dc-bilingual');
    box.innerHTML='<span class="dc-original">INTERA</span><div class="translation">译名</div>';
  });
  await main.waitForFunction(()=>document.querySelector('#miss .dc-show-original'));
  assert.equal(await main.locator('#miss .gdh-track-entry').count(),1);
  await main.evaluate(()=>{for(const id of ['reply','self','tg','miss'])document.getElementById(id).remove()});
  if(process.env.TRACK_PREVIEW)await main.screenshot({path:process.env.TRACK_PREVIEW,clip:{x:12,y:6,width:300,height:465}});
  await main.evaluate(()=>{
    const el=document.querySelector('.card:first-child .body');
    el.classList.add('dc-bilingual');
    el.innerHTML='<span class="dc-original">$INTERA launches</span><div class="translation">Intera Network 上线</div>';
  });
  await main.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const firstCard=main.locator('.card').first();
  assert.equal(await firstCard.locator('.gdh-track-links a').count(),1);
  assert.equal(await firstCard.locator('.body + .gdh-track-links button').getAttribute('data-ca'),ca);
  await main.evaluate(()=>{ document.querySelector('.card:first-child .body').classList.add('dc-show-original'); });
  assert.equal(await firstCard.locator('.gdh-track-links a').count(),1);
  await main.locator('.gdh-track-links button').first().click();
  assert.equal(await main.evaluate(()=>window.copied),ca);
  await main.locator('.gdh-track-links a').first().click();
  await trader.waitForURL(gm+'/robinhood/token/'+ca);
  assert.equal(await trader.evaluate(()=>performance.timeOrigin),stamp);
  assert.equal(ctx.pages().length,2);
  await inject('base','0x'+'f'.repeat(40),'INTERA','Another Intera');
  await trader.waitForSelector('[data-gdh-track-name="Another Intera"]');
  await main.bringToFront();
  await main.waitForFunction(()=>document.querySelectorAll('.card:first-child .gdh-track-links a').length===2);
  assert.equal(await main.locator('.card[data-source=tg] .body + .gdh-track-links a').count(),1);
  // Full native recycler data must work even if the target row is not mounted.
  await trader.evaluate(()=>{
    const table=document.createElement('div');
    table.className='g-table-recycler-scroll';
    const record={chain:'eth',base_token:{address:'0x'+'d'.repeat(40),symbol:'GHOST',name:'Hidden Gem'},
      side:'sell',maker:'fixture',timestamp:Math.floor(Date.now()/1000)};
    const invalid={...record,base_token:{address:'invalid',symbol:'GHOST'}};
    const data=[record,invalid];
    table.__reactFiber$fixture={type:{render(){}},memoizedProps:{'data-sentry-component':'TrackerList',
      data,itemHeight:45,renderItem(){},itemKey(){}}};
    document.body.appendChild(table);
    document.dispatchEvent(new Event('gdh-track-request'));
  });
  await main.evaluate(()=>{ document.querySelector('.wechat-text').firstChild.data='今天 $GHOST 出现了，Hidden Gem。'; });
  const ghost=main.locator('.wechat-text + .gdh-track-links a');
  await main.waitForFunction(()=>document.querySelector('.wechat-text + .gdh-track-links a')?.href.endsWith('/eth/token/0x'+'d'.repeat(40)));
  assert.equal(await ghost.count(),1);
  assert.equal(await ghost.getAttribute('href'),gm+'/eth/token/0x'+'d'.repeat(40));
  await main.evaluate(()=>{ document.querySelector('.wechat-text').firstChild.data='无关信息'; });
  await main.waitForFunction(()=>!document.querySelector('.wechat-text + .gdh-track-links'));
  await worker.evaluate(()=>chrome.storage.local.set({enabled:false}));
  await main.waitForFunction(()=>!document.querySelector('.gdh-track-links'));
  assert.ok((await main.locator('.body').first().innerText()).includes('$INTERA'));
  assert.ok(!requests.some(url=>url.includes('/search_v3')));
  console.log('PASS native GMGN trade → local token projection → X, TG, quote, WeChat; exact name, $ticker, duplicates, ambiguous contracts, copy, same-tab route and cleanup');
} finally {await ctx.close();}
