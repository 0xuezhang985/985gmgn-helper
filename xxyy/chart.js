/* MAIN world, top frame only. No message channel, storage, datafeed or trading calls.
   All keys are display properties from XXYY's published chart overrides (main-CFo16-FN.js).
   Read/write/restore a fixed palette on the pre-existing TradingView instance. */
(() => {
  if(top!==window||location.origin!=='https://gmgn.ai')return;
  const root=document.documentElement,selector='iframe[title="Financial Chart"][id^="tradingview_"]',sessions=new Map();
  const loaded='data-gdh-xxyy-loaded';
  if(!root.hasAttribute(loaded))return;
  // Original TradingView UI and canvas use this stack; XXYY's trade labels use Arial instead.
  const chartFamily="-apple-system, BlinkMacSystemFont, 'Trebuchet MS', Roboto, Ubuntu, sans-serif";
  const frameCSS=`:root{--tv-color-platform-background:#111114;--tv-color-pane-background:#111114;--tv-color-pane-background-secondary:#18181a;--tv-color-pane-background-hover:#27272b;--tv-color-toolbar-button-background-hover:#27272b;--tv-color-toolbar-button-text:#8d8f9e;--tv-color-toolbar-button-text-hover:#fdfbfc;--tv-color-toolbar-button-text-active:#568afa;--tv-color-item-active-text:#568afa;--tv-color-toolbar-divider-background:#27272b}
    body{font-family:${chartFamily}!important;}
    .layout__area--top,.layout__area--left,.layout__area--bottom{background:#111114!important;}`;
  const base={'paneProperties.background':'#111114','paneProperties.backgroundType':'solid','paneProperties.vertGridProperties.color':'#18181a','paneProperties.horzGridProperties.color':'#18181a','paneProperties.crossHairProperties.color':'#27272b','scalesProperties.fontSize':14,'scalesProperties.lineColor':'#27272b','scalesProperties.textColor':'#8d8f9e'};
  const match=(a,b)=>typeof a==='string'&&typeof b==='string'?a.toLowerCase()===b.toLowerCase():a===b;
  function roundTrip(target,read,values){
    const old={},wanted={},touched={};
    for(const [k,v] of Object.entries(values)){let value;try{value=read(k);}catch{continue;}
      if(typeof v===typeof value&&!match(v,value)){old[k]=value;wanted[k]=v;}}
    try{if(Object.keys(wanted).length)target.applyOverrides(wanted);}catch{/* a build may implement only part of the known API */}
    for(const k of Object.keys(wanted))try{if(match(read(k),wanted[k]))touched[k]=wanted[k];}catch{}
    return ()=>{const restore={};for(const k of Object.keys(touched))try{
      // Preserve an explicit user edit made after entering XXYY mode.
      if(match(read(k),touched[k]))restore[k]=old[k];
    }catch{}try{if(Object.keys(restore).length)target.applyOverrides(restore);}catch{}};
  }
  // The published GMGN library assigns customFontFamily at bootstrap, before DOM CSS.
  // Its own watched setter also updates canvas labels and the time axis; scope it to this iframe.
  const fontModules=new WeakMap(),fontChunk='xxyy-local-typeface-'+Math.random().toString(36).slice(2);
  function chartTypeface(f){
    let undo=()=>{};
    try{
      const w=f.contentWindow,q=w.webpackChunktradingview;
      if(!Array.isArray(q))return undo;
      if(!fontModules.has(q)){
        // Webpack runs the callback only for a not-yet-seen chunk ID; no modules or URLs are added.
        const entry=[[fontChunk],{},req=>{
          if(typeof req.m?.[706071]==='function')fontModules.set(q,req(706071));
        }];
        try{q.push(entry);}finally{const i=q.indexOf(entry);if(i!==-1)q.splice(i,1);}
      }
      const mod=fontModules.get(q),value=mod?.CHART_FONT_FAMILY_WV,set=mod?.setChartFontFamily;
      if(typeof value?.value!=='function'||typeof set!=='function')return undo;
      const old=value.value();if(typeof old!=='string'||old===chartFamily)return undo;
      const refresh=()=>{
        // These two native option caches key by size only. A 14px → 14px change
        // otherwise leaves Geist in the canvas even after the UI font changes.
        const c=w.chartWidget,m=c?.model?.()?.model?.(),t=c?._timeAxisWidget;
        const p=m?.priceAxisRendererOptions?.();
        if(p&&typeof p.fontSize==='number'&&p===m._rendererOptionsProvider?._rendererOptions){
          p.fontSize=-1;m.priceAxisRendererOptions();
        }
        if(t?._rendererOptions&&typeof t.rendererOptions==='function'){t._rendererOptions=null;t.rendererOptions();}
        m?.fullUpdate?.();
      };
      set(chartFamily);
      undo=()=>{if(value.value()===chartFamily){set(old);try{refresh();}catch{}}};
      refresh();
    }catch{/* Unrecognised chart runtime: never intercept the global canvas prototype. */}
    return undo;
  }
  // Translate *existing* bar marks at their native coordinates. No invented trades,
  // no saved drawings. Hit regions follow the visible labels, not the hidden native dots.
  const markId=/^(?<scope>[^|]+)\|(?<time>\d{9,14})\/(?:(?<special>MyTrading|DevTrading)|(?<addr>0x[\da-f]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})\/(?<kind>following|remarks|OtherTagTrading|renowned|kol))\/(?<side>buy|sell)$/i;
  const addressKey=a=>typeof a!=='string'?'':/^0x[0-9a-f]{40}$/i.test(a)?a.toLowerCase():/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a)?a:'';
  const human=s=>typeof s==='string'&&!addressKey(s.trim())&&!/^(?:0x)?[\da-z]{2,12}(?:\.\.\.|…)[\da-z]{2,12}$/i.test(s.trim())?Array.from(s.replace(/[\s\u200b]+/g,' ').trim()).slice(0,64).join(''):'';
  const idbResult=req=>new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
  // GMGN stores EVM and case-sensitive Solana wallet remarks in its own UI database.
  // Read only existing records; retain only matches for the current chart in memory.
  async function walletNotes(keys){
    const notes=new Map();if(!keys.size||!(await indexedDB.databases()).some(d=>d.name==='gmgn'))return notes;
    const request=indexedDB.open('gmgn');request.onupgradeneeded=()=>request.transaction.abort();
    const db=await idbResult(request);
    try{if(!db.objectStoreNames.contains('app_state'))return notes;
      for(const network of new Set([...keys].map(a=>/^0x/i.test(a)?'evm':'sol'))){
        const rec=await idbResult(db.transaction('app_state','readonly').objectStore('app_state').get('mark_wallet_v1_'+network));
        for(const [raw,v] of Object.entries(rec||{})){const a=addressKey(raw);if(keys.has(a)&&human(v?.mark))notes.set(a,human(v.mark));}
      }
    }finally{db.close();}return notes;
  }
  const sameNames=(a,b)=>a?.size===b.size&&[...b].every(([key,name])=>a.get(key)===name);
  function nameSources(session,items,src){
    const keys=new Set();for(const m of items){const k=addressKey(markId.exec(m?.originalItem?.id)?.groups?.addr);if(k)keys.add(k);}
    if(!keys.size){
      if(session.nameSig)session.noteSeq++;
      session.nameSig='';session.notes=null;session.names=new Map();return;
    }
    const sig=JSON.stringify([...keys].sort()),now=Date.now();
    if(session.nameSig!==sig||!session.nextNotes||now>=session.nextNotes){
      const seq=session.noteSeq=(session.noteSeq||0)+1;session.nameSig=sig;session.nextNotes=now+30000;
      walletNotes(keys).catch(()=>new Map()).then(notes=>{
        if(sessions.get(session.frame)!==session||session.noteSeq!==seq)return;
        const changed=session.notes?!sameNames(session.notes,notes):notes.size>0;
        session.notes=notes;
        if(changed)src.updateAllViewsAndRepaint?.();
      });
    }
    const names=new Map(),put=(a,v)=>{a=addressKey(a);const n=human(v);if(keys.has(a)&&n)names.set(a,n);};
    const el=document.querySelector('[data-testid=follow-tracking-row-maker] a,[data-sentry-component=TokenCenter]');
    let f=el?.[Object.keys(el||{}).find(k=>k.startsWith('__reactFiber$'))];
    for(let i=0;f&&i<120;i++,f=f.return){
      const client=f.memoizedProps?.value;if(typeof client?.getQueryCache!=='function')continue;
      const matches=client.getQueryCache().findAll({queryKey:['get-follow-wallet-activity']});
      for(const q of matches)if(Array.isArray(q.state?.data))for(const item of q.state.data){
        const a=addressKey(item?.maker),who=item?.maker_info;if(!a||!keys.has(a))continue;
        const same=!who?.address||addressKey(who.address)===a;
        put(a,human(item.nick_name)||human(item.twitter_name)||(same&&(human(who?.name)||human(who?.twitter_name)||human(who?.twitter_username))));
      }break;
    }
    for(const row of document.querySelectorAll('[data-sentry-component=WalletTrack] [data-gdh-track-maker][data-gdh-track-nick]'))put(row.dataset.gdhTrackMaker,row.dataset.gdhTrackNick);
    for(const a of document.querySelectorAll('[data-testid=follow-tracking-row-maker] a[href*="/address/"]')){
      if(a.origin===location.origin)put(a.pathname.split('/').filter(Boolean).pop(),a.textContent);
    }
    const prev=session.names;session.names=names;
    if(session.marker&&!sameNames(prev,names))src.updateAllViewsAndRepaint?.();
  }
  // Match the exact record underlying GMGN's native mark tooltip. In particular,
  // historical KOL marks need not occur in the wallet monitor's latest 100 rows.
  function chartNames(s){
    const mgr=window[s.frame.id]?.datafeed?.markManager,c=mgr?.chartMarkManagerMap?.get?.(s.api);
    if(!c||c.chart!==s.api||typeof mgr.scopeOfChart!=='function')return null;
    const scope=mgr.scopeOfChart(c),[chain,token]=s.api.symbol().split('/');
    const owners={following:c.followingMarkData,remarks:c.remarkMarkData,othertagtrading:c.otherTagMarkData,renowned:c.otherTagMarkData,kol:c.otherTagMarkData};
    return (g,key,stored)=>{
      const ds=owners[g.kind.toLowerCase()],sym=ds?.currentSymbol;
      if(g.scope!==scope||!sym||sym.chain!==chain||!addressKey(token)||addressKey(sym.address)!==addressKey(token))return '';
      const live=human(ds.getRemark?.(chain,g.addr)?.mark);
      if(live||stored)return live||stored;
      const bucket=ds.resultMap?.get?.(Number(g.time));
      const row=bucket?.get?.(g.addr)??bucket?.get?.(key);
      const cache=ds.makerCacheMap?.get?.(g.addr)??ds.makerCacheMap?.get?.(key);
      if(row&&addressKey(row.wallet_address)===key){
        const name=human(row.name)||human(row.twitter_name)||human(row.twitter_username);
        if(name)return human(ds.getMarkTitle?.(row,chain))||name;
      }
      return human(cache?.name)||human(cache?.maker_twitter_name)||human(cache?.maker_twitter_username);
    };
  }
  function tradeMark(m,names,zh,notes,lookup){
    const id=m?.originalItem?.id;
    if(typeof id!=='string'||!Number.isFinite(m.x)||!Number.isFinite(m.y))return null;
    const g=markId.exec(id)?.groups;if(!g)return null;
    const key=addressKey(g.addr),buy=g.side.toLowerCase()==='buy',count=m.clusterCount;
    let resolved='';if(key){const stored=notes?.get(key);
      try{resolved=lookup?.(g,key,stored)||'';}catch{/* Native tooltip schema changed. */}
      resolved=resolved||stored||names.get(key)||'';}
    const name=g.special?(/^dev/i.test(g.special)?'Dev':zh?'我的':'Me'):(resolved||key.slice(0,4)+'…'+key.slice(-4));
    return {x:m.x,y:m.y,named:!!resolved,buy,label:name+' '+(buy?'Buy':'Sell')+(Number.isInteger(count)&&count>1?' ×'+count:'')};
  }
  // Renderer dots have their own GMGN offsets. Resolve the exact native bar at its
  // original x and project both wick ends through this pane's current price scale.
  function wickReader(frame){
    const widget=frame.contentWindow.chartWidget?.model?.(),time=widget?.model?.()?.timeScale?.();
    const series=widget?.mainSeries?.(),bars=series?.bars?.(),scale=series?.priceScale?.(),base=series?.firstValue?.();
    if(!time?.coordinateToIndex||!time.indexToCoordinate||!bars?.search||!scale?.priceToCoordinate||!Number.isFinite(base))return null;
    const cache=new Map();
    return x=>{
      const i=time.coordinateToIndex(x);if(!Number.isInteger(i)||Math.abs(time.indexToCoordinate(i)-x)>.51)return null;
      if(cache.has(i))return cache.get(i);
      const row=bars.search(i),v=row?.index===i?row.value:null;let edges=null;
      if(Number.isFinite(v?.[2])&&Number.isFinite(v[3])){
        const h=scale.priceToCoordinate(v[2],base),l=scale.priceToCoordinate(v[3],base);
        if(Number.isFinite(h)&&Number.isFinite(l))edges={top:Math.min(h,l),bottom:Math.max(h,l)};
      }
      cache.set(i,edges);return edges;
    };
  }
  function markLayer(session){
    const f=session.frame,api=session.api;
    try{
      const src=api.getBarsMarksSources?.().find(src=>src.name?.()==='UserDefinedBarsMarks');
      const view=src?.paneViews?.()[0],r=view?.renderer?.();
      if(session.marker?.r!==r){session.marker?.stop();session.marker=null;}
      if(!r||typeof r.draw!=='function'||typeof r.hitTest!=='function'||typeof r._hitTestDot!=='function'||typeof view._showItem!=='function'||typeof view._hideItem!=='function'||typeof view._unpinAndHideTooltip!=='function'||!Array.isArray(r._data?.items))return;
      nameSources(session,r._data.items,src);if(session.marker)return;
      const orig=r.draw,own=Object.hasOwn(r,'draw'),origHit=r.hitTest,ownHit=Object.hasOwn(r,'hitTest');
      let layout=null,active=null,pressed=null;
      const widths=new Map();
      const doc=f.contentDocument;
      function closeTip(){
        if(!active)return;
        const id=active.id;active=null;
        if(view._pinnedTooltipItemId===id)view._unpinAndHideTooltip();
        if(view._hoveredBarsMarkData?.id===id||view._pendingLeave?.markId===id)view._hideItem();
      }
      function currentItem(h){
        if(!layout)return null;
        if(layout.data===r._data)return h.item;
        // Hover/mouseup rebuilds GMGN's objects before the next canvas paint.
        // Only accept the same scoped trade still at the same bar and price level.
        const old=h.item;
        return r._data?.items?.find(m=>m.originalItem?.id===old.originalItem.id&&m.x===old.x&&m.originalItem.y===old.originalItem.y);
      }
      function previewLabel(h){
        const canvas=layout?.canvas,item=currentItem(h);if(!canvas?.isConnected||!item)return;
        const id=item.originalItem.id;
        if(view._pinnedTooltipItemId!=null)return;
        if(active?.id===id&&active.x===h.x&&active.y===h.y)return;
        if(active&&active.id!==id)closeTip();
        active={id,x:h.x,y:h.y};
        return view._showItem({...item,x:h.x},h.y,canvas,false,false);
      }
      function labelAt(x,y){
        if(!layout)return null;
        for(let i=layout.hits.length-1;i>=0;i--){const h=layout.hits[i];
          if(x>=h.l&&x<=h.r&&Math.abs(y-h.y)<=7&&currentItem(h))return h;
        }
        return null;
      }
      function pointerHit(e){
        const c=layout?.canvas,t=e.target;
        if(!c?.isConnected||t?.tagName!=='CANVAS'||t.parentElement!==c.parentElement)return null;
        const box=c.getBoundingClientRect();return labelAt(e.clientX-box.left,e.clientY-box.top);
      }
      const plain=e=>e.button===0&&!e.ctrlKey&&!e.metaKey&&!e.shiftKey&&!e.altKey;
      function pointerDown(e){const h=plain(e)&&pointerHit(e);pressed=h?{id:h.item.originalItem.id,x:e.clientX,y:e.clientY}:null;if(!h)closeTip();}
      function pointerUp(e){if(!pressed)return;
        if(!plain(e)||Math.hypot(e.clientX-pressed.x,e.clientY-pressed.y)>5||pointerHit(e)?.item.originalItem.id!==pressed.id){pressed=null;return;}
        pressed.ready=true;
      }
      function activateLabel(h){
        const m=currentItem(h)?.originalItem;
        if(!m||!pressed?.ready||pressed.id!==m.id||typeof m.onClicked!=='function')return;
        pressed=null; // chart tap/mouseup and DOM click can belong to the very same gesture
        closeTip();m.onClicked(); // exactly the scoped callback of GMGN's original mark
      }
      function clickLabel(e){
        const h=plain(e)&&pointerHit(e);
        if(h){e.stopPropagation();activateLabel(h);}
        pressed=null;
      }
      function moveLabel(e){
        if(e.buttons&&pressed&&Math.hypot(e.clientX-pressed.x,e.clientY-pressed.y)>5)pressed=null;
        if(e.buttons||e.pointerType==='touch')return;const h=pointerHit(e);
        if(h)previewLabel(h);else if(active&&view._pinnedTooltipItemId!==active.id)closeTip();}
      function outside(e){if(!e.target.closest?.('[data-sentry-component="MyTradeCard"],[data-sentry-component="TradeSummaryInner"]'))closeTip();}
      function escape(e){if(e.key==='Escape')closeTip();}
      const listeners=[[doc,'pointerdown',pointerDown],[doc,'pointerup',pointerUp],[doc,'pointercancel',()=>{pressed=null;}],[doc,'click',clickLabel],[doc,'pointermove',moveLabel],
        [document,'pointerdown',outside],[doc,'keydown',escape],[document,'keydown',escape]];
      function hitTest(point,space){
        if(!layout)return origHit.apply(this,arguments);
        const {canvas,kept,data}=layout;
        const h=labelAt(point.x,point.y);
        if(h){const id=h.item.originalItem.id,placed={...h.item,x:h.x};
          // Let the chart construct its own HitTestResult/cursor/activeItem. The
          // rectangle was already tested in CSS pixels, including the ends of the name.
          const handlers={_canvas:canvas,_enterHandler:()=>previewLabel(h),_clickHandler:()=>activateLabel(h),
            _leaveHandler:()=>{if(active?.id===id&&view._pinnedTooltipItemId!==id){view._hideItem();active=null;}}};
          return r._hitTestDot.call(handlers,{...placed,y:h.y,size:0,fixedSpaceYPosition:undefined},{x:h.x,y:h.y},space);
        }
        // Native hit testing remains available only for items actually drawn natively.
        if(data!==this._data||!kept.length)return null;
        try{this._data={...data,items:kept};return origHit.apply(this,arguments);}finally{this._data=data;}
      }
      function draw(ctx,space){
        const data=this._data,items=data?.items,px=space?.horizontalPixelRatio,py=space?.verticalPixelRatio;
        if(!Array.isArray(items)||!px||!py||!ctx?.canvas){if(this===r)layout=null;return orig.apply(this,arguments);}
        let lookup;try{lookup=chartNames(session);}catch{/* Unsupported chart integration; keep the existing name sources. */}
        let wick;try{wick=wickReader(f);}catch{/* An unready price scale keeps the native marker. */}
        const kept=[],converted=[];
        for(const m of items){const id=m?.originalItem?.id;
          if(typeof id==='string'&&/\|\d+\/(?:Community-[^/]+\/Community\/|PumpCallout-[^/]+\/PumpCallout\/|migrationMark\/migrationMark\/undefined)$/i.test(id))continue;
          const mark=tradeMark(m,session.names,session.zh,session.notes,lookup);if(mark){
            let edge;try{edge=wick?.(Number.isFinite(m.originalItem.x)?m.originalItem.x:m.x);}catch{}
            if(edge){Object.assign(mark,edge,{item:m});converted.push(mark);continue;}
          }
          kept.push(m);}
        const named=String(converted.filter(m=>m.named).length);if(f.dataset.gdhXxNamedMarks!==named)f.dataset.gdhXxNamedMarks=named;
        const hits=[],live=this===r&&ctx.canvas.isConnected;
        if(live)layout={data,kept,hits,canvas:ctx.canvas};
        if(!converted.length&&kept.length===items.length){if(live)closeTip();if(f.dataset.gdhXxTextMarks!=='0')f.dataset.gdhXxTextMarks='0';return orig.apply(this,arguments);}
        try{this._data={...data,items:kept};orig.apply(this,arguments);}finally{this._data=data;}
        ctx.save();try{
          ctx.setTransform(px,0,0,py,0,0);ctx.font='normal 14px Arial';ctx.textAlign='center';ctx.textBaseline='middle';
          const W=space.mediaSize?.width||ctx.canvas.width/px,H=space.mediaSize?.height||ctx.canvas.height/py;
          // A label can collide only within 16 CSS px. Keep the exact overlap
          // test, but inspect only its own horizontal band and the two neighbors.
          const bands=[],arrows=new Set();
          function overlaps(l,r,y){
            const band=Math.floor(y/16);
            for(let i=Math.max(0,band-1);i<=band+1;i++){
              const boxes=bands[i];if(!boxes)continue;
              for(const b of boxes)if(Math.abs(y-b.y)<16&&l<=b.r+2&&r>=b.l-2)return true;
            }
            return false;
          }
          for(const m of converted){
            if(m.x<0||m.x>W||m.bottom<0||m.top>H)continue;
            const dir=m.buy?1:-1,y=(m.buy?m.bottom:m.top)+dir*9;
            if(y<7||y>H-7)continue;
            const key=m.x+':'+dir;
            if(!arrows.has(key)){ctx.fillStyle='#f23645';ctx.fillText(m.buy?'↑':'↓',m.x,y);arrows.add(key);hits.push({l:m.x-6,r:m.x+6,x:m.x,y,item:m.item});}
            let w=widths.get(m.label);
            if(w===undefined){
              w=ctx.measureText(m.label).width/2;
              if(widths.size>=2048)widths.clear();
              widths.set(m.label,w);
            }
            const tx=Math.max(w+1,Math.min(W-w-1,m.x));
            let ty=y+dir*14;
            while(ty>=8&&ty<=H-8&&overlaps(tx-w,tx+w,ty))ty+=dir*16;
            if(ty<8||ty>H-8)continue;
            (bands[Math.floor(ty/16)]??=[]).push({l:tx-w,r:tx+w,y:ty});
            ctx.fillStyle=m.buy?'#38c606':'#fdff02';ctx.fillText(m.label,tx,ty);hits.push({l:tx-w-1,r:tx+w+1,x:tx,y:ty,item:m.item});
          }
        }finally{ctx.restore();}
        if(live&&active&&!hits.some(h=>h.item.originalItem.id===active.id&&Math.abs(h.x-active.x)<1&&Math.abs(h.y-active.y)<1))closeTip();
        if(f.dataset.gdhXxTextMarks!==String(converted.length))f.dataset.gdhXxTextMarks=String(converted.length);
      }
      for(const [el,type,fn] of listeners)el.addEventListener(type,fn,true);
      r.hitTest=hitTest;r.draw=draw;session.marker={r,stop(){for(const [el,type,fn] of listeners)el.removeEventListener(type,fn,true);closeTip();layout=null;if(r.hitTest===hitTest){if(ownHit)r.hitTest=origHit;else delete r.hitTest;}if(r.draw===draw){if(own)r.draw=orig;else delete r.draw;}f.removeAttribute('data-gdh-xx-text-marks');f.removeAttribute('data-gdh-xx-named-marks');src.updateAllViewsAndRepaint?.();}};
      src.updateAllViewsAndRepaint?.();
    }catch{/* Nonmatching TradingView build: keep the native renderer. */}
  }
  // The visible GMGN brand is a data line in a separate renderer even when
  // watermark().visibility() is false. Never intercept a global canvas method.
  function brandLayer(s){
    try{
      const f=s.frame,w=f.contentWindow,source=w.chartWidget.model().watermarkSource();
      const r=source.paneViews()?.[0]?.renderer();if(s.brand?.r!==r){s.brand?.stop();s.brand=null;}
      if(s.brand||!r||typeof r.draw!=='function'||!Array.isArray(r._data?.lines)||!r._data.lines.some(l=>/^GMGN\.AI$/i.test(l.text)))return;
      const orig=r.draw,own=Object.hasOwn(r,'draw');function draw(){
        const old=this._data;if(!Array.isArray(old?.lines)||!old.lines.some(l=>/^GMGN\.AI$/i.test(l.text)))return orig.apply(this,arguments);
        const other=old.lines.filter(l=>!/^GMGN\.AI$/i.test(l.text));
        if(f.dataset.gdhXxBrand!=='hidden')f.dataset.gdhXxBrand='hidden';
        if(!other.length)return;
        try{this._data={...old,lines:other};return orig.apply(this,arguments);}
        finally{this._data=old;}
      }
      r.draw=draw;s.brand={r,stop(){if(r.draw===draw){if(own)r.draw=orig;else delete r.draw;}f.removeAttribute('data-gdh-xx-brand');}};
      s.api.getBarsMarksSources?.()[0]?.updateAllViewsAndRepaint?.();
    }catch{/* Other brand or library version: retain native drawing. */}
  }
  // User-supplied 1973px screenshot: 395,421,448,...,633 candle centres,
  // 21px bodies; plot width ~1808 (about 68.4 slots), not the site's default 6px.
  const screenshotSpacing=t=>{const w=t.width?.();return Math.round((Number.isFinite(w)&&w>0?w/68.4:26.45)*100)/100;};
  function defaultDensity(s){try{
    if(s.densityChecked||document.visibilityState==='hidden')return;
    const t=s.api.getTimeScale();if(!(t.width?.()>0)||!(s.frame.contentWindow.chartWidget.model().mainSeries().bars().size()>0))return;
    if(!s.densityReady){s.densityReady=true;return;} // Wait through the chart's own initial fit.
    const old=t.barSpacing();s.densityChecked=true;if(Math.abs(old-6)>.02)return;
    const val=screenshotSpacing(t);t.setBarSpacing(val);const applied=t.barSpacing();
    s.densityUndo=()=>{try{if(Math.abs(t.barSpacing()-applied)<.02)t.setBarSpacing(old);}catch{}};
  }catch{}}
  function referenceButton(s){
    const group=document.querySelector('[data-gdh-xxyy-switch]')?.shadowRoot?.querySelector('[role=group]');if(!group||s.refButton?.isConnected)return;
    // A chart can be mounted in more than one native layout; show one preset.
    if(group.querySelector('[data-gdh-xx-one-minute]'))return;
    const b=document.createElement('button');b.type='button';b.dataset.gdhXxOneMinute='';b.textContent='1m';b.title=s.zh?'切换至 1 分钟，每屏约 68 根（再点还原）':'1 minute, about 68 bars per screen (click again to restore)';
    b.setAttribute('aria-label',b.title);b.setAttribute('aria-pressed','false');
    b.onclick=async e=>{if(!e.isTrusted||b.disabled)return;b.disabled=true;try{
      if(s.preset){await restoreView(s);return;}
      const a=s.api,scale=a.getTimeScale(),symbol=a.symbol(),res=a.resolution(),spacing=scale.barSpacing();
      if(typeof spacing!=='number'||!Number.isFinite(spacing))return;
      const preset=s.preset={symbol,res,spacing};
      if(res!=='1'){preset.pending=a.setResolution('1');await preset.pending;}
      if(sessions.get(s.frame)!==s||s.preset!==preset||a.symbol()!==symbol||a.resolution()!=='1'){s.preset=null;return;}
      scale.setBarSpacing(screenshotSpacing(scale));preset.applied=scale.barSpacing();b.setAttribute('aria-pressed','true');
    }catch{s.preset=null;}finally{b.disabled=false;}};group.append(b);s.refButton=b;
  }
  async function restoreView(s){const v=s.preset;s.preset=null;s.refButton?.setAttribute('aria-pressed','false');if(!v)return;
    try{
      // A 1m switch may still be pending when the user disables the palette.
      if(v.pending)await v.pending;
      const a=s.api;
      if(s.frame.contentWindow?.tradingViewApi?.activeChart?.()!==a||a.symbol()!==v.symbol||a.resolution()!=='1')return;
      const t=a.getTimeScale(),unchanged=Number.isFinite(v.applied)&&Math.abs(t.barSpacing()-v.applied)<.02;
      if(v.res!=='1')await a.setResolution(v.res);if(unchanged&&a.symbol()===v.symbol&&a.resolution()===v.res)t.setBarSpacing(v.spacing);
    }catch{}}
  function drop(frame){
    const s=sessions.get(frame);if(!s)return;
    sessions.delete(frame);
    const reset=restoreView(s);
    const safely=fn=>{try{fn?.();}catch{/* A detached chart must not block other cleanup. */}};
    if(s.densityUndo){safely(s.densityUndo);reset.then(()=>safely(s.densityUndo));}
    s.refButton?.remove();
    safely(()=>s.brand?.stop());safely(()=>s.marker?.stop());safely(s.volumeUndo);
    safely(s.undoFont);safely(s.undo);s.style.remove();frame.removeAttribute('data-gdh-xx-chart');
  }
  const vp={'volume.color.0':v=>v.palettes.volumePalette.colors[0].color,'volume.color.1':v=>v.palettes.volumePalette.colors[1].color,'volume.transparency':v=>v.styles.vol.transparency};
  function volume(session){try{
    const a=session.api,id=a.getAllStudies().find(x=>/^volume$/i.test(x.name))?.id;
    if(id===session.volumeId)return;
    session.volumeUndo?.();session.volumeUndo=null;session.volumeId=id;
    if(id==null)return;
    const v=a.getStudyById(id);
    session.volumeUndo=roundTrip(v,k=>vp[k](v.getStyleValues()),{'volume.color.0':session.down,'volume.color.1':session.up,'volume.transparency':60});
  }catch{}}
  let timer=0;
  function on(){return root.hasAttribute(loaded)&&root.dataset.gdhXxyyChart==='xxyy'&&root.classList.contains('dark')&&!matchMedia('(forced-colors: active)').matches;}
  function sync(){
    if(!on()){for(const f of [...sessions.keys()])drop(f);clearInterval(timer);timer=0;return;}
    for(const f of [...sessions.keys()])if(!f.isConnected)drop(f);
    if(document.hidden){clearInterval(timer);timer=0;return;}
    if(!timer)timer=setInterval(sync,1800);
    for(const f of document.querySelectorAll(selector))try{
      if(!f.src.startsWith('blob:')||new URL(f.src).origin!==location.origin)continue;
      const doc=f.contentDocument,api=f.contentWindow.tradingViewApi?.activeChart?.(),series=api?.getSeries?.();
      if(!doc?.head||!series?.chartStyleProperties||!api?.applyOverrides||!api?.properties)continue;
      const rev=root.dataset.gdhXxyyColors==='reverse',prev=sessions.get(f);
      if(prev?.doc===doc&&prev.api===api&&prev.rev===rev){defaultDensity(prev);volume(prev);markLayer(prev);brandLayer(prev);referenceButton(prev);continue;}
      drop(f);
      const up=rev?'#F33546':'#0A9982',down=rev?'#0A9982':'#F33546';
      const overrides={...base},cp='mainSeriesProperties.candleStyle.';
      for(const [key,v] of Object.entries({upColor:up,downColor:down,borderUpColor:up,borderDownColor:down,wickUpColor:up,wickDownColor:down}))overrides[cp+key]=v;
      const read=k=>k.startsWith(cp)?series.chartStyleProperties(1)[k.slice(cp.length)]:k.split('.').reduce((o,n)=>o?.[n],api.properties())?.value?.();
      const undoFont=chartTypeface(f),undo=roundTrip(api,read,overrides),style=doc.createElement('style');style.dataset.gdhXxChartChrome='';style.textContent=frameCSS;doc.head.append(style);
      const s={api,doc,rev,up,down,style,undo,undoFont,frame:f,zh:/[\u3400-\u9fff]/.test(document.querySelector('[data-gdh-xx-tab=trades]')?.textContent||'')};sessions.set(f,s);defaultDensity(s);volume(s);markLayer(s);brandLayer(s);referenceButton(s);f.setAttribute('data-gdh-xx-chart','xxyy');
    }catch{/* Removed frame or unsupported library build: leave the native chart alone. */}
  }
  const unload=()=>{clearInterval(timer);timer=0;for(const f of [...sessions.keys()])drop(f);};
  const observer=new MutationObserver(()=>{
    if(root.hasAttribute(loaded)){sync();return;}
    observer.disconnect();
    document.removeEventListener('visibilitychange',sync);
    window.removeEventListener('pagehide',unload);
    window.removeEventListener('pageshow',sync);
    unload();
  });
  observer.observe(root,{attributes:true,attributeFilter:[loaded,'data-gdh-xxyy-chart','data-gdh-xxyy-colors','class']});
  document.addEventListener('visibilitychange',sync);
  window.addEventListener('pagehide',unload);
  window.addEventListener('pageshow',sync);sync();
})();
