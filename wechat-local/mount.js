(() => {
  'use strict';
  const gmgn=location.hostname==='gmgn.ai';
  if (chrome.extension.inIncognitoContext || (!gmgn && !/^\/(?:index\.html|terminal\/?(?:index\.html)?)?$/.test(location.pathname))) return;
  if (globalThis.__gdhLocalWeChat || window!==window.top) return;
  globalThis.__gdhLocalWeChat=true;
  const slots={}, ext=chrome.runtime;
  // Old isolated worlds can leave inert UI when the helper reloads.
  document.querySelectorAll('#wx985-open, .wx985-local-dialog, .wx985-local-feed').forEach(el=>el.remove());
  let port, layout={}, lastInfo='', timer, menu, box, button, height=0, stale=false;
  // Keep local CA references inside the extension world. The same renderer
  // places them between native rows in card, table and fixed-height layouts.
  let projection='';
  function deliver(rows) {
    const signature=rows.map(r=>r.key).join(',');
    if(signature===projection)return;
    projection=signature;
    const previous=new Map((globalThis.__gdhWxRows||[]).map(row=>[row.key,row]));
    globalThis.__gdhWxRows=rows.map(r=>previous.get(r.key)||{...r,type:'mention',source:'wechat'});
    globalThis.__gdhWxRender?.(globalThis.__gdhWxRows);
  }
  let auto=!gmgn && location.hash==='#local-wechat';
  const lang=()=>/^zh/i.test(document.documentElement.lang)?'zh':'en';
  const label=()=>lang()==='zh'?'本机微信':'Local WeChat';
  function post(data) { try {port?.postMessage(data);} catch {} }
  function drop(role) {
    const r=slots[role]; if(!r)return;
    delete slots[role];r.node.remove();post({type:'drop',role,ticket:r.ticket});
  }
  function create(role,parent,before=null) {
    const ticket=crypto.randomUUID().replaceAll('-','');
    const node=document.createElement('div');
    node.className='wx985-local-'+role;
    if (role==='feed') {
      node.dataset.feedKeep='1';
      node.style.cssText='display:block;isolation:isolate;overflow:hidden;position:relative;box-sizing:border-box;width:100%;min-width:0;flex:none;max-width:100%;margin:0 0 5px';
      node.style.marginBottom=height?'5px':'0';
      node.style.height=height+'px';
    } else node.style.cssText='width:100%;height:100%;display:block';
    const shadow=node.attachShadow({mode:'closed'});
    const frame=document.createElement('iframe');
    frame.title=label();frame.referrerPolicy='no-referrer';
    frame.style.cssText='border:none;display:block;width:100%;height:100%;color-scheme:dark';
    shadow.append(frame);
    const entry=slots[role]={ticket,node,frame};
    parent.insertBefore(node,before);
    post({type:'bind',role,ticket});
    return entry;
  }
  function close() {
    drop('settings');
    if(box){box.close();box.remove();box=null;}
  }
  function open() {
    if(gmgn || box || !document.body)return;
    if(!port)connect();
    box=document.createElement('dialog');box.className='wx985-local-dialog';
    box.setAttribute('aria-label',label());
    box.style.cssText='margin:auto;position:fixed;inset:0;border:1px solid #45443e;border-radius:15px;width:min(540px,94vw);height:min(654px,92vh);background:#151513;padding:0;box-sizing:border-box;overflow:hidden;box-shadow:0 20px 80px #000a;color-scheme:dark';
    document.body.append(box);
    box.oncancel=e=>{e.preventDefault();close();};
    box.onclick=e=>{if(e.target===box)close();};
    box.showModal();
    create('settings',box);
  }
  function entry() {
    const nav=menu?.isConnected ? menu : document.getElementById('user-config-modal')?.querySelector('.uc-tabs');
    if(!nav)return;
    if(menu!==nav || !button?.isConnected){
      menu=nav;
      button=document.createElement('button');
      button.type='button';button.id='wx985-open';button.className='top-config-btn';
      button.style.cssText='display:flex;align-items:center;gap:7px;color:#56d59e;cursor:pointer;min-height:31px;padding:5px 10px;text-align:left';
      button.addEventListener('click',e=>{if(e.isTrusted){e.stopPropagation();open();}});
      nav.insertBefore(button,nav.querySelector('#uc-billing-open')?.closest('.uc-tabs > *')||null);
    }
    if(button.textContent!==label())button.textContent=label();
  }
  function refresh(){
    timer=null;
    if(!ext.id){observer.disconnect();return;}
    if(!document.body || stale)return;
    if(!gmgn)entry();
    const feed=gmgn?null:document.getElementById('feed');
    const columns=feed?Array.from(feed.querySelectorAll(':scope > .feed-col[data-history-column],:scope > .feed-row-stack > .feed-col[data-history-column]')):[];
    const info=JSON.stringify({type:'info',lang:lang(),columns:columns.map(e=>e.dataset.historyColumn)});
    if(lastInfo!==info){lastInfo=info;post(JSON.parse(info));}
    if(auto && feed && port){auto=false;open();}
    if(gmgn)return;
    const target=layout.visible && (feed?[columns.find(c=>c.dataset.historyColumn===layout.column)||columns[0]||feed,null]:null);
    const old=slots.feed;
    if(!target){
      if(old)drop('feed');
      return;
    }
    const [parent,anchor]=target;
    if(old)old.node.style.maxHeight=Math.max(180,Math.floor(innerHeight*.8))+'px';
    if(old?.node.parentNode===parent && (!anchor || old.node.nextElementSibling===anchor))return;
    drop('feed');
    const container=create('feed',parent,anchor||parent.firstChild);
    container.node.style.maxHeight=Math.max(180,Math.floor(innerHeight*.8))+'px';
  }
  function schedule(){if(!timer)timer=setTimeout(refresh,150);}
  function connect(){
    if(!ext.id||port||stale)return;
    const p=port=ext.connect({name:'wx985-mount'});
    lastInfo='';
    p.onMessage.addListener(m=>{
      if(p!==port)return;
      if(m.type==='ca' && gmgn)deliver(m.rows);
      if(m.type==='ca-avatar' && gmgn){
        for(const row of globalThis.__gdhWxRows||[])if(m.keys.includes(row.key))row.avatar=m.data;
        globalThis.__gdhWxAvatar?.(m.keys,m.data);
      }
      if(m.type==='close')close();
      if(m.type==='layout'){
        if(layout.visible!==m.visible || layout.column!==m.column){
          clearTimeout(timer);timer=null;layout=m;schedule();
        }else layout=m;
      }
      if(m.type==='size' && slots.feed){
        height=m.height;
        slots.feed.node.style.marginBottom=height?'5px':'0';
        slots.feed.node.style.height=height+'px';
      }
      if(m.type==='bind'){
        const v=slots[m.role];
        if(v?.ticket===m.ticket)v.frame.src=ext.getURL('wechat-local/panel.html')+'#'+m.role+'.'+m.ticket;
      }
    });
    p.onDisconnect.addListener(()=>{
      void ext.lastError;
      if(p!==port)return;
      if(gmgn)deliver([]);
      port=null;lastInfo='';layout={};drop('feed');close();
      if(ext.id && !stale) setTimeout(connect,2500);
    });
    refresh();
  }
  const observer=new MutationObserver(schedule);
  function start(){
    stale=false;
    observer.observe(document.documentElement,{subtree:!gmgn,childList:!gmgn,attributes:true,attributeFilter:['lang']});
    connect();
  }
  window.addEventListener('resize',schedule,{passive:true});
  window.addEventListener('pagehide',()=>{
    stale=true;observer.disconnect();clearTimeout(timer);timer=null;
    if(gmgn)deliver([]);
    close();drop('feed');port?.disconnect();port=null;
  });
  window.addEventListener('pageshow',e=>{if(e.persisted)start();});
  start();
})();
