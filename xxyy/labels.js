/* Presentation-only integration. React stays in charge of data, controls and routing. */
globalThis.gdhCreatePalette = (checkStandalone) => {
  const keys = ['chart', 'dashboard', 'wallet'];
  const root=document.documentElement, W='[data-sentry-component="WalletTrack"]', R='[data-sentry-component="TrackerListItem"]';
  const owned=['data-gdh-xxyy-title','data-gdh-xxyy-time','data-gdh-xxyy-prefix','data-gdh-xxyy-suffix','data-gdh-xxyy-direction'];
  const fmt=new Intl.DateTimeFormat('sv-SE',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
  const forced=matchMedia('(forced-colors: active)'),panels=new Map();
  let mode='gmgn',language='en',ready=false,active=false,layoutTimer=0,host,buttons={};
  let parts={};
  function attr(el,k,v){if(v==null||v===''){if(el.hasAttribute(k))el.removeAttribute(k);}else if(el.getAttribute(k)!==v)el.setAttribute(k,v);}
  function clear(panel){for(const n of panel.querySelectorAll(owned.map(s=>'['+s+']').join(',')))for(const k of owned)n.removeAttribute(k);}
  function paint(panel,dirty){
    const head=panel.querySelector(':scope > .flex-col > .flex-col:first-child');
    if(head){const zh=/[\u3400-\u9fff]/u.test(panel.querySelector('.pi-tabs-tab-btn')?.textContent||'');attr(head,'data-gdh-xxyy-title',zh?'钱包监控':'Wallet monitor');}
    for(const scope of dirty||[panel])for(const row of scope.querySelectorAll(R)){
      const raw=row.getAttribute('data-gdh-track-ts')||'';
      attr(row,'data-gdh-xxyy-time',/^\d{13}$/.test(raw)?fmt.format(Number(raw)):null);
      const side=row.querySelector('[data-testid="follow-tracking-row-side"]'); if(!side)continue;
      const t=side.textContent.trim();
      const dir=/^(建仓|加仓|买入|buy|bought)$/i.test(t)?'buy':/^(减仓|清仓|卖出|sell|sold)$/i.test(t)?'sell':null;
      attr(row,'data-gdh-xxyy-direction',dir);
      const prefix=/^(建仓|加仓)$/.test(t)?'买入 (':/^(减仓|清仓)$/.test(t)?'卖出 (':null;
      attr(side,'data-gdh-xxyy-prefix',prefix);attr(side,'data-gdh-xxyy-suffix',prefix?')':null);
    }
    globalThis.xxWalletPaint?.(panel,true,dirty);
    // Our synchronous card/text edits are outputs, not another feed event.
    panels.get(panel)?.observer.takeRecords();
  }
  function watchPanel(p){
    const dirty=new Set();
    let full=false;
    const state={timer:0};
    function schedulePaint(){
      if(!state.timer)state.timer=setTimeout(()=>{
        state.timer=0;
        if(!document.hidden&&p.isConnected)paint(p,full?null:dirty);
        dirty.clear();full=false;
      },64);
    }
    function queue(el){
      if(document.hidden||full)return;
      const slot=el?.closest('[data-recycler-key],[data-gdh-xxw-slot]');
      if(slot&&p.contains(slot)&&slot.parentElement?.parentElement?.matches('.g-table-recycler-scroll'))dirty.add(slot);
      else full=true; // Header, language or scroll container changed.
      schedulePaint();
    }
    state.observer=new MutationObserver(records=>{
      if(document.hidden)return;
      for(const r of records){
        if(full)break;
        const el=r.target.nodeType===1?r.target:r.target.parentElement;
        if(r.type==='attributes'&&r.attributeName==='aria-pressed'&&!el?.matches('.gdh-star-button'))continue;
        if(r.type==='childList'&&el?.parentElement?.matches('.g-table-recycler-scroll')&&
          [...r.addedNodes,...r.removedNodes].every(n=>n.nodeType===1&&n.hasAttribute('data-recycler-key'))){
          for(const slot of r.addedNodes)dirty.add(slot);
          schedulePaint();continue;
        }
        if(!el?.closest('[data-gdh-xxw-view],[data-gdh-xxw-tools]'))queue(el);
      }
    });
    state.observer.observe(p,{subtree:true,childList:true,characterData:true,attributeFilter:['aria-pressed','data-gdh-burst-label','data-gdh-track-ts','data-gdh-strategy-ts','data-gdh-track-tx','data-gdh-track-nick','data-gdh-track-symbol','data-gdh-fomo-key','data-recycler-key']});
    p.addEventListener('load',state.load=e=>queue(e.target),true);
    panels.set(p,state);paint(p);
  }
  function detach(panel,state){
    globalThis.xxWalletPaint?.(panel,false);
    if(state.load)panel.removeEventListener('load',state.load,true);
    state.observer.disconnect();clearTimeout(state.timer);clear(panel);panels.delete(panel);
  }
  function discover(){
    if(!ready)return;
    mountControl();
    globalThis.xxDashboardSync?.(root.hasAttribute('data-gdh-xxyy-dashboard'));
    if(!root.hasAttribute('data-gdh-xxyy-wallet'))return;
    for(const [p,state] of panels)if(!p.isConnected)detach(p,state);
    for(const p of document.querySelectorAll(W))if(!panels.has(p))watchPanel(p);
  }
  function schedule(records){
    if(!ready||layoutTimer||document.hidden)return;
    if(!active&&host?.isConnected){
      for(const r of records)if(r.target.closest?.('footer')){checkStandalone();break;}
      return;
    }
    // Text updates, recycled rows and our projected cards cannot mount a panel.
    for(const r of records){
      if(!Array.prototype.some.call(r.addedNodes,n=>n.nodeType===1)&&!Array.prototype.some.call(r.removedNodes,n=>n.nodeType===1))continue;
      if(r.target.closest?.('[data-gdh-xx-row], [data-gdh-xxw-view], .g-table-recycler-scroll, [data-gdh-xx-part]'))continue;
      if(r.target.closest?.('[data-gdh-xx-grid]')&&[...r.addedNodes,...r.removedNodes].every(n=>n.nodeType===1&&n.hasAttribute('data-recycler-key')))continue;
      layoutTimer=setTimeout(()=>{layoutTimer=0;if(!document.hidden){checkStandalone();discover();}},500);
      break;
    }
  }
  function mountControl(){
    if(!host?.isConnected){
      const footer=document.querySelector('footer:has(> .overflow-x-auto)')||document.querySelector('footer:has(> div > [data-sentry-component="FinalsFooterContent"])');
      if(!footer)return;
      host=document.createElement('div');host.setAttribute('data-gdh-xxyy-switch','');host.style.cssText='display:flex;align-items:center;align-self:center;flex:none;line-height:normal';
      const shadow=host.attachShadow({mode:'open'}),style=document.createElement('style'),group=document.createElement('div');
      style.textContent=':host{color-scheme:light dark}div{display:flex;align-items:center;padding:2px;gap:1px;border:1px solid #43444d;border-radius:4px;background:#17171a}button{appearance:none;box-sizing:border-box;cursor:pointer;font:600 10px/16px var(--xx-font,system-ui),sans-serif;padding:0 5px;border:0;border-radius:2px;color:#aaacb8;background:transparent}button[aria-pressed=true]{background:#37383f;color:white}button:focus-visible{outline:2px solid #91adff;outline-offset:1px}@media(forced-colors:active){button[aria-pressed=true]{outline:1px solid Highlight}}';
      group.setAttribute('role','group'); shadow.append(style,group);
      for(const key of ['xxyy','gmgn']){
        const b=document.createElement('button');b.type='button';b.textContent=key.toUpperCase();b.dataset.mode=key;
        b.addEventListener('click',e=>{e.stopPropagation();if(!e.isTrusted||key===mode||!ready)return;
          const on=key==='xxyy';
          chrome.storage.local.set({xxyyChart:on,xxyyDashboard:on,xxyyWallet:on}).catch(()=>{});});
        group.append(b);buttons[key]=b;
      }
      footer.insertBefore(host,footer.lastElementChild);
    }
    const zh=language==='zh',group=buttons.xxyy.parentElement;
    attr(group,'aria-label',zh?'工作台外观':'Workspace appearance');
    for(const key of ['xxyy','gmgn']){
      const label=key==='xxyy'?(zh?'切换到 XXYY 外观（深色模式）':'Switch to XXYY appearance (dark mode)'):(zh?'换回 GMGN 原版':'Restore GMGN original');
      attr(buttons[key],'title',label);attr(buttons[key],'aria-label',label);attr(buttons[key],'aria-pressed',String(mode===key));
    }
  }
  function convention(){
    const css=getComputedStyle(root);
    function hue(v){const [r,g,b]=(css.getPropertyValue(v).match(/\d+(?:\.\d+)?/g)||[]).map(Number);
      return g>r&&g>b?'g':r>g&&r>b?'r':'custom';}
    const a=hue('--color-increase-200'),b=hue('--color-decrease-200');
    attr(root,'data-gdh-xxyy-colors',a==='g'&&b==='r'?'standard':a==='r'&&b==='g'?'reverse':null);
  }
  function apply(){
    if(!ready)return;
    const allowed=root.classList.contains('dark')&&!forced.matches,on=allowed&&mode!=='gmgn';
    const wallet=allowed&&parts.wallet==='xxyy',was=root.hasAttribute('data-gdh-xxyy-wallet');
    const ports=was!==wallet?[...document.querySelectorAll(W+' .g-table-recycler-scroll')].map(n=>[n,n.scrollTop]):[];
    active=on;attr(root,'data-gdh-xxyy-mode',on?'xxyy':null);
    for(const k of keys)attr(root,'data-gdh-xxyy-'+k,allowed&&parts[k]==='xxyy'?'xxyy':null);
    if(!wallet&&was)for(const [p,state] of panels)detach(p,state);
    if(!on)attr(root,'data-gdh-xxyy-colors',null);
    for(const [n,top] of ports)if(Math.abs(n.scrollTop-top)>1)n.scrollTop=top;
    if(on)convention();discover();
  }
  let colorFrame=0;
  const styleObserver=new MutationObserver(records=>{
    if(records.some(r=>r.attributeName==='data-xxyy-mode'))checkStandalone();
    if(records.some(r=>r.attributeName==='class')){apply();return;}
    if(active&&!document.hidden&&!colorFrame)colorFrame=requestAnimationFrame(()=>{colorFrame=0;if(active)convention();});
  });
  const layoutObserver=new MutationObserver(schedule);
  const visible=()=>{if(!document.hidden){checkStandalone();apply();if(active)for(const p of panels.keys())paint(p);}};
  styleObserver.observe(root,{attributes:true,attributeFilter:['class','style','data-xxyy-mode']});
  layoutObserver.observe(root,{subtree:true,childList:true});
  document.addEventListener('visibilitychange',visible);
  forced.addEventListener('change',apply);
  return {
    set(choices) {
      parts=Object.fromEntries(keys.map(k=>[k,choices[k]?'xxyy':'gmgn']));
      mode=new Set(Object.values(parts)).size===1?parts.chart:'mixed';
      language=root.lang.toLowerCase().startsWith('zh')?'zh':'en';
      ready=true;apply();
    },
    stop() {
      ready=false;active=false;
      styleObserver.disconnect();layoutObserver.disconnect();
      document.removeEventListener('visibilitychange',visible);
      forced.removeEventListener('change',apply);
      clearTimeout(layoutTimer);cancelAnimationFrame(colorFrame);
      const ports=[...document.querySelectorAll(W+' .g-table-recycler-scroll')].map(n=>[n,n.scrollTop]);
      for(const key of [...keys,'mode','colors'])root.removeAttribute('data-gdh-xxyy-'+key);
      host?.remove();
      for(const [p,state] of panels)detach(p,state);
      globalThis.xxDashboardSync(false);
      for(const [n,top] of ports)if(Math.abs(n.scrollTop-top)>1)n.scrollTop=top;
    }
  };
};
