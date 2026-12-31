/* One published XXYY card layout for real GMGN rows and Better GMGN native-feed
   slots. Presentation is a sibling, never a child of either plugin's React tree. */
(() => {
  const native='a[data-sentry-component="TrackerListItem"]',feed='[data-gdh-native-feed-key] > .gdh-fomofeed:not(.is-table)';
  const tid=k=>'[data-testid="follow-tracking-row-'+k+'"]', txt=n=>(n?.textContent||'').trim();
  const fmt=new Intl.DateTimeFormat('sv-SE',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
  const cards=new WeakMap(),frames=new WeakMap();const set=(n,k,v)=>{if(n.getAttribute(k)!==v)n.setAttribute(k,v);};
  function date(ts){if(!/^\d{10}(?:\d{3})?$/.test(ts||''))return '';return fmt.format(Number(ts)*(ts.length===10?1000:1));}
  function setText(n,s){
    if(n.textContent===s)return;
    // Keep the text node: replacing it wakes other extensions watching the recycler.
    if(s&&n.firstChild?.nodeType===3)n.firstChild.data=s;else n.textContent=s;
  }
  function icon(canvas,img,fallback){
    // Use the existing image (and its own fallback URL); no second remote request.
    let src=img?.complete&&img.naturalWidth?img.currentSrc||img.src:'';
    if(frames.get(canvas)!==src){
      const ctx=canvas.getContext('2d');
      ctx?.clearRect(0,0,32,32);
      if(src&&ctx)try{ctx.drawImage(img,0,0,32,32);}catch{src='';}
      if(!ctx)src='';
      frames.set(canvas,src);
    }
    setText(canvas.nextElementSibling,src?'':Array.from(fallback||'·')[0]);
    if(canvas.hidden!==!src)canvas.hidden=!src;
  }
  const template=document.createElement('template');template.innerHTML=`
    <div class="monitor-item">
      <div class="time"><time></time><span class="ago"></span></div>
      <div class="wallet-pnl-wrap"><span class="wallet-avatar"><canvas width="32" height="32"></canvas><i></i></span><button type="button" class="btn-text btn-wallet">[ <b></b> ]</button><button type="button" class="star" hidden></button><span class="pnl"></span></div>
      <dl class="row"><dt><i class="dot"></i><span class="status-text"></span></dt><dd><em class="amount"></em><span class="btn-token"><span class="pic"><canvas width="32" height="32"></canvas><i></i></span><em></em></span></dd></dl>
      <div class="flex-wrap"><dl><dt class="cap-label"></dt><dd class="cap"></dd></dl><span class="relation"></span></div>
    </div><button type="button" class="xxw-details" aria-expanded="false">···</button>`;
  function closeDetail(slot,v){slot.removeAttribute('data-gdh-xxw-open');set(v.querySelector('.xxw-details'),'aria-expanded','false');}
  function rowKey(slot,src,isFeed){
    return slot.dataset.recyclerKey+'|'+(isFeed?src.dataset.gdhFomoKey:
      [src.dataset.gdhTrackTx,src.getAttribute('href'),src.dataset.gdhTrackMaker,src.dataset.gdhTrackChain,src.dataset.gdhTrackAddr].join('|'));
  }
  function paintOrigin(badge,src){
    const hint=src.dataset.gdhFeedSource?.toLowerCase();
    const legacy=hint!=='pump'&&hint!=='fomo'?src.querySelector('.gdh-fomofeed__src'):null;
    const pump=hint==='pump'||(hint!=='fomo'&&(src.classList.contains('is-pump')||/^pump$/i.test(txt(legacy)||legacy?.getAttribute('aria-label')||legacy?.title||'')));
    set(badge,'data-gdh-xxw-origin',pump?'pump':'fomo');
    set(badge,'aria-label',pump?'Pump':'FOMO');
  }
  function mount(slot,src,isFeed){
    const v=document.createElement('div');v.setAttribute('data-gdh-xxw-view','');v.append(template.content.cloneNode(true));slot.append(v);
    const refs={};for(const sel of ['time','.ago','.btn-wallet b','.star','.pnl','.status-text','.amount','.btn-token em','.cap-label','.cap','.relation','.wallet-avatar canvas','.pic canvas','.xxw-details'])refs[sel]=v.querySelector(sel);
    if(isFeed){
      const badge=document.createElement('span');
      badge.className='gdh-fomofeed__src';badge.setAttribute('role','img');
      v.querySelector('.flex-wrap').append(badge);refs.origin=badge;
    }
    // The panel watches successful loads. A failed src swap may not mutate the
    // row at all, and must not leave the previous trade's pixels behind.
    const onError=e=>{
      if(e.target===s.logo)icon(refs['.pic canvas'],null,txt(refs['.btn-token em']));
      if(e.target===s.avatar)icon(refs['.wallet-avatar canvas'],null,txt(refs['.btn-wallet b']));
    };
    slot.addEventListener('error',onError,true);
    // Do not act on a different wallet between a recycler update and the next paint.
    refs['.star'].addEventListener('pointerdown',e=>e.stopPropagation());
    refs['.star'].addEventListener('click',e=>{
      e.preventDefault();e.stopPropagation();
      if(!e.isTrusted||!slot.contains(src)||s.key!==rowKey(slot,src,isFeed))return;
      const favorite=src.querySelector('.gdh-star-button');
      if(favorite&&favorite.dataset.gdhStarAddr===s.starAddr)favorite.click();
    });
    const b=refs['.xxw-details'];
    const showDetails=()=>{slot.setAttribute('data-gdh-xxw-open','');set(b,'aria-expanded','true');};
    b.addEventListener('pointerdown',e=>e.stopPropagation());
    b.addEventListener('click',e=>{
      e.stopPropagation();e.preventDefault();
      if(!e.isTrusted)return;
      if(slot.hasAttribute('data-gdh-xxw-open'))return closeDetail(slot,v);
      if(!isFeed&&src.querySelector('.gdh-pair-trigger')&&globalThis.gdhShowWalletTokenMenu){
        const key=s.key;
        globalThis.gdhShowWalletTokenMenu(src,b,{
          isCurrent:()=>cards.get(slot)===s&&slot.contains(src)&&rowKey(slot,src,isFeed)===key,
          showDetails
        });
      }else showDetails();
    });
    v.addEventListener('keydown',e=>{if(e.key==='Escape'){closeDetail(slot,v);b.focus();}});
    const who=v.querySelector('.btn-wallet');who.addEventListener('click',e=>{
      if(!e.isTrusted)return;e.preventDefault();e.stopPropagation();
      const a=src.querySelector('[data-testid="follow-tracking-row-maker"] a[href*="/address/"]');
      if(a&&new URL(a.href,location.href).origin===location.origin){a.click();return;}
      if(src.matches('.gdh-fomofeed'))src.querySelector('.gdh-fomofeed__name')?.click();
    });
    const s={v,refs,src,onError,key:''};cards.set(slot,s);return s;
  }
  function reset(slot){
    const state=cards.get(slot);
    if(state)slot.removeEventListener('error',state.onError,true);
    slot.querySelector(':scope > [data-gdh-xxw-view]')?.remove();
    for(const n of slot.querySelectorAll('[data-gdh-xxw-source]'))n.removeAttribute('data-gdh-xxw-source');
    slot.removeAttribute('data-gdh-xxw-slot');slot.removeAttribute('data-gdh-xxw-open');cards.delete(slot);
  }
  function fill(slot,src,isFeed,zh){
    let state=cards.get(slot);if(!state||state.src!==src||!state.v.isConnected){reset(slot);state=mount(slot,src,isFeed);}
    const {v,refs:r}=state, key=rowKey(slot,src,isFeed);
    if(state.key!==key){closeDetail(slot,v);state.key=key;}
    set(slot,'data-gdh-xxw-slot',isFeed?'feed':'native');set(src,'data-gdh-xxw-source','');
    const maker=isFeed?src.querySelector('.gdh-fomofeed__name'):src.querySelector(tid('maker'));
    const name=isFeed?txt(maker):txt(maker?.querySelector('a[href*="/address/"]'))||src.dataset.gdhTrackNick||txt(maker);
    const symBox=src.querySelector(tid('symbol')), symbol=isFeed?txt(src.querySelector('.gdh-fomofeed__sym')):txt(symBox?.querySelector(':scope > span.whitespace-nowrap'))||src.dataset.gdhTrackSymbol||'';
    const dir=isFeed?(src.classList.contains('is-buy')?'buy':src.classList.contains('is-sell')?'sell':''):src.dataset.gdhTrackSide||src.dataset.gdhXxyyDirection||'';
    const action=txt(src.querySelector(isFeed?'.gdh-fomofeed__tag':tid('side')));
    const burst=!isFeed&&src.dataset.gdhBurstLabel;
    const tradeside=burst?(dir==='buy'?(zh?'买入':'Buy'):(zh?'卖出':'Sell')):/^(建仓|加仓)$/.test(action)?'买入 ('+action+')':/^(清仓|减仓)$/.test(action)?'卖出 ('+action+')':action;
    const a=src.querySelector(tid('amount'));let amount=isFeed?txt(src.querySelector('.gdh-fomofeed__usd')):txt(a);
    const u=a?.querySelector('[data-sentry-component]')?.dataset.sentryComponent, unit=({IconBnbBall:'BNB',IconSolBall:'SOL',IconEthBall:'ETH'})[u];
    if(unit&&amount&&!/[a-z]{2,}|\$/i.test(amount))amount+=' '+unit;
    if(burst)amount=burst;
    const time=isFeed?src.querySelector('.gdh-fomofeed__time'):src.querySelector(':scope > div:has('+tid('maker')+') > :last-child');
    // Do not copy the hidden native action button into the visible relative time.
    const timeText=time?.querySelector('.gdh-pair-trigger')
      ? Array.from(time.childNodes,n=>n.matches?.('.gdh-pair-trigger')?'':n.textContent).join('').trim()
      : txt(time);
    const rel=/^(?:\d+[smhdw]|\d+\s*(?:秒|分|小时|天|分钟)(?:前)?|刚刚|now)(?:\s*(?:前|ago))?$/i.test(timeText)?timeText:'';
    const m=isFeed?src.querySelector('.gdh-fomofeed__mc'):src.querySelector(':scope > div:has('+tid('symbol')+') > :last-child');
    const cap=txt(m).match(/(?:\bMC|市值|Market cap)\s*[:：]?\s*([\$¥€]?[\d.,]+\s*[KMBT万亿]?)/i)?.[1]||'—';
    const role=txt(src.querySelector('.gdh-token-relation'));
    if(isFeed)paintOrigin(r.origin,src);
    const favorite=src.querySelector('.gdh-star-button'),perf=txt(src.querySelector(tid('pnl')));
    const who=v.querySelector('.btn-wallet'),disabled=!(isFeed||maker?.querySelector('a[href*="/address/"]'));
    if(who.disabled!==disabled)who.disabled=disabled;
    const star=r['.star'],starred=!!favorite?.classList.contains('is-starred');
    state.starAddr=favorite?.dataset.gdhStarAddr;
    if(star.hidden!==!favorite)star.hidden=!favorite;
    set(star,'aria-pressed',String(starred));
    set(star,'aria-label',favorite?.getAttribute('aria-label')||favorite?.title||'');
    set(star,'title',favorite?.title||'');
    star.classList.toggle('gdh-rainbow-text',!!favorite?.classList.contains('gdh-rainbow-text'));
    const color=favorite?.style.color||'';if(r['.star'].style.color!==color)r['.star'].style.color=color;
    const fields={'.star':favorite?(starred?'★':'☆'):'','.pnl':/^[+−-]?[\d.,]+%$/.test(perf)?perf:'','time':date(isFeed?src.dataset.gdhStrategyTs:src.dataset.gdhTrackTs),'.ago':rel||(!isFeed&&timeText.length<12?timeText:''),'.btn-wallet b':name||'—','.status-text':tradeside||'—','.amount':amount||'—','.btn-token em':symbol||'—','.cap-label':zh?'市值:':'MC:','.cap':cap,'.relation':role};
    for(const [i,s] of Object.entries(fields))setText(r[i],s);
    const details=r['.xxw-details'],hasPair=!isFeed&&!!src.querySelector('.gdh-pair-trigger');
    const title=hasPair?(zh?'交易明细 · 屏蔽 · 此人规则':'Trade details · Mute · Wallet rules'):(zh?'原卡详情 · 助手操作':'Original card · Helper actions');
    set(v,'data-side',dir);set(details,'aria-label',title);set(details,'title',title);
    if(hasPair)set(details,'aria-haspopup','dialog');else details.removeAttribute('aria-haspopup');
    set(r['.btn-wallet b'],'title',name);
    state.avatar=isFeed?src.querySelector('.gdh-fomofeed__av img'):maker?.querySelector('img');
    state.logo=isFeed?src.querySelector('img.gdh-fomofeed__logo,.gdh-fomofeed__logo img'):symBox?.querySelector('img');
    icon(r['.wallet-avatar canvas'],state.avatar,name);
    icon(r['.pic canvas'],state.logo,symbol);
  }
  function header(p,on,zh){
    if(!on){
      p.querySelector('[data-gdh-xxw-tools]')?.remove();
      p.removeAttribute('data-gdh-xxw-panel');p.removeAttribute('data-gdh-xxw-tools-open');return;
    }
    const h=p.querySelector('[data-sentry-component="FloatWindowHeader"] > :first-child');if(!h)return;
    let b=h.querySelector(':scope > [data-gdh-xxw-tools]');
    set(p,'data-gdh-xxw-panel',zh?'钱包监控':'Wallet monitor');
    if(!b){b=document.createElement('button');b.type='button';b.textContent='···';b.setAttribute('data-gdh-xxw-tools','');b.addEventListener('click',e=>{e.stopPropagation();const open=p.toggleAttribute('data-gdh-xxw-tools-open');set(b,'aria-expanded',String(open));});h.insertBefore(b,h.lastElementChild);}
    set(b,'aria-expanded',String(p.hasAttribute('data-gdh-xxw-tools-open')));set(b,'aria-label',zh?'更多 GMGN 与助手工具':'More GMGN and helper tools');set(b,'title',b.getAttribute('aria-label'));
  }
  function updateSlot(slot,zh){
    // Both supported producers use the same verified 64.5px native slot.
    const a=slot.querySelector(':scope > '+native),f=slot.querySelector(':scope > '+feed);
    const good=slot.hasAttribute('data-recycler-key')&&Math.abs(parseFloat(slot.style.height)-64.5)<.1&&(a?.classList.contains('h-[64.5px]')||(f&&!f.querySelector('.gdh-fomofeed__thesis')&&f.matches('.is-buy,.is-sell')));
    if(good)fill(slot,a||f,!a,zh);
    else if(cards.has(slot))reset(slot);
  }
  globalThis.xxWalletPaint=(p,on,dirty)=>{
    if(!on){
      for(const s of p.querySelectorAll('[data-gdh-xxw-slot]'))reset(s);
      for(const port of p.querySelectorAll('[data-gdh-xxw-port],[data-gdh-xxw-legacy]')){
        port.removeAttribute('data-gdh-xxw-port');port.removeAttribute('data-gdh-xxw-legacy');
      }
      p.removeAttribute('data-gdh-xxw-body');header(p,false,false);return;
    }
    if(!dirty)p.toggleAttribute('data-gdh-xxw-body',!!p.querySelector('[data-sentry-component="TrackingBody"]'));
    const zh=/[\u3400-\u9fff]/.test(p.querySelector('.pi-tabs-tab-btn')?.textContent||'');let has=false;
    for(const port of p.querySelectorAll('[data-sentry-component="TrackingBody"] .g-table-recycler-scroll')){
      const slots=dirty||port.querySelectorAll(':scope > div > :is([data-recycler-key],[data-gdh-xxw-slot])');
      for(const slot of slots)if(!dirty||slot.parentElement?.parentElement===port)updateSlot(slot,zh);
      if(port.querySelector('[data-gdh-xxw-slot]')){has=true;set(port,'data-gdh-xxw-port','');}
      else port.removeAttribute('data-gdh-xxw-port');
      port.toggleAttribute('data-gdh-xxw-legacy',!port.hasAttribute('data-gdh-xxw-port')&&
        !!port.querySelector(':scope > div > [data-recycler-key] > a[class~="h-[64.5px]"] '+tid('maker')));
    }
    header(p,has,zh);
  };
})();
