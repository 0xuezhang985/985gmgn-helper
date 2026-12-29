(() => {
'use strict';

// Web pages never receive group names, senders or message bodies. Only the GMGN isolated renderer gets a display name for CA hits.
const NATIVE = 'com.monitor985.wechat_local';
const PANEL = chrome.runtime.getURL('wechat-local/panel.html');
const origin985 = new Set(['https://985monitor.xyz','https://www.985monitor.xyz','https://985.nz','https://www.985.nz']);
const sites = new Map();
const views = new Map();
let options = { ids: [], people: [], caOnly: false, addresses: [], paused: false, monitor: true, gmgn: true, column: 'main' };
let members=[],peopleReady=false;
const valid = id => typeof id === 'string' && /^[a-f0-9]{16,128}$/i.test(id);
// Match addresses, not pieces of transaction hashes. Validate decoded SOL length;
// a ticker suffix or the word "CA" alone is not evidence of an address.
const b58='123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';
const isEvm=x=>/^0x[a-f0-9]{40}$/i.test(x);
const addrKey=x=>isEvm(x)?x.toLowerCase():x;
function validAddress(x) {
  if(typeof x!=='string')return false;
  if(isEvm(x))return !/^0x0{40}$/i.test(x);
  if(!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(x))return false;
  let n=0n;
  for(const c of x)n=n*58n+BigInt(b58.indexOf(c));
  return n!==0n && x.match(/^1*/)[0].length+Math.ceil(n.toString(16).length/2)===32;
}
function extractCA(text) {
  const found=new Map();
  for(const m of text.matchAll(/(?<![a-zA-Z0-9_])(?:0[xX][0-9a-fA-F]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})(?![a-zA-Z0-9_])/g)) {
    if(/(?:\/(?:address|account|wallet|tx|transaction)|(?:wallet|maker|owner)=)\/?$/i.test(text.slice(Math.max(0,m.index-22),m.index)))continue;
    const x=m[0],k=addrKey(x);
    if(!found.has(k)&&validAddress(x)&&(!options.addresses.length || options.addresses.includes(k)))found.set(k,x);
    if(found.size>=50)break;
  }
  return [...found.values()];
}
const inScope=(room,person)=>options.ids.includes(room)||options.people.some(p=>p.id===person&&(p.room==='*'||p.room===room));
// Separate address history so ordinary chatter cannot evict CA rows.
// The content script receives only the card fields; no room, stable ID or body.
let mentions=[];
const avatars=new Map();
function sendCA(s) {
  const rows=show(s)?mentions.map(({key,ts,ca,sender})=>({key,ts,ca,sender})):[];
  safeSend(s.port,{type:'ca',rows});
  if(!rows.length){s.portraits=new Map();return;}
  const fresh=new Map(),batch=new Map();
  for(const {key,person} of mentions){
    const data=avatars.get(person);
    if(!data)continue;
    fresh.set(key,data);
    if(s.portraits?.get(key)===data)continue;
    if(!batch.has(data))batch.set(data,[]);
    batch.get(data).push(key);
  }
  s.portraits=fresh;
  for(const [data,keys] of batch)safeSend(s.port,{type:'ca-avatar',keys,data});
}
function pruneAvatars(){
  const used=new Set([...history,...mentions].map(m=>m.person));
  for(const person of avatars.keys())if(!used.has(person))avatars.delete(person);
}
function resetFeed(){history=[];mentions=[];avatars.clear();}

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
const on = () => (options.ids.length > 0 || options.people.length > 0) && !options.paused && (options.monitor || options.gmgn);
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
    safeSend(v.port,{...base,type,options,rooms,members,peopleReady,columns:s.columns});
  } else if (show(s)) {
    if (type==='rooms') return;
    safeSend(v.port,{...base,type, history:type==='snapshot'?history:undefined,avatars:type==='snapshot'?Object.fromEntries(avatars):undefined,item});
  } else safeSend(v.port,{type:'snapshot',history:[],...base});
}
function update(type='snapshot',item=null) {
  if (type!=='add' && type!=='rooms') for (const s of sites.values()) sendLayout(s);
  if(type==='snapshot' || (type==='add'&&item.cas.length))for(const s of sites.values())if(s.kind==='gmgn')sendCA(s);
  for (const v of views.values()) sendView(v,type,item);
}
function setState(value) {
  if (value!==state) {state=value;update('status');}
}
function subscribe() {
  if (host) safeSend(host,{type:'select',ids:on()?options.ids:[],people:on()?options.people:[],avatars:on()});
}
function accept(row) {
  if (row?.type==='status' && ['connecting','offline','online'].includes(row.state)) {
    if (row.state==='online') retryMs=1500;
    setState(row.state);
  } else if (row?.type==='rooms' && Array.isArray(row.rooms)) {
    rooms=row.rooms.filter(r=>valid(r?.id) && typeof r.name==='string').slice(0,2000)
      .map(r=>({id:r.id,name:r.name.slice(0,200)}));
    update('rooms');
  } else if (row?.type==='members' && Array.isArray(row.members)) {
    members=row.members.filter(p=>valid(p?.id)&&valid(p.room)&&typeof p.name==='string')
      .slice(0,500).map(p=>({id:p.id,room:p.room,name:p.name.slice(0,256)}));
    peopleReady=true;
    update('rooms');
  } else if (row?.type==='avatar' && on() && valid(row.person) && valid(row.room) &&
      inScope(row.room,row.person) && typeof row.data==='string' && row.data.length<132000 &&
      /^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/]+={0,2}$/i.test(row.data)) {
    if(!history.some(m=>m.person===row.person) && !mentions.some(m=>m.person===row.person))return;
    avatars.set(row.person,row.data);
    for(const v of views.values()){
      const s=sites.get(v.tab);
      if(v.role==='feed'&&s?.kind==='monitor'&&s.feed===v.ticket&&show(s))
        safeSend(v.port,{type:'avatar',person:row.person,data:row.data});
    }
    if(mentions.some(m=>m.person===row.person))
      for(const s of sites.values())if(s.kind==='gmgn'&&show(s))sendCA(s);
  } else if (row?.type==='message' && on() && valid(row.room) && inScope(row.room,row.person)
      && valid(row.id) && typeof row.text==='string' && Number.isSafeInteger(row.ts)
      && row.ts>0 && !history.some(m=>m.id===row.id) && !mentions.some(m=>m.id===row.id)) {
    const text=row.text.slice(0,32768),cas=extractCA(text);
    if(!cas.length && (options.caOnly || options.addresses.length || !options.monitor))return;
    const item={id:row.id,room:row.room,person:valid(row.person)?row.person:'',ts:row.ts,cas};
    item.sender=String(row.sender||'').slice(0,256);
    if(options.gmgn && cas.length){
      const {id,person,ts,room,sender}=item;
      const batch=cas.map(ca=>({id,person,ts,room,sender,ca,key:'wx-'+crypto.randomUUID()}));
      mentions=[...batch,...mentions].slice(0,40);
    }
    if(options.monitor) {
      Object.assign(item,{name:String(row.name||'').slice(0,200),text});
      history=[item,...history].slice(0,60);
    }
    pruneAvatars();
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
    resetFeed();rooms=[];members=[];peopleReady=false;state='idle';
  } else if (!host && !retry) {
    state='connecting';
    try {
      const h=host=chrome.runtime.connectNative(NATIVE);
      h.onMessage.addListener(m=>{if(h===host)accept(m);});
      h.onDisconnect.addListener(()=>{
        void chrome.runtime.lastError;
        if (host===h) {host=null;peopleReady=false;members=[];schedule();}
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
  const reject=reason=>safeSend(v.port,{type:'error',reason});
  const people=[],known=new Set(options.people.map(p=>p.room+':'+p.id)),added=new Set();
  for(const p of members) { known.add(p.room+':'+p.id);known.add('*:'+p.id); }
  if(!Array.isArray(data.people)||data.people.length>200)return reject('members');
  for(const p of data.people) {
    if(!valid(p?.id)||!(p.room==='*'||valid(p.room)))return reject('members');
    const key=p.room+':'+p.id;
    if(!known.has(key)||added.has(key))return reject('members');
    added.add(key);people.push({id:p.id,room:p.room});
  }
  if(!Array.isArray(data.addresses)||data.addresses.length>50||!data.addresses.every(validAddress))return reject('address');
  const addresses=[...new Set(data.addresses.map(addrKey))];
  if(ids.length>200 || ids.length!==data.ids.length ||
      (data.monitor!==true && data.gmgn!==true && (ids.length||people.length)))return reject('scope');
  const column=s.columns.includes(data.column) || data.column===options.column ? data.column : 'main';
  const prefs={ids,people,caOnly:data.caOnly===true,addresses,paused:data.paused===true,monitor:data.monitor===true,gmgn:data.gmgn===true,column};
  writing=true;
  try {
    await prefsStore(prefs);
    const reset=JSON.stringify(options.addresses)!==JSON.stringify(prefs.addresses);
    options=prefs;
    history=on()&&prefs.monitor&&!reset?history.filter(m=>inScope(m.room,m.person)&&(!prefs.caOnly||m.cas.length)):[];
    mentions=on()&&prefs.gmgn&&!reset?mentions.filter(m=>inScope(m.room,m.person)):[];
    pruneAvatars();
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
    } else if (m.type==='bind' && kind==='monitor' && (m.role==='feed' || (m.role==='settings' && kind==='monitor'))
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
  if (!sender.frameId || sender.url.split('#')[0]!==PANEL || !s || s.kind!=='monitor') return port.disconnect();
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
      if(Number.isFinite(m.height))safeSend(s.port,{type:'size',height:Math.min(700,Math.max(0,m.height))});
    } else if (view.role==='settings' && s.kind==='monitor') {
      if(m.type==='save') await save(view,m);
      if(m.type==='clear') {resetFeed();update();safeSend(port,{type:'cleared'});}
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
