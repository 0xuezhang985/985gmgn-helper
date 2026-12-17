/* Body chrome of each XXYY subpage. Its slot geometry is independent from GMGN's native tables. */
(() => {
 const S=globalThis.xxSubviewContract, names={holders:['Holders','Tag Holders','KOL','Notes','New wallets','Insiders','Dev'],orders:['Limit orders','Auto TP/SL','Dev Sell']};
 const add=(p,role,tag='div',label='')=>{const n=document.createElement(tag);n.dataset.gdhXxRole=role;if(label)n.textContent=label;p.append(n);return n;};
 const unavailable=zh=>zh?'GMGN 当前面板未提供此操作':'Not provided by this GMGN panel';
 const disabled=(n,zh)=>{n.disabled=true;n.title=unavailable(zh);return n;};
 function tagFilter(p,i){return [...p?.querySelectorAll('[data-sentry-component=QuickTagFilter] > .cursor-pointer')||[]].find(n=>(i===1?/^(追踪|已关注|Follow(?:ed|ing)?|Tracked)$/i:/^(开发者|dev(eloper)?)$/i).test(n.textContent.trim()));}
 const gridMin={holds:860,holders:1390,orders:860,monitors:860,scanning:680};
 globalThis.xxMakeSubpage=(root,bar,update)=>{
   const host=document.createElement('section');host.dataset.gdhXxPart='subview';(root.querySelector(':scope > .pi-tabs-nav')||bar).after(host);
   const state={holders:0,orders:0};let sig='',lastDev=null,owner=0;
   function releaseDev(){const f=lastDev?.isConnected?lastDev:tagFilter(root.querySelector('[role=tabpanel][id$="-panel-holders"]'),owner);if(owner&&f?.classList.contains('text-primary'))f.click();owner=0;lastDev=null;}
   function controls(group,k,zh,pane){
     const list=add(group,'list','div');list.setAttribute('role','tablist');
     const options=S.types[k],selected=state[k];options.forEach((o,i)=>{
       const b=add(list,i===selected?'current':'item','button',zh?o.name:names[k][i]);b.type='button';b.dataset.gdhXxSub=String(i);b.setAttribute('role','tab');b.setAttribute('aria-selected',String(i===selected));b.tabIndex=i===selected?0:-1;
       b.addEventListener('click',()=>{
         if(k==='holders'){const p=root.querySelector('.pi-tabs-tabpane-active[id$="-panel-holders"]'),f=tagFilter(p,i);
           if(owner!==i)releaseDev();if((i===6||i===1)&&f&&!f.classList.contains('text-primary')){lastDev=f;owner=i;f.click();}
         }
         state[k]=i;sig='';update();host.querySelector('button[data-gdh-xx-sub="'+i+'"]')?.focus({preventScroll:true});
       });
       b.onkeydown=e=>{const j=e.key==='ArrowRight'?(i+1)%options.length:e.key==='ArrowLeft'?(i+options.length-1)%options.length:-1;if(j>=0){e.preventDefault();list.querySelector('[data-gdh-xx-sub="'+j+'"]').click();}};
     });
   }
   function render(k,zh,pane,insiderApplied=false){
     const i=state[k]||0,variant=S.types[k]?.[i];const key=k+'|'+zh+'|'+i;
     // Never retain one asset's personal data in another's shell; only counts taken from the live public tab.
     const devCount=root.querySelector('[data-gdh-xx-tab=scanning]')?.textContent.match(/\(([\d,.KM万]+)\)/i)?.[1]||'—';
     if(key!==sig){
       sig=key;host.dataset.gdhXxSubpage=k;host.replaceChildren();host.style.setProperty('--xx-sub-h',S.height[k]+'px');
       const inside=add(host,'body');inside.style.minWidth=(gridMin[k]||0)+'px';
       const tr=(en,cn)=>zh?cn:en;
       if(k==='holders'){const b=add(inside,'bar');controls(b,k,zh,pane);}
       if(k==='orders'){const b=add(inside,'bar'),g=add(b,'group');controls(g,k,zh,pane);const del=disabled(add(b,'action','button','×'),zh);del.setAttribute('aria-label',tr('Batch delete unavailable','批量删除不可用'));}
       if(k==='myTrades'){const b=add(inside,'bar');for(const x of [tr('Holdings','持仓'),tr('Value','价值'),tr('Profit','利润'),'P&L'])add(b,'metric','span',x+'：—');disabled(add(b,'share','button',tr('Share','分享')),zh);}
       if(k==='holds'){const b=add(inside,'bar'),inner=add(b,'inner');for(const [j,s] of [tr('Wallet','钱包'),tr('Hide small balances','隐藏小额代币'),tr('Show all tokens','展示所有代币'),tr('Quick sell','快捷卖出')].entries()){
         const group=add(inner,'group'),opt=disabled(add(group,'label','button',(j?'□  ':'')+s),zh);if(j===1||j===3){const value=add(group,'input','span','—');value.setAttribute('aria-hidden','true');}
       }}
       if(k==='monitors'){const b=add(inside,'bar');for(const [en,cn] of [['Add wallet','添加钱包'],['Batch import','批量导入'],['Export','导出钱包'],['Settings','全局设置'],['Batch edit','批量修改'],['Clear zero balances','清空0余额地址'],['Batch delete','批量删除'],['TG alerts','TG通知设置']]){
         const btn=disabled(add(b,'action','button'),zh);add(btn,'inner','span',tr(en,cn));}
         const query=disabled(add(b,'search','input'),zh);query.placeholder=tr('Search wallet','搜索钱包');query.setAttribute('aria-label',query.placeholder);
         const groups=add(inside,'groups');add(groups,'group','span',tr('All','全部'));
       }
       if(k==='scanning'){
         const mod=add(inside,'mod'),h=add(mod,'head');add(h,'title','h3',tr('Dev info','Dev信息'));
         const details=add(mod,'metrics');for(const [en,cn] of [['Dev bought','Dev总买入'],['Dev sold','Dev总卖出'],['Dev holdings','Dev持有中'],['Dev share','Dev持仓占比'],['P&L','P&L']]){
           const dl=add(details,'metric','dl');add(dl,'label','dt',tr(en,cn));add(dl,'value','dd','—');}
         const mod2=add(inside,'mod2'),h2=add(mod2,'head');add(h2,'title','h3',tr('Dev tokens','Dev代币'));
         const stats=add(mod2,'stats');for(const [en,cn] of [['Total tokens','总代币数'],['Migrated','迁移代币数'],['Not migrated','未迁移代币数']]){
           const li=add(stats,'stat','span',tr(en,cn)+'：');add(li,'stat-value','span','—');}
       }
     }
     if(k==='scanning'){const v=host.querySelector('[data-gdh-xx-role=stat-value]');if(v&&v.textContent!==devCount)v.textContent=devCount;}
     const dev=tagFilter(pane,i);
     // Only delegate to the verified, read-only native developer filter. Do not equate 'followed' to KOL.
     const missing=k==='holders'&&i!==0&&!(i===5&&insiderApplied)&&!((i===1||i===6)&&dev?.classList.contains('text-primary'));
     return {i,variant,missing,host};
   }
   return {render,selectInsider(){state.holders=5;sig='';},leave(next){if(next!=='holders'&&owner){releaseDev();state.holders=0;sig='';}},stop(){releaseDev();host.remove();}};
 };
})();
