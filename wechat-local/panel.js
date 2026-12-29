'use strict';
const [role,ticket]=location.hash.slice(1).split('.');
const port=chrome.runtime.connect({name:'wx985-panel'});
const $=id=>document.getElementById(id);
const settings=role==='settings';
const strings={
 title:['Local WeChat','本机微信'],close:['Close','关闭'],install:['Setup · SKILL.md ↗','安装 · SKILL.md ↗'],
 column:['985 column','985 显示列'],where:['Show in','显示位置'],sources:['Match any source','消息来源 · 满足任一项'],
 groups:['Groups','群聊'],whole:['Whole group','整群'],speakers:['Recent speakers','近期发言人'],
 pickerHint:['Click a group name to pick members. Counts and lists include only identifiable recent speakers.','点击群名展开选人。人数和列表仅含最近发过言且可识别的成员。'],
 globalPeople:['Follow across groups','跨群跟人'],membersOnly:['Selected only','只看指定成员'],
 global:['Global · all groups','全局 · 所有群'],none:['Deselect all','取消所有'],picked:['Selected speakers','已选发言人'],
 find:['Search groups','搜索近期活跃群'],findPerson:['Search by name or ID','搜索发言人或 ID'],remove:['Remove','取消'],
 globalHint:['Global speakers: all groups, no private chats. No need to select a group.','全局发言人覆盖所有群，不含私聊，无需勾选整群。'],
 roomHint:['Picks apply to this group only. Global rules still apply.','在此勾选的成员仅限本群，全局规则仍生效。'],
 coveredHint:['Whole group selected. Picking a member turns it off and keeps existing speaker rules.','已选整群。勾选成员会取消整群，保留已有选人规则。'],
 byGroup:['Included by group','整群已覆盖'],byGlobal:['Included globally','全局已覆盖'],
 upgrade:['Upgrade the local reader to 1.2.0 to pick speakers. See SKILL.md above.','请通过上方 SKILL.md 将本机读取器升级至 1.2.0，即可选择发言人。'],
 caOnly:['985: only messages containing a CA','985 只看含 CA 的消息'],
 gmgnHint:['GMGN shows caller and token for CA hits only. Only the address is queried on GMGN.','GMGN 只显示 CA、发言人和币资料，仅用地址查币，不发送聊天正文。'],
 addresses:['CA allowlist · both sites (optional)','指定 CA 白名单 · 两端可选'],
 format:['One per line, or separate with commas or spaces','一行一个，或用逗号、空格分隔'],
 addressHint:['Up to 50. Only filters selected groups or speakers. Leave blank for any CA.','最多 50 个，只过滤已选群或发言人的消息，不增加来源。留空不限制 CA。'],
 pause:['Pause monitoring','暂停监听'],clear:['Clear feed','清空本机消息'],save:['Save','保存'],
 privacy:['No private chats or backfill. Settings are shared within this browser profile. Up to 60 messages stay in memory.','不含私聊，不补推旧消息。此浏览器配置下的账号共用设置，扩展仅在内存保留最近 60 条。'],
 idle:['Not running','未启动'],online:['Connected','本机已连接'],connecting:['Connecting…','正在连接…'],
 offline:['Source unavailable','本地消息源未连接'],missing:['Helper unavailable','本机助手未连接'],
 missingHint:['Windows: install the local reader for your authorized feed. No extra extension.','Windows 用户请先部署本机读取器，需已有获授权的消息源。无需另装扩展。'],
 offlineHint:['Check the authorized local feed on port 5678. Retrying automatically.','请检查本机 5678 端口的授权消息源，助手会自动重连。'],
 saved:['Saved on this device','已保存到本机'],cleared:['Feed cleared on both sites','已清空两端本机消息'],
 pending:['Unsaved changes','有未保存的更改'],saving:['Saving…','正在保存…'],
 error:['Could not save. Check destinations and sources (max 200 whole groups).','保存失败，请检查显示位置和消息来源（整群最多 200 个）。'],
 address:['Check the CA format and limit of 50. Changes were not saved.','未保存，请检查 CA 格式，最多填写 50 个。'],
 members:['Could not save speaker rules. Check the selection and local reader version.','发言人规则未保存，请检查已选发言人和本机读取器版本。'],
 noRooms:['No active groups yet','暂未发现活跃群'],noPeople:['No recent speakers in this scope','此范围暂无近期活跃发言人'],
 notFound:['No matches','没有匹配项'],inactiveGroup:['Inactive group','不活跃群'],inactivePerson:['Inactive speaker','不活跃发言人'],
 member:['Group member','群成员'],wechat:['WeChat','微信'],more:['More actions','更多操作'],
 context:['Context','上下文'],collapse:['Collapse','收起'],noEarlier:['No earlier messages from this group in memory.','内存中没有此群更早的消息。'],
 copyCard:['Copy text','复制正文'],now:['Just now','刚刚'],
 copy:['Copy','复制'],copied:['Copied','已复制'],manual:['Select to copy','请手动复制'],
};
let lang='',state='',dirty=false,saving=false,initialized=false,feedback='',colSig='';
let items=[],lastSize=-1,timeTimer,feedObserver;
const avatars=new Map(),expanded=new Set();
let rooms=new Map(),members=[],peopleReady=false,selected=new Set(),people=new Map();
let scope=''; // Closed, a room digest, or '*' for the explicit cross-group picker.
const memberNames=new Map(),roomCounts=new Map(),duplicateNames=new Set();
const t=key=>strings[key]?.[lang==='zh'?1:0]||'';
const keyOf=(id,room)=>room+':'+id;
const tail=id=>'…'+id.slice(-6);
function roomName(id){
 if(id==='*')return t('global');
 const name=rooms.get(id);
 return name && !duplicateNames.has(name)?name:(name||t('inactiveGroup'))+' '+tail(id);
}
function translate(next) {
 if(next===lang)return;
 lang=next;
 document.documentElement.lang=lang==='zh'?'zh-CN':'en';
 document.querySelectorAll('[data-t]').forEach(e=>e.textContent=t(e.dataset.t));
 document.querySelectorAll('[data-label]').forEach(e=>e.setAttribute('aria-label',t(e.dataset.label)));
 $('version').textContent='v'+chrome.runtime.getManifest().version;
 $('search').placeholder=t('find');
 $('personSearch').placeholder=t('findPerson');
 $('addresses').placeholder=t('format');
 $('reply').textContent=t(feedback);
}
function reply(key) {
 feedback=key;
 $('reply').className=['address','members','error'].includes(key)?'error':key;
 $('reply').textContent=t(key);
}
function changed() {
 dirty=true;
 reply('pending');
}
function addresses() {
 return [...new Set($('addresses').value.split(/[\s,，]+/).filter(Boolean))];
}
function countAddresses() {
 const n=addresses().length;
 $('addressCount').textContent=n+' / 50';
 $('addressCount').classList.toggle('invalid',n>50);
 $('addresses').setAttribute('aria-invalid',String(n>50));
}
function empty(key) {
 const div=document.createElement('div');div.className='empty';div.textContent=t(key);return div;
}
function unselectWhole(room){
 selected.delete(room);
 const input=$('whole-'+room);
 input.checked=false;input.disabled=!rooms.has(room);
}
function personChoice(id,room,name) {
 const key=keyOf(id,room),covered=room!=='*' && people.has(keyOf(id,'*'))?t('byGlobal'):'';
 const label=document.createElement('label'),input=document.createElement('input'),text=document.createElement('span');
 input.type='checkbox';input.value=id;input.checked=people.has(key);
 input.disabled=!!covered && !input.checked;
 input.onchange=()=>{
   if(input.checked){
     people.set(key,{id,room});
     if(selected.has(room))unselectWhole(room);
   }else people.delete(key);
   input.disabled=!!covered && !input.checked;
   changed();summary();
 };
 text.className='name';text.textContent=name;text.dir='auto';
 const suffix=covered?covered+' · '+tail(id):tail(id);
 label.title=name+' · '+suffix;
 label.append(input,text,el('span','tail',suffix));
 if(covered)label.className='covered';
 return label;
}
function showList(id,fragment,emptyKey) {
 const list=$(id),viewport=id==='rooms'?$('roomList'):list,top=viewport.scrollTop;
 if(!fragment.childNodes.length)fragment.append(empty(emptyKey));
 list.replaceChildren(fragment);viewport.scrollTop=top;
}
const scopeButton=room=>room==='*'?$('globalPeople'):$('toggle-'+room);
function showScope(next){
 if(scope!==next){
   if(scope)scopeButton(scope)?.setAttribute('aria-expanded','false');
   scope=next;
   $('personSearch').value='';
   $('people').scrollTop=0;
 }
 const picker=$('memberPicker');
 picker.hidden=!scope;
 picker.classList.toggle('global',scope==='*');
 if(scope){
   const button=scopeButton(scope);
   button.setAttribute('aria-expanded','true');
   picker.setAttribute('aria-labelledby',button.id);
 }else picker.removeAttribute('aria-labelledby');
 renderPeople();summary();
}
function toggleScope(room,event){
 showScope(scope===room?'':room);
 if(scope==='*')$('roomList').scrollTop=0;
 else if(scope)$('memberPicker').scrollIntoView({block:'nearest'});
 if(scope && event.detail===0)$('personSearch').focus({preventScroll:true});
}
function renderRooms(){
 // A snapshot can move newly selected groups to the top while a picker is open.
 const list=$('roomList'),picker=$('memberPicker'),y=picker.offsetTop-list.scrollTop;
 const inView=scope && y<list.clientHeight && y+picker.offsetHeight>0;
 const q=$('search').value.trim().toLowerCase(),fragment=document.createDocumentFragment();
 for(const id of new Set([...selected,...rooms.keys(),...roomCounts.keys()])){
   const name=roomName(id);
   if(q && !name.toLowerCase().includes(q) && !id.toLowerCase().includes(q))continue;
   const input=el('input','whole'),label=el('label','',t('whole'));
   input.type='checkbox';input.id='whole-'+id;input.value=id;
   input.checked=selected.has(id);input.disabled=!input.checked && !rooms.has(id);
   label.htmlFor=input.id;
   input.setAttribute('aria-label',t('whole')+' · '+name);
   input.onchange=()=>{
     if(input.checked)selected.add(id);else unselectWhole(id);
     changed();summary();
   };
   const title=rooms.get(id)||t('inactiveGroup');
   const button=el('button','room-toggle'),text=el('span','name',title);
   button.id='toggle-'+id;button.dataset.room=id;button.title=name;text.dir='auto';
   button.setAttribute('aria-expanded',String(scope===id));
   button.setAttribute('aria-controls','memberPicker');
   button.disabled=!peopleReady;
   const n=roomCounts.get(id)||0;
   const count=lang==='zh'?n+' 人':n+(n===1?' member':' members');
   const suffix=title===name?'':tail(id)+' · ';
   button.append(text,el('span','room-count',suffix+(peopleReady?count:'—')));
   button.onclick=e=>toggleScope(id,e);
   fragment.append(input,label,button);
 }
 showList('rooms',fragment,q?'notFound':'noRooms');
 showScope(peopleReady && scope && scopeButton(scope)?scope:'');
 if(inView && scope)list.scrollTop=picker.offsetTop-y;
}
// Explicitly adding a broader rule never discards narrower rules.
function coverage(id,room) {
 if(room==='*')return '';
 if(selected.has(room))return t('byGroup');
 return people.has(keyOf(id,'*'))?t('byGlobal'):'';
}
function renderPeople(){
 if(!scope){$('people').replaceChildren();return;}
 const room=scope,q=$('personSearch').value.trim().toLowerCase();
 const visible=new Map(),affiliations=new Map(),fragment=document.createDocumentFragment();
 for(const [key,p] of people){
   if(p.room===room && memberNames.has(key))visible.set(p.id,memberNames.get(key));
 }
 for(const m of members){
   if(room!=='*' && room!==m.room)continue;
   if(room==='*' && rooms.has(m.room)){
     if(!affiliations.has(m.id))affiliations.set(m.id,new Set());
     affiliations.get(m.id).add(roomName(m.room));
   }
   // One global rule per ID, searchable by the speaker's aliases in different groups.
   if(!visible.has(m.id) || (q && m.name.toLowerCase().includes(q)))visible.set(m.id,m.name);
 }
 for(const [id,name] of visible){
   if(q && !name.toLowerCase().includes(q) && !id.toLowerCase().includes(q))continue;
   const groupNames=[...(affiliations.get(id)||[])];
   const display=groupNames.length?name+' · '+groupNames.join(' / '):name;
   fragment.append(personChoice(id,room,display));
 }
 showList('people',fragment,q?'notFound':'noPeople');
}
function summary(){
 $('count').textContent=lang==='zh'?'整群 '+selected.size+' · 发言人规则 '+people.size:
   selected.size+' groups · '+people.size+' speaker rules';
 const whole=selected.has(scope);
 $('scopeHint').textContent=t(scope==='*'?'globalHint':whole?'coveredHint':'roomHint');
 $('scopeHint').classList.toggle('covered',whole);
 $('membersOnly').hidden=!whole;
 const fragment=document.createDocumentFragment();
 for(const [key,{id,room}] of people){
   const button=document.createElement('button'),text=document.createElement('span');
   const covered=coverage(id,room);
   const name=memberNames.get(key)||t('inactivePerson');
   text.className='name';text.textContent=name+' '+tail(id)+' · '+roomName(room);
   if(covered){text.textContent+=' · '+covered;button.className='covered';}
   button.title=t('remove')+': '+text.textContent;
   button.setAttribute('aria-label',button.title);
   button.append(text);
   button.onclick=()=>{people.delete(key);changed();renderPeople();summary();};
   fragment.append(button);
 }
 $('picked').replaceChildren(fragment);
 $('picked').hidden=!people.size;
}
function sources(m){
 rooms=new Map((m.rooms||[]).map(r=>[r.id,r.name]));
 const names=new Set();
 duplicateNames.clear();
 for(const name of rooms.values()){if(names.has(name))duplicateNames.add(name);names.add(name);}
 members=m.members||[];
 peopleReady=m.peopleReady===true;
 memberNames.clear();roomCounts.clear();
 for(const {id,room,name} of members){
   if(!memberNames.has(keyOf(id,room)))roomCounts.set(room,(roomCounts.get(room)||0)+1);
   memberNames.set(keyOf(id,room),name);
   if(!memberNames.has(keyOf(id,'*')))memberNames.set(keyOf(id,'*'),name);
 }
 $('globalPeople').disabled=!peopleReady;
 $('pickerHint').hidden=!peopleReady;
 $('upgrade').hidden=peopleReady;
 renderRooms();
}
function settingsView(m){
 if(!m.options)return;
 const prefs=m.options;
 const rebuild=!initialized || (!dirty && !saving);
 if(rebuild){
   selected=new Set(prefs.ids);
   people=new Map((prefs.people||[]).map(({id,room})=>[keyOf(id,room),{id,room}]));
   for(const k of ['monitor','gmgn','paused','caOnly'])$(k).checked=!!prefs[k];
   $('addresses').value=(prefs.addresses||[]).join('\n');
   countAddresses();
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
 $('status').textContent=t(state);
 $('hint').hidden=state!=='offline' && state!=='missing';
 $('hint').textContent=$('hint').hidden?'':t(state+'Hint');
 sources(m);initialized=true;
 $('save').disabled=saving;
}
// The scroll viewport is constrained by the host; measure the unconstrained card stack.
function size(){
 const h=$('feed').hidden?0:Math.min(700,$('stream').scrollHeight);
 if(h!==lastSize){lastSize=h;port.postMessage({type:'size',height:h});}
}
function el(tag,cls,text){
 const node=document.createElement(tag);
 if(cls)node.className=cls;
 if(text!=null)node.textContent=text;
 return node;
}
function copyButton(cls,text,key){
 const button=el('button',cls),action=document.createTextNode(t(key));
 if(cls==='ca'){button.title=text;button.append(el('span','',text));}
 button.append(action);
 button.onclick=async e=>{
   if(!e.isTrusted)return;
   let copied=false;
   try{await navigator.clipboard.writeText(text);copied=true;}
   catch{
     // Extension frames may lack clipboard-write. Copy only the requested plain text.
     const buffer=el('textarea','copy-buffer');
     buffer.readOnly=true;buffer.value=text;
     document.body.append(buffer);buffer.select();
     try{copied=document.execCommand('copy');}catch{}
     buffer.remove();button.focus({preventScroll:true});
   }
   action.textContent=t(copied?'copied':'manual');
   setTimeout(()=>{
     action.textContent=t(key);
     const menu=button.closest('details');
     if(copied && menu)menu.open=false;
   },1400);
 };
 return button;
}
function relative(ts){
 const mins=Math.floor((Date.now()-ts)/60000);
 if(mins<1)return t('now');
 const amount=mins<60?mins:mins<1440?Math.floor(mins/60):Math.floor(mins/1440);
 const unit=mins<60?['m','分钟']:mins<1440?['h','小时']:['d','天'];
 return lang==='zh'?amount+unit[1]+'前':amount+unit[0]+' ago';
}
function timestamp(ts){
 const time=el('time','',relative(ts));
 time.dataset.ts=ts;
 time.title=new Date(ts).toLocaleString(lang==='zh'?'zh-CN':'en');
 return time;
}
function setAvatar(person,data){
 if(!/^[a-f0-9]{64}$/i.test(person))return;
 if(typeof data==='string' && /^data:image\/(?:png|jpeg|webp);base64,[a-z0-9+/]+={0,2}$/i.test(data))avatars.set(person,data);
 else avatars.delete(person);
}
function paintAvatar(slot){
 slot.querySelector('img')?.remove();
 const src=avatars.get(slot.dataset.person);
 if(!src)return;
 const img=el('img');img.alt='';img.onerror=()=>img.remove();img.src=src;
 slot.append(img);
}
function cardHeader(item,group){
 const by=el('div','by'),name=item.sender||t('member');
 const slot=el('span','avatar',Array.from(name.trim())[0]||'?');
 slot.dataset.person=item.person||'';slot.setAttribute('aria-hidden','true');paintAvatar(slot);
 const who=el('b','',name);who.title=name;who.dir='auto';
 const menu=el('details','more'),more=el('summary','','…');
 menu.name='card-actions';more.setAttribute('aria-label',t('more'));
 menu.append(more,copyButton('copy-card',group.map(row=>row.text).join('\n'),'copyCard'));
 by.append(slot,who,timestamp(item.ts),menu);
 return by;
}
function contextRow(article,first,latest,timeline){
 const row=el('div','origin'),room=el('span','',latest.name),toggle=el('button','context');
 room.title=latest.name||'';room.dir='auto';
 row.append(el('strong','',t('wechat')),room,toggle);
 const earlier=el('div','earlier'),key=first.key||first.id||first;
 article.append(row,earlier);
 function show(open){
   toggle.textContent=t(open?'collapse':'context');
   toggle.setAttribute('aria-expanded',String(open));
   earlier.hidden=!open;
   earlier.replaceChildren();
   if(!open){expanded.delete(key);return;}
   expanded.add(key);
   // Only use the worker's already-filtered, in-memory timeline, before this card.
   for(const item of timeline){
     if(item===first)break;
     if(item.room!==first.room)continue;
     const meta=el('div','meta');
     meta.append(el('b','',item.sender||t('member')),timestamp(item.ts));
     const text=el('div','',item.text);text.dir='auto';
     earlier.append(meta,text);
   }
   if(!earlier.childElementCount)earlier.textContent=t('noEarlier');
 }
 toggle.onclick=()=>{
   show(earlier.hidden);
   earlier.scrollTop=earlier.scrollHeight;
   size();
 };
 show(expanded.has(key));
}
function feedView(){
 const feed=$('feed'),stream=$('stream'),top=feed.scrollTop,h=stream.scrollHeight;
 const fragment=document.createDocumentFragment(),groups=[];
 // History arrives newest first. Keep arrival order for messages with identical timestamps.
 const timeline=items.slice().reverse().sort((a,b)=>a.ts-b.ts);
 let last,group;
 for(const item of timeline){
   if(!last || item.room!==last.room || last.person!==item.person ||
      (!item.person && (!item.sender || item.sender!==last.sender)) ||
      item.ts-last.ts>600000 || group.length>=10){
     group=[];groups.push(group);
   }
   group.push(item);last=item;
 }
 for(const group of groups.reverse()){
   const latest=group.at(-1),article=el('article','card');
   article.append(cardHeader(latest,group));
   contextRow(article,group[0],latest,timeline);
   for(const item of group){
     const body=el('div','body',item.text);body.dir='auto';
     article.append(body);
     for(const ca of item.cas||[])article.append(copyButton('ca',ca,'copy'));
   }
   fragment.append(article);
 }
 stream.replaceChildren(fragment);
 feed.hidden=!groups.length;
 for(const box of stream.querySelectorAll('.earlier:not([hidden])'))box.scrollTop=box.scrollHeight;
 feed.scrollTop=top>5?top+stream.scrollHeight-h:0;
 size();
}
function feedMessage(m){
 if(m.kind && m.kind!=='monitor')return;
 if(m.type==='avatar'){
   setAvatar(m.person,m.data);
   for(const slot of $('stream').querySelectorAll('.avatar')){
     if(slot.dataset.person===m.person)paintAvatar(slot);
   }
   return;
 }
 const languageChanged=m.lang && m.lang!==lang;
 if(m.lang)translate(m.lang);
 if(m.type==='cleared' || m.paused || m.state==='paused'){
   items=[];avatars.clear();expanded.clear();
 }else if(m.type==='snapshot'){
   items=(m.history||[]).filter(isGroupMessage).slice(0,60);
   avatars.clear();
   for(const [person,data] of Object.entries(m.avatars||{}))setAvatar(person,data);
 }else if(m.type==='add' && isGroupMessage(m.item)){
   items=[m.item,...items].slice(0,60);
 }else if(!languageChanged)return;
 const active=new Set(items.map(item=>item.key||item.id||item));
 for(const key of expanded)if(!active.has(key))expanded.delete(key);
 const visiblePeople=new Set(items.map(item=>item.person));
 for(const person of avatars.keys())if(!visiblePeople.has(person))avatars.delete(person);
 feedView();
}
function isGroupMessage(item){
 return !!item?.room && !item.private && !item.isPrivate && typeof item.text==='string';
}
port.onMessage.addListener(m=>{
 if(role==='feed'){feedMessage(m);return;}
 if(m.type==='saved' || m.type==='error'){
   saving=false;$('save').disabled=false;
   if(m.type==='error'){
     dirty=true;
     reply(['address','members'].includes(m.reason)?m.reason:'error');
     if(m.reason==='address')$('addresses').setAttribute('aria-invalid','true');
   }else{
     reply(dirty?'pending':'saved');
     renderRooms();
   }
   return;
 }
 if(m.type==='cleared'){reply('cleared');return;}
 if(!m.lang)return;
 translate(m.lang);
 document.body.dataset.state=state=m.state;
 if(settings){$('settings').hidden=false;settingsView(m);}
});
port.onDisconnect.addListener(()=>{
 void chrome.runtime.lastError;
 clearInterval(timeTimer);feedObserver?.disconnect();avatars.clear();expanded.clear();
 window.removeEventListener('resize',size);
 items=[];members=[];rooms.clear();memberNames.clear();roomCounts.clear();duplicateNames.clear();people.clear();selected.clear();
 document.body.replaceChildren();
});
if(settings){
 for(const id of ['monitor','gmgn','column','paused','caOnly'])$(id).onchange=()=>{
   changed();$('column').disabled=!$('monitor').checked;
 };
 $('addresses').oninput=()=>{countAddresses();changed();};
 $('close').onclick=()=>port.postMessage({type:'close'});
 document.onkeydown=e=>{if(e.key==='Escape')port.postMessage({type:'close'});};
 $('none').onclick=()=>{
   selected.clear();people.clear();changed();renderRooms();
 };
 $('clear').onclick=e=>{if(e.isTrusted)port.postMessage({type:'clear'});};
 $('save').onclick=e=>{
   if(!e.isTrusted || !initialized || saving)return;
   const list=addresses();
   if(list.length>50){reply('address');$('addresses').focus();return;}
   // Only edits made after this request should remain pending on acknowledgement.
   saving=true;dirty=false;$('save').disabled=true;reply('saving');
   port.postMessage({type:'save',ids:[...selected],people:[...people.values()],
      caOnly:$('caOnly').checked,addresses:list,monitor:$('monitor').checked,gmgn:$('gmgn').checked,
      column:$('column').value,paused:$('paused').checked});
 };
 $('search').oninput=()=>{
   if(scope==='*')showScope('');
   $('roomList').scrollTop=0;renderRooms();
 };
 $('personSearch').oninput=()=>{$('people').scrollTop=0;renderPeople();};
 $('globalPeople').onclick=e=>toggleScope('*',e);
 $('membersOnly').onclick=()=>{unselectWhole(scope);changed();summary();};
} else if(role==='feed'){
 timeTimer=setInterval(()=>{
   for(const time of $('stream').querySelectorAll('time'))time.textContent=relative(+time.dataset.ts);
 },30000);
 function closeMenu(){
   const menu=$('stream').querySelector('details[open]');
   if(menu)menu.open=false;
 }
 document.onclick=e=>{if(!e.target.closest('.more'))closeMenu();};
 document.onkeydown=e=>{if(e.key==='Escape')closeMenu();};
 if(window.ResizeObserver){
   feedObserver=new ResizeObserver(size);
   feedObserver.observe($('stream'));
 }
 window.addEventListener('resize',size);
}
port.postMessage({type:'hello',role,ticket});
