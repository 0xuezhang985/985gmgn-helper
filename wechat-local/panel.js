'use strict';
const [role,ticket]=location.hash.slice(1).split('.');
const port=chrome.runtime.connect({name:'wx985-panel'});
const $=id=>document.getElementById(id);
const settings=role==='settings';
const strings={
 title:['Local WeChat','本机微信'],device:['Local only','仅本机'], close:['Close','关闭'],
 column:['985 column','985 显示列'],where:['Show in','显示位置'], groups:['Groups','监控群聊'],
 none:['Deselect all','取消全选'],find:['Search recent groups','搜索近期活跃的群聊'],
 pause:['Pause monitoring','暂停监听'],clear:['Clear feed','清空本机消息'],save:['Save','保存'],
 privacy:['Only selected groups. No private chats. This browser profile shares these settings across accounts. The extension keeps up to 60 messages in memory.','仅接收勾选群的新消息，不含私聊。此浏览器配置下的账号共用选择，扩展只在内存保留最近 60 条。'],
 idle:['Not running','未启动'],online:['Connected','本机已连接'],connecting:['Connecting…','正在连接…'],
 offline:['Source unavailable','本地消息源未连接'],missing:['Helper unavailable','本机助手未连接'],
 onlineHint:['Recent groups appear here as they become active. Old messages are not imported.','这里列出近期活跃群；未出现的群收到新消息后会自动加入列表。不补推旧消息。'],
 missingHint:['Windows: install the local reader for your authorized feed. No extra extension.','Windows 用户请先部署本机读取器，需已有获授权的消息源。无需另装扩展。'],
 offlineHint:['Check the authorized local feed on port 5678. Retrying automatically.','请检查本机 5678 端口的授权消息源，助手会自动重连。'],
 saved:['Saved on this device','已保存到本机'],cleared:['Feed cleared on both sites','已清空两端本机消息'],
 error:['Could not save. Check destinations and group selection (max 200).','保存失败，请检查显示位置和选群数量（最多 200 个）。'],
 noRooms:['No active groups yet','暂未发现活跃群'],notFound:['No matching groups','没有匹配的群聊'],
 unavailable:['Previously selected, inactive','已选，近期不活跃'],waiting:['Waiting for new messages','等待新消息'],member:['Group member','群成员'],
};
let lang='',state='',rooms=[],selected=new Set(),dirty=false,initialized=false,colSig='',lastSize=0,items=[];
const t=key=>strings[key]?.[lang==='zh'?1:0]||'';
function translate(next) {
 if(!next || next===lang)return;
 lang=next;
 document.documentElement.lang=lang==='zh'?'zh-CN':'en';
 document.querySelectorAll('[data-t]').forEach(e=>e.textContent=t(e.dataset.t));
 document.querySelectorAll('[data-label]').forEach(e=>e.setAttribute('aria-label',t(e.dataset.label)));
 $('version').textContent='v'+chrome.runtime.getManifest().version;
 $('search').placeholder=t('find');
}
function count() {
 $('count').textContent=lang==='zh'?('已选 '+selected.size+' / '+new Set([...rooms.map(r=>r.id),...selected]).size):selected.size+' selected';
}
function renderRooms(){
 const q=$('search').value.trim().toLowerCase(),list=$('rooms'),top=list.scrollTop;
 const map=new Map(rooms.map(r=>[r.id,r.name]));
 for(const id of selected)if(!map.has(id))map.set(id,t('unavailable')+' · '+id.slice(0,6));
 const names=new Set(),dups=new Set();
 for(const name of map.values()) {if(names.has(name))dups.add(name);names.add(name);}
 const fragment=document.createDocumentFragment();
 for(const [id,name] of [...map].sort(([a],[b])=>Number(selected.has(b))-Number(selected.has(a)))){
   if(q && !name.toLowerCase().includes(q))continue;
   const label=document.createElement('label'),input=document.createElement('input');
   input.type='checkbox';input.checked=selected.has(id);
   input.onchange=()=>{
     if(input.checked)selected.add(id);else selected.delete(id);
     dirty=true;count();$('reply').textContent='';
   };
   label.append(input,document.createTextNode(name+(dups.has(name)?' · '+id.slice(0,6):'')));
   fragment.append(label);
 }
 if(!fragment.childNodes.length)fragment.append(empty(q?'notFound':'noRooms'));
 list.replaceChildren(fragment);list.scrollTop=top;count();
}
function empty(key) {
 const div=document.createElement('div');div.className='empty';div.textContent=t(key);return div;
}
function settingsView(m){
 if(!m.options)return;
 const prefs=m.options;
 const rebuild=!initialized || !dirty;
 if(rebuild){
  selected=new Set(prefs.ids);
  for(const k of ['monitor','gmgn','paused'])$(k).checked=prefs[k];
 }
 const current=rebuild?prefs.column:$('column').value;
 const cols=[...new Set([...m.columns,current])];
 const signature=lang+cols.join();
 if(signature!==colSig){
  $('column').replaceChildren(...cols.map(id=>{
    const prefix=id.split('-')[0],num=({main:1,side:2,third:3})[prefix]||prefix.slice(3);
    const sub=id.endsWith('-bottom');
    return new Option(lang==='zh'?'第 '+num+' 栏'+(sub?' · 下':''):'Column '+num+(sub?' · Lower':''),id);
  }));
  colSig=signature;
 }
 $('column').value=current;$('column').disabled=!$('monitor').checked;
 rooms=m.rooms;
 $('status').textContent=t(state);
 $('install').hidden=state!=='missing';
 $('hint').textContent=t(state==='offline'||state==='missing'?state+'Hint':'onlineHint');
 renderRooms();initialized=true;
 $('save').disabled=false;
}
function size(){
 const h=32+($('stream').hidden?0:Math.min(242,$('stream').scrollHeight));
 if(h!==lastSize){lastSize=h;port.postMessage({type:'size',height:h});}
}
function feedView(){
 const stream=$('stream'),top=stream.scrollTop,h=stream.scrollHeight;
 $('live').textContent=state==='online'?String(items.length):t(state);
 const fragment=document.createDocumentFragment();
 let last,article;
 for(const item of items){
   if(!last || item.room!==last.room || last.sender!==item.sender || !item.sender || Math.abs(item.ts-last.ts)>90000) {
     article=document.createElement('article');
     const by=document.createElement('div'),who=document.createElement('b'),group=document.createElement('span'),time=document.createElement('time');
     by.className='by';who.textContent=item.sender||t('member');who.title=who.textContent;
     group.textContent=item.name;group.title=item.name;
     time.textContent=new Date(item.ts).toTimeString().slice(0,8);
     by.append(who,group,time);article.append(by);fragment.append(article);
   }
   const body=document.createElement('div');body.className='body';body.dir='auto';body.textContent=item.text;
   article.append(body);last=item;
 }
 if(!items.length)fragment.append(empty('waiting'));
 stream.replaceChildren(fragment);
 stream.scrollTop=top>5?top+stream.scrollHeight-h:0;
 size();
}
port.onMessage.addListener(m=>{
 if(['saved','cleared','error'].includes(m.type)) {
   if(m.type==='saved'){dirty=false;renderRooms();}
   $('reply').textContent=t(m.type);$('save').disabled=false;return;
 }
 if(!m.lang)return;
 translate(m.lang);
 document.body.dataset.state=state=m.state;
 if(settings){$('settings').hidden=false;settingsView(m);}
 else{
   $('feed').hidden=false;
   if(m.type==='add')items=[m.item,...items].slice(0,60);
   if(m.type==='snapshot')items=m.history;
   feedView();
 }
});
port.onDisconnect.addListener(()=>{void chrome.runtime.lastError;items=[];rooms=[];document.body.replaceChildren();});
if(settings){
 $('save').disabled=true;
 $('settings').onchange=()=>{dirty=true;$('column').disabled=!$('monitor').checked;};
 $('close').onclick=()=>port.postMessage({type:'close'});
 document.onkeydown=e=>{if(e.key==='Escape')port.postMessage({type:'close'});};
 $('none').onclick=()=>{selected.clear();dirty=true;renderRooms();};
 $('clear').onclick=e=>{if(e.isTrusted)port.postMessage({type:'clear'});};
 $('save').onclick=e=>{
   if(!e.isTrusted || !initialized)return;
   $('save').disabled=true;
   port.postMessage({type:'save',ids:[...selected],monitor:$('monitor').checked,gmgn:$('gmgn').checked,
      column:$('column').value,paused:$('paused').checked});
 };
 $('search').oninput=renderRooms;
} else {
 $('toggle').onclick=()=>{
  $('stream').hidden=!$('stream').hidden;
  $('toggle').setAttribute('aria-expanded',String(!$('stream').hidden));
  $('chev').textContent=$('stream').hidden?'⌄':'⌃';size();
 };
 window.addEventListener('resize',size);
}
port.postMessage({type:'hello',role,ticket});
