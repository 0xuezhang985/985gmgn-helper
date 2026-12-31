(() => {
'use strict';

// Web pages never receive group names, senders or message bodies. Only the GMGN isolated renderer gets a display name for CA hits.
const NATIVE = 'com.monitor985.wechat_local';
const PANEL = chrome.runtime.getURL('wechat-local/panel.html');
const origin985 = new Set(['https://985monitor.xyz','https://www.985monitor.xyz','https://985.nz','https://www.985.nz']);
const sites = new Map();
const views = new Map();
let options = { ids: [], people: [], remember:false, caOnly: false, addresses: [], paused: false, monitor: true, gmgn: true, column: 'main' };
let members=[],peopleReady=false,firstReady=false,directory=[],directoryTimer;
const modes=new Set(['all','focus','quiet','hot','ca','first']);
const important=mode=>mode==='hot'||mode==='focus';
const normalized=p=>modes.has(p?.mode)?p.mode:'all';
// Keep group-wide opt-ins additive. A narrower CA rule must not silence the entire group.
function modeFor(room,person){
  const matches=options.people.filter(p=>p.id===person && (p.room===room || p.room==='*'));
  if(!matches.length)return 'all';
  const mode=normalized(matches.find(p=>p.room===room)||matches[0]);
  if(options.ids.includes(room) && ['hot','ca','first'].includes(mode))return mode==='hot'?'hotGroup':'all';
  return mode;
}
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
  const rows=show(s)?mentions.map(({key,ts,ca,sender,mode})=>({key,ts,ca,sender,mode})):[];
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
function prefsStore(value,key='selection') {
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open('gdh-local-wechat',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('prefs');
    request.onerror=()=>reject(request.error);
    request.onsuccess=()=>{
      const db=request.result;
      const tx=db.transaction('prefs',value?'readwrite':'readonly');
      const store=tx.objectStore('prefs');
      const op=value?store.put(value,key):store.get(key);
      tx.oncomplete=()=>{db.close();resolve(op.result);};
      tx.onabort=()=>{db.close();reject(tx.error);};
    };
  });
}
// Optional, profile-local directory of display aliases. Never included in either site's feed.
const ready = Promise.all([prefsStore(),prefsStore(null,'directory')]).then(([prefs,catalog])=>{
  if (Array.isArray(prefs?.ids))options={...options,...prefs,ids:prefs.ids.filter(valid).slice(0,200)};
  if(options.remember && Array.isArray(catalog))directory=catalog.filter(m=>valid(m?.id)&&valid(m.room)&&typeof m.name==='string'&&Number.isFinite(m.ts));
  trimDirectory();
}).catch(()=>{}); // Storage denied: opt out, and report a failure on save.
function trimDirectory(){
  const after=Date.now()-30*86400000;
  directory=directory.filter(m=>m.ts>=after).slice(-15000);
}
const directoryKey=m=>m.id+':'+m.room+':'+m.name;
function rememberMembers(){
  if(!options.remember || options.paused || !members.length)return;
  const now=Date.now(),groups=new Map(rooms.map(r=>[r.id,r.name]));
  const newer=new Map(members.map(m=>[directoryKey(m),{...m,group:groups.get(m.room)||'',ts:now}]));
  directory=directory.filter(m=>!newer.has(directoryKey(m))).concat([...newer.values()]);
  trimDirectory();
  // Write at most once per minute while new speakers arrive, not on every chat message.
  if(!directoryTimer)directoryTimer=setTimeout(flushDirectory,60000);
}
function flushDirectory(){
  clearTimeout(directoryTimer);directoryTimer=null;
  if(options.remember) prefsStore(directory,'directory').catch(()=>{});
}
let host, retry, release, retryMs = 1500, state = 'idle', rooms = [], history = [];
const safeSend = (port,data) => { try { port.postMessage(data); } catch {} };
const on = () => (options.ids.length > 0 || options.people.length > 0) && !options.paused && (options.monitor || options.gmgn);
const show = s => on() && options[s.kind];
// Each monitor tab has its own tracked index. GMGN only receives exact
// addresses already allowed for its CA feed, never message or account data.
function watchCoins(s,cas){
  const signature=cas.join(',');
  if(s.coinSignature===signature)return;
  s.coinSignature=signature;
  safeSend(s.port,{type:'coin-watch',cas});
}
function syncCoinLookups(){
  const pending=new Set();
  const tabs=[...sites.values()];
  const target=options.gmgn && tabs.find(s=>s.kind==='gmgn' && s.lookup && show(s));
  if(target){
    const allowed=new Set(mentions.map(m=>addrKey(m.ca)));
    for(const s of tabs)if(s.kind==='monitor' && s.feed && show(s)){
      for(const [ca,entry] of s.coins){
        if(!entry.local || !allowed.has(ca))continue;
        if(!entry.local.length || entry.local.some(r=>!r.name||!r.symbol||!r.logo||!r.mc))pending.add(ca);
      }
    }
  }
  for(const s of tabs)if(s.kind==='gmgn')watchCoins(s,s===target?[...pending]:[]);
}
function setVisibleCoins(s,cas){
  const wanted=new Set(cas);
  for(const ca of s.coins.keys())if(!wanted.has(ca))s.coins.delete(ca);
  for(const ca of wanted)if(!s.coins.has(ca)){
    // Another 985 tab can already be watching this CA. Share only its GMGN
    // result, never the account-scoped tracker data from that tab.
    const entry={};
    for(const other of sites.values()){
      const remote=other.coins.get(ca)?.remote;
      if(remote){entry.remote=remote;break;}
    }
    s.coins.set(ca,entry);
  }
  watchCoins(s,[...s.coins.keys()]);
  syncCoinLookups();
}
function sendCoin(s,ca,entry){
  const rows=new Map();
  // Never fill a missing field from a different chain, even for identical CAs.
  for(const item of [...(entry.remote||[]),...(entry.local||[])]){
    const old=rows.get(item.chain);
    rows.set(item.chain,{chain:item.chain,name:item.name||old?.name||'',symbol:item.symbol||old?.symbol||'',
      logo:item.logo||old?.logo||'',mc:item.mc||old?.mc||0});
  }
  const coins=[...rows.values()].sort((a,b)=>b.mc-a.mc);
  for(const view of views.values())if(view.tab===s.port.sender.tab.id && view.role==='feed' && view.ticket===s.feed)
    safeSend(view.port,{type:'coin-meta',ca,coins});
}
function receiveCoin(s,{ca,rows}){
  if(!show(s)||!validAddress(ca)||!Array.isArray(rows))return;
  // Reuse the tracker's chain, text, logo origin and market-cap validation.
  const safe=GdhMonitorFeedFilters.mergeTracked([],rows.slice(0,24).map(({chain,name,symbol,logo,mc})=>
    ({chain,name,symbol,logo,mc,address:ca})),Date.now());
  if(s.kind==='monitor'){
    const entry=s.coins.get(ca);
    if(!entry)return;
    entry.local=safe;
    sendCoin(s,ca,entry);
    syncCoinLookups();
  }else if(mentions.some(row=>addrKey(row.ca)===ca)){
    for(const tab of sites.values()){
      const entry=tab.coins.get(ca);
      if(!entry || !tab.feed || !show(tab))continue;
      entry.remote=safe;
      sendCoin(tab,ca,entry);
    }
  }
}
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
    if(!v.sentDirectory)trimDirectory();
    const catalog=v.sentDirectory?undefined:directory;
    v.sentDirectory=true;
    safeSend(v.port,{...base,type,options,rooms,members,peopleReady,firstReady,catalog,columns:s.columns});
  } else if (show(s)) {
    if (type==='rooms') return;
    safeSend(v.port,{...base,type, history:type==='snapshot'?history:undefined,avatars:type==='snapshot'?Object.fromEntries(avatars):undefined,item});
  } else safeSend(v.port,{type:'snapshot',history:[],...base});
}
function update(type='snapshot',item=null) {
  if (type!=='add' && type!=='rooms') for (const s of sites.values()) sendLayout(s);
  if(type==='snapshot' || (type==='add'&&item.cas.length))for(const s of sites.values())if(s.kind==='gmgn')sendCA(s);
  for (const v of views.values()) sendView(v,type,item);
  if(type==='snapshot'){
    for(const s of sites.values())if(s.kind==='monitor'){
      if(!show(s))setVisibleCoins(s,[]);
      else if(!options.gmgn)for(const [ca,entry] of s.coins){
        if(entry.remote){delete entry.remote;sendCoin(s,ca,entry);}
      }
    }
    syncCoinLookups();
  }
}
function setState(value) {
  if (value!==state) {state=value;update('status');}
}
function subscribe() {
  if(!host)return;
  const people=on()?options.people.map(({room,id})=>({room,id})):[];
  const msg={type:'select',ids:on()?options.ids:[],people,avatars:on()};
  if(on() && firstReady && options.people.some(p=>p.mode==='first'))msg.first=true;
  safeSend(host,msg);
}
function accept(row) {
  if (row?.type==='status' && ['connecting','offline','online'].includes(row.state)) {
    if(row.first===true && !firstReady){firstReady=true;subscribe();update('rooms');}
    if (row.state==='online') retryMs=1500;
    setState(row.state);
  } else if (row?.type==='rooms' && Array.isArray(row.rooms)) {
    rooms=row.rooms.filter(r=>valid(r?.id) && typeof r.name==='string').slice(0,2000)
      .map(r=>({id:r.id,name:r.name.slice(0,200)}));
    update('rooms');
  } else if (row?.type==='members' && Array.isArray(row.members)) {
    members=row.members.filter(p=>valid(p?.id)&&valid(p.room)&&typeof p.name==='string')
      .slice(0,500).map(p=>({id:p.id,room:p.room,name:p.name.slice(0,256)}));
    peopleReady=true;rememberMembers();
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
    let text=row.text.slice(0,32768),cas=extractCA(text),mode=modeFor(row.room,row.person);
    if(mode==='hotGroup')mode=cas.length?'hot':'all';
    if(mode==='first'){
      if(!firstReady || !Array.isArray(row.firstCas))return;
      const fresh=new Set(row.firstCas);
      const filtered=cas.filter(ca=>fresh.has(addrKey(ca)));
      if(filtered.length!==cas.length)text=filtered.join('\n');
      cas=filtered;
    }
    if(!cas.length && ['hot','ca','first'].includes(mode))return;
    if(!cas.length && (options.caOnly || options.addresses.length || !options.monitor))return;
    const item={id:row.id,room:row.room,person:valid(row.person)?row.person:'',ts:row.ts,cas,mode};
    item.sender=String(row.sender||'').slice(0,256);
    if(options.gmgn && cas.length){
      const {id,person,ts,room,sender}=item;
      const batch=cas.map(ca=>({id,person,ts,room,sender,mode,ca,key:'wx-'+crypto.randomUUID()}));
      mentions=[...batch,...mentions].slice(0,40);
    }
    if(options.monitor) {
      Object.assign(item,{name:String(row.name||'').slice(0,200),text});
      history=[item,...history].slice(0,60);
    }
    pruneAvatars();
    update('add',item);
    // Only new hits get a temporary visual notification, never history, avatar changes or reconnects.
    if(important(mode) && Math.abs(Date.now()-row.ts)<90000){
      for(const s of sites.values())if(show(s) && (s.kind==='monitor'||cas.length)){
        safeSend(s.port,s.kind==='gmgn'?{type:'highlight',ca:cas[0],sender:item.sender}:{type:'highlight',hasCA:!!cas.length});
      }
    }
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
    if(directoryTimer)flushDirectory();
    resetFeed();rooms=[];members=[];peopleReady=false;state='idle';
  } else if (!host && !retry) {
    state='connecting';
    try {
      firstReady=false;
      const h=host=chrome.runtime.connectNative(NATIVE);
      h.onMessage.addListener(m=>{if(h===host)accept(m);});
      h.onDisconnect.addListener(()=>{
        void chrome.runtime.lastError;
        if (host===h) {host=null;peopleReady=false;firstReady=false;members=[];schedule();}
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
  for(const p of directory)known.add('*:'+p.id);
  for(const p of members) { known.add(p.room+':'+p.id);known.add('*:'+p.id); }
  if(!Array.isArray(data.people)||data.people.length>200)return reject('members');
  for(const p of data.people) {
    if(!valid(p?.id)||!(p.room==='*'||valid(p.room)))return reject('members');
    const key=p.room+':'+p.id;
    if(!known.has(key)||added.has(key))return reject('members');
    if(p.mode!==undefined && !modes.has(p.mode))return reject('members');
    const rule={id:p.id,room:p.room,mode:normalized(p)};
    if(data.remember===true){
      const match=m=>m.id===p.id && (p.room==='*'||m.room===p.room);
      const name=members.find(match)?.name||directory.findLast(match)?.name||options.people.find(match)?.name;
      if(name)rule.name=name;
    }
    added.add(key);people.push(rule);
  }
  if(!Array.isArray(data.addresses)||data.addresses.length>50||!data.addresses.every(validAddress))return reject('address');
  const addresses=[...new Set(data.addresses.map(addrKey))];
  if(ids.length>200 || ids.length!==data.ids.length ||
      (data.monitor!==true && data.gmgn!==true && (ids.length||people.length)))return reject('scope');
  const column=s.columns.includes(data.column) || data.column===options.column ? data.column : 'main';
  const prefs={ids,people,remember:data.remember===true,caOnly:data.caOnly===true,addresses,paused:data.paused===true,monitor:data.monitor===true,gmgn:data.gmgn===true,column};
  writing=true;
  try {
    if(!prefs.remember && options.remember){
      clearTimeout(directoryTimer);directoryTimer=null;
      await prefsStore([],'directory');
      directory=[];
      for(const v of views.values())v.sentDirectory=false;
    }
    await prefsStore(prefs);
    const reset=JSON.stringify(options.addresses)!==JSON.stringify(prefs.addresses);
    const enabling=prefs.remember && !options.remember;
    options=prefs;
    if(enabling){rememberMembers();flushDirectory();}
    const unchanged=m=>{
      const mode=modeFor(m.room,m.person);
      return m.mode===(mode==='hotGroup'?(m.ca||m.cas?.length?'hot':'all'):mode);
    };
    history=on()&&prefs.monitor&&!reset?history.filter(m=>inScope(m.room,m.person)&&unchanged(m)&&(!prefs.caOnly||m.cas.length)):[];
    mentions=on()&&prefs.gmgn&&!reset?mentions.filter(m=>inScope(m.room,m.person)&&unchanged(m)):[];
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
  const s={port,kind,columns:['main'],lang:'en',coins:new Map()};
  sites.set(tab,s);
  port.onMessage.addListener(async m=>{
    await ready;
    if (sites.get(tab)!==s) return;
    if (m.type==='coin-meta')return receiveCoin(s,m);
    if (m.type==='info') {
      if(kind==='gmgn')s.lookup=!!m.lookup;
      s.lang=m.lang==='zh'?'zh':'en';
      s.columns=['main',...(m.columns||[]).filter(id=>id!=='main' && /^(main|side|third|col\d+)(-bottom)?$/.test(id)).slice(0,30)];
      update('status');
      if(kind==='gmgn')syncCoinLookups();
    } else if (m.type==='bind' && kind==='monitor' && (m.role==='feed' || (m.role==='settings' && kind==='monitor'))
        && /^[\da-f]{32}$/.test(m.ticket)) {
      if(m.role==='settings' && retry) {clearTimeout(retry);retry=null;}
      if(m.role==='feed')setVisibleCoins(s,[]);
      s[m.role]=m.ticket;
      safeSend(port,m);if(m.role==='settings')sync();
    } else if (m.type==='drop' && ['settings','feed'].includes(m.role) && s[m.role]===m.ticket) {
      delete s[m.role];if(m.role==='settings')sync();
      if(m.role==='feed')setVisibleCoins(s,[]);
    }
  });
  port.onDisconnect.addListener(()=>{
    void chrome.runtime.lastError;
    if (sites.get(tab)===s) {
      sites.delete(tab);syncCoinLookups();clearTimeout(release);release=setTimeout(sync,1200);
    }
  });
  ready.then(()=>{ if(sites.get(tab)===s)sync(); });
}
// Use the authenticated 985 mount for the same address lookup and tab routing as
// regular cards. The frame only supplies an address, never a URL or chat text.
async function openFeedCA(view,s,{ca,chain}){
  const current=()=>views.get(view.port)===view && sites.get(view.tab)===s &&
    view.ticket===s.feed && show(s) && history.some(item=>item.cas.includes(ca));
  if(!validAddress(ca)||!current())return {failed:true};
  const address=addrKey(ca),sender=s.port.sender;
  const hit=isEvm(address)?await lookupMonitorAddress({address},sender):{type:'token',chains:['sol']};
  if(!current() || (chain!==undefined && !hit?.chains.includes(chain)))return {failed:true};
  if(!hit){
    await chrome.tabs.create({windowId:sender.tab.windowId,url:'https://dexscreener.com/search?q='+address});
    return {};
  }
  if(!chain && hit.chains.length>1)return {chains:hit.chains,wallet:hit.type==='address'};
  const base='https://gmgn.ai/'+(chain||hit.chains[0]);
  if(hit.type==='address'){
    await chrome.tabs.create({windowId:sender.tab.windowId,url:base+'/address/'+address});
    return {};
  }
  const ok=await queueMonitorTrade({href:base+'/token/'+address},sender);
  return {failed:!ok};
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
    } else if (m.type==='visible-coins' && view.role==='feed' && show(s) && Array.isArray(m.cas)){
      const allowed=new Set(history.flatMap(item=>item.cas.map(addrKey)));
      setVisibleCoins(s,m.cas.filter(ca=>allowed.has(ca)).slice(0,60));
    } else if (m.type==='trade' && view.role==='feed') {
      const result=await openFeedCA(view,s,m).catch(()=>({failed:true}));
      safeSend(port,{type:'trade',ca:m.ca,...result});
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
