(() => {
'use strict';

// The web page / content script never receives group names, senders or message bodies.
const NATIVE = 'com.monitor985.wechat_local';
const PANEL = chrome.runtime.getURL('wechat-local/panel.html');
const origin985 = new Set(['https://985monitor.xyz','https://www.985monitor.xyz','https://985.nz','https://www.985.nz']);
const sites = new Map();
const views = new Map();
let options = { ids: [], paused: false, monitor: true, gmgn: true, column: 'main' };
const valid = id => typeof id === 'string' && /^[a-f0-9]{16,128}$/i.test(id);
// Dedicated extension-origin store. Never change the access level of the
// helper's chrome.storage.local: the trading UI still needs its own preferences.
function prefsStore(value) {
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open('gdh-local-wechat',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('prefs');
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>{
      const db=request.result;
      const tx=db.transaction('prefs',value?'readwrite':'readonly');
      const store=tx.objectStore('prefs');
      const op=value?store.put(value,'selection'):store.get('selection');
      tx.oncomplete=()=>{db.close();resolve(op.result);};
      tx.onabort=()=>{db.close();reject(tx.error);};
    };
  });
}
const ready = prefsStore().then(prefs=>{
  if (Array.isArray(prefs?.ids)) options={...options,...prefs,ids:prefs.ids.filter(valid).slice(0,200)};
}).catch(()=>{}); // Storage denied: opt out, and report a failure on save.
let host, retry, release, retryMs = 1500, state = 'idle', rooms = [], history = [];
const safeSend = (port,data) => { try { port.postMessage(data); } catch {} };
const on = () => options.ids.length > 0 && !options.paused && (options.monitor || options.gmgn);
const show = s => on() && options[s.kind];
const activeSettings = () => [...sites.values()].some(s => s.settings && s.kind==='monitor');
const wanted = () => activeSettings() || [...sites.values()].some(show);
const language = () => [...sites.values()].find(s => s.kind==='monitor')?.lang;
function sendLayout(s) {
  safeSend(s.port,{type:'layout',visible:show(s),column:options.column,state});
}
function sendView(v, type='snapshot', item=null) {
  const s = sites.get(v.tab);
  if (!s || v.ticket !== s[v.role]) return;
  const base={state, lang:s.kind==='monitor'?s.lang:language() || s.lang, kind:s.kind};
  if (v.role==='settings') {
    if (type==='add') return;
    safeSend(v.port,{...base,type,options,rooms,columns:s.columns});
  } else if (show(s)) {
    if (type==='rooms') return;
    safeSend(v.port,{...base,type, history:type==='snapshot'?history:undefined,item});
  } else safeSend(v.port,{type:'snapshot',history:[],...base});
}
function update(type='snapshot',item=null) {
  if (type!=='add' && type!=='rooms') for (const s of sites.values()) sendLayout(s);
  for (const v of views.values()) sendView(v,type,item);
}
function setState(value) {
  if (value!==state) {state=value;update('status');}
}
function subscribe() {
  if (host) safeSend(host,{type:'select',ids:on()?options.ids:[]});
}
function accept(row) {
  if (row?.type==='status' && ['connecting','offline','online'].includes(row.state)) {
    if (row.state==='online') retryMs=1500;
    setState(row.state);
  } else if (row?.type==='rooms' && Array.isArray(row.rooms)) {
    rooms=row.rooms.filter(r=>valid(r?.id) && typeof r.name==='string').slice(0,2000)
      .map(r=>({id:r.id,name:r.name.slice(0,200)}));
    update('rooms');
  } else if (row?.type==='message' && on() && options.ids.includes(row.room)
      && valid(row.id) && typeof row.text==='string' && Number.isSafeInteger(row.ts)
      && !history.some(m=>m.id===row.id)) {
    const item={id:row.id,room:row.room,name:String(row.name||'').slice(0,200),
      sender:String(row.sender||'').slice(0,256),ts:row.ts,text:row.text.slice(0,32768)};
    history=[item,...history].slice(0,60);
    update('add',item);
  }
}
function schedule() {
  if (!wanted()) return;
  setState('missing');
  clearTimeout(retry);
  retry=setTimeout(()=>{retry=null;sync();},retryMs);
  retryMs=Math.min(20000,retryMs*2);
}
function sync() {
  if (!wanted()) {
    clearTimeout(retry); retry=null;
    if (host) {const old=host;host=null;old.disconnect();}
    history=[];rooms=[];state='idle';
  } else if (!host && !retry) {
    state='connecting';
    try {
      const h=host=chrome.runtime.connectNative(NATIVE);
      h.onMessage.addListener(m=>{if(h===host)accept(m);});
      h.onDisconnect.addListener(()=>{
        void chrome.runtime.lastError;
        if (host===h) {host=null;schedule();}
      });
      subscribe();
    } catch {host=null;schedule();}
  }
  update();
}
let writing=false;
async function save(v, data) {
  const s=sites.get(v.tab);
  if (writing || !s || s.kind!=='monitor' || s.settings!==v.ticket || !Array.isArray(data.ids)) return;
  const allowed=new Set([...options.ids,...rooms.map(r=>r.id)]);
  const ids=[...new Set(data.ids.filter(id=>valid(id) && allowed.has(id)))];
  if (ids.length>200 || ids.length!==data.ids.length || (!data.monitor && !data.gmgn && ids.length)) {
    safeSend(v.port,{type:'error'});return;
  }
  const column=s.columns.includes(data.column) || data.column===options.column ? data.column : 'main';
  const prefs={ids,paused:data.paused===true,monitor:data.monitor===true,gmgn:data.gmgn===true,column};
  writing=true;
  try {
    await prefsStore(prefs);
    options=prefs;
    history=on()?history.filter(m=>ids.includes(m.room)):[];
    subscribe();sync();safeSend(v.port,{type:'saved'});
  } catch {safeSend(v.port,{type:'error'});}
  finally {writing=false;}
}
function top(port, sender) {
  const u=new URL(sender.url);
  const kind=origin985.has(u.origin)?'monitor':u.origin==='https://gmgn.ai'?'gmgn':null;
  if (!kind || sender.frameId!==0 || (kind==='monitor' && !/^\/(?:index\.html|terminal\/?(?:index\.html)?)?$/.test(u.pathname))) return port.disconnect();
  const tab=sender.tab.id;
  const s={port,kind,columns:['main'],lang:'en'};
  sites.set(tab,s);
  port.onMessage.addListener(async m=>{
    await ready;
    if (sites.get(tab)!==s) return;
    if (m.type==='info') {
      s.lang=m.lang==='zh'?'zh':'en';
      s.columns=['main',...(m.columns||[]).filter(id=>id!=='main' && /^(main|side|third|col\d+)(-bottom)?$/.test(id)).slice(0,30)];
      update('status');
    } else if (m.type==='bind' && (m.role==='feed' || (m.role==='settings' && kind==='monitor'))
        && /^[\da-f]{32}$/.test(m.ticket)) {
      if(m.role==='settings' && retry) {clearTimeout(retry);retry=null;}
      s[m.role]=m.ticket;
      safeSend(port,m);if(m.role==='settings')sync();
    } else if (m.type==='drop' && ['settings','feed'].includes(m.role) && s[m.role]===m.ticket) {
      delete s[m.role];if(m.role==='settings')sync();
    }
  });
  port.onDisconnect.addListener(()=>{
    void chrome.runtime.lastError;
    if (sites.get(tab)===s) {
      sites.delete(tab);clearTimeout(release);release=setTimeout(sync,1200);
    }
  });
  ready.then(()=>{ if(sites.get(tab)===s)sync(); });
}
function frame(port,sender) {
  const tab=sender.tab.id, s=sites.get(tab);
  if (!sender.frameId || sender.url.split('#')[0]!==PANEL || !s) return port.disconnect();
  let view;
  port.onMessage.addListener(async m=>{
    await ready;
    if (sites.get(tab)!==s) return port.disconnect();
    if (!view) {
      if (m.type!=='hello'|| !['settings','feed'].includes(m.role) || !m.ticket || m.ticket!==s[m.role]) return port.disconnect();
      view={port,tab,role:m.role,ticket:m.ticket};
      views.set(port,view);sendView(view);return;
    }
    if (view.ticket!==s[view.role]) return port.disconnect();
    if (m.type==='size' && view.role==='feed') {
      if(Number.isFinite(m.height))safeSend(s.port,{type:'size',height:Math.min(310,Math.max(30,m.height))});
    } else if (view.role==='settings' && s.kind==='monitor') {
      if(m.type==='save') await save(view,m);
      if(m.type==='clear') {history=[];update();safeSend(port,{type:'cleared'});}
      if(m.type==='close') safeSend(s.port,{type:'close'});
    }
  });
  port.onDisconnect.addListener(()=>{void chrome.runtime.lastError; views.delete(port);});
}
chrome.runtime.onConnect.addListener(port=>{
  if(!['wx985-mount','wx985-panel'].includes(port.name))return;
  const s=port.sender;
  if(s?.id!==chrome.runtime.id || !s.tab?.id || s.tab.incognito || !s.url)return port.disconnect();
  if(port.name==='wx985-mount')top(port,s);
  else if(port.name==='wx985-panel')frame(port,s);
  else port.disconnect();
});

// Attach only this module on upgrade. Do not reload trading pages or repeat
// the trading / market content scripts when a new version is installed.
chrome.runtime.onInstalled.addListener(async()=>{
  try {
    const tabs=await chrome.tabs.query({url:["https://985monitor.xyz/*", "https://www.985monitor.xyz/*", "https://985.nz/*", "https://www.985.nz/*", "https://gmgn.ai/*"]});
    await Promise.allSettled(tabs.filter(t=>!t.incognito && Number.isInteger(t.id)).map(t=>
      chrome.scripting.executeScript({target:{tabId:t.id},files:['wechat-local/mount.js']})));
  } catch {} // Restored / discarded tabs load via manifest.
});
})();
