/* In-place dashboard renderer. Only GMGN owns rows, virtual scrolling and actions. */
(() => {
  const C=globalThis.xxDashboardContract, sc=n=>'[data-sentry-component="'+n+'"]';
  const ROOT=sc('TokenCenter')+' .pi-tabs:has(> .pi-tabs-nav [role=tab][id$="-tab-activity"])';
  const THEME=sc('TokenCenter')+' .pi-tabs:has(> .pi-tabs-nav '+sc('generateTabTitle')+')';
  const pages=[
    ['myTrades','','收益统计','PnL'],['holds','holding','持仓管理','Positions'],
    ['trades','activity','最新成交','Trades'],['holders','holders','Holders','Holders'],
    ['topTraders','traders','头部交易者','Top traders'],['orders','orders','订单管理','Orders'],
    ['monitors','','监控管理','Tracking'],['scanning','dev_token','Dev代币','Dev tokens']
  ];
  const english={
    trades:['Time','Type','Price USD','Total USD','{token}','Total {quote}','Trader','Actions'],
    holds:['Token','Profit','P&L','Total bought','Held {quote}','Tokens held','Total sold','Actions'],
    holders:['Rank','Wallet','Holdings / Value','Share','Profit','{quote} source','Token source','Balance ({quote})','Last trade','Bought / Avg MC','Sold / Avg MC','Actions'],
    topTraders:['Rank','Wallet','Wallet balance','Profit','Bought / Avg MC','Sold / Avg MC','Holdings','Actions'],
    orders:['','Token','Wallet','Amount / Ratio','Trigger','Created at','Target price','Status','Slippage','Trading fee','Created / Expires','Actions'],
    monitors:['Select all','Wallet','Wallet group','{quote} balance','Last trade','Actions'],
    scanning:['Token','CA','Created','Market cap','Holders']
  };english.myTrades=english.trades;
  const owned='data-gdh-xx-part', attr=(n,k,v)=>{if(n.getAttribute(k)!==String(v))n.setAttribute(k,v);};
  const text=(n,v)=>{if(n.textContent!==v)n.textContent=v;};
  function part(tag,kind){const e=document.createElement(tag);e.setAttribute(owned,kind);return e;}
  const compact=s=>(s||'').replace(/[\u200b\ue000-\uf8ff]/gu,'').replace(/\s+/g,' ').trim();
  const children=n=>Array.from(n.children).filter(e=>!e.hasAttribute(owned));
  // Read original DOM text (not the label this extension added). innerText omits
  // controls when another tab is hidden; textContent includes hidden duplicates.
  function nativeText(n){return compact(Array.from(n.childNodes).filter(c=>c.nodeType!==1||!c.hasAttribute(owned)).map(c=>c.textContent).join(' '));}
  const nativeKey=t=>pages.find(p=>p[1]&&t?.id.endsWith('-tab-'+p[1]))?.[0];
  function unit(){
    const c=location.pathname.split('/').find(v=>/^(bsc|sol|eth|base|arb|avax|tron)$/i.test(v))||new URLSearchParams(location.search).get('chain')||'';
    return ({bsc:'BNB',sol:'SOL',eth:'ETH',base:'ETH',arb:'ETH',avax:'AVAX',tron:'TRX'})[c.toLowerCase()]||'';
  }
  function labels(k,zh){const coin=compact(document.querySelector('[data-testid="token-detail-symbol"]')?.textContent);
    return (zh?C[k].columns:english[k]).map(s=>s.replace('{quote}',unit()||(zh?'主币':'Base')).replace('{token}',coin||(zh?'代币数量':'Token amount')));}
  function layout(n,k,override){
    const spec={...C[k],...override};attr(n,'data-gdh-xx-grid',k);
    for(const [s,v] of Object.entries({'--xx-cols':spec.grid,'--xx-gap':spec.gap,'--xx-pad':spec.padding,'--xx-cell-pad':spec.cellPadding,'--xx-head':spec.headHeight+'px'}))
      if(n.style.getPropertyValue(s)!==v)n.style.setProperty(s,v);
  }
  // Keyed by meaning, not by guessed column offsets. When a user switches units
  // or the site changes schema, never put a number under a different heading.
  function map(k,h,n,zh){
    const keys=h.map(nativeText), cols=labels(k,zh), src=Array(cols.length).fill(-1), use=(dest,re,accept)=>{const i=keys.findIndex((s,i)=>re.test(s)&&(!accept||accept(s,h[i])));if(i>=0)src[dest]=i;};
    if(k==='trades'){
      use(0,/^(时间|Time|Age)/i);use(1,/^(类型|Type|Side)/i);use(2,/^(价格|Price|市值|MCap|Market cap)/i);
      if(src[2]>=0&&/^(市值|MCap|Market cap)/i.test(keys[src[2]]))cols[2]=zh?'市值':'Market cap';
      use(4,/^(数量|Amount|Quantity)$/i);
      const i=keys.findIndex((s,i)=>/^(总额|Total)/i.test(s)&&h[i].querySelector(sc('SwitchUnit')));
      if(i>=0){const base=unit();if(/USD|美元|\$/i.test(keys[i]))src[3]=i;
        else if(base&&keys[i].toUpperCase().includes(base))src[5]=i;}
      use(6,/交易者|Trader|Maker|交易员/i);
    }else if(k==='holders'||k==='topTraders'){
      const top=k==='topTraders';use(1,/^(钱包(?!余额|创建)|Wallet(?! balance| age| created)|Maker|Trader|Address)/i);
      use(top?3:4,/^(总利润|总收益|Total (profit|PnL))/i);
      for(const [idx,re] of [[top?4:9,/^(总买入|Total bought|Bought|Buy volume)/i],[top?5:10,/^(总卖出|Total sold|Sold|Sell volume)/i]]){
        use(idx,re);const key=keys[src[idx]]||'';if(key&&!/平均市值|Avg\.? M(?:arket )?Cap/i.test(key))cols[idx]=key;
      }
      // Native balance/last-active and holdings/share are composite cells;
      // do not imply "last active" means "last trade", or currency value = token quantity.
      if(top){use(6,/^(持仓占比|Holding|Position)/i);if(src[6]>=0)cols[6]=keys[src[6]];}
      else{use(3,/^(持仓占比|Holding %|Holding ratio|Holding share)/i);if(src[3]>=0)cols[3]=keys[src[3]];}
    }else if(k==='holds'){
      use(0,/^(币种|代币|Token)/i);use(1,/^(当前总利润|Total (PnL|profit))/i);
      use(3,/^(当前买入|Total bought|Current buy)/i);use(6,/^(当前卖出|Total sold|Current sell)/i);
      use(7,/^(操作|Actions?)$/i);
    }else if(k==='orders'){
      use(1,/^(币种|代币|Token)$/i);use(2,/^(钱包|Wallet)$/i);use(3,/^(数量|Amount)/i);
      use(6,/^(触发\s*价格|Trigger\s*price)/i);use(7,/^(状态|Status)$/i);
      use(11,/^(操作|Actions?)$/i);
      if(src[11]<0&&h.length&&keys.at(-1)==='')src[11]=h.length-1;
    }else if(k==='scanning'){
      use(0,/^(币种|代币|Token)$/i);use(2,/^(创建时间|Created|Creation)/i);
      use(3,/^(当前市值|Current (MCap|Market cap)|Market cap)$/i);use(4,/^(持有者|Holders)$/i);
    }
    return {src,cols};
  }
  function fill(row,model,isHead){
    const all=children(row), tag=row.tagName==='TR'?(isHead?'th':'td'):'div', {src,cols}=model;
    let extra=new Map(Array.from(row.children).filter(e=>e.getAttribute(owned)==='cell').map(e=>[+e.dataset.gdhXxCell,e]));
    const tagged=new Set();
    for(let j=0;j<src.length;j++){
      const native=all[src[j]]; let cell=native;
      if(!cell){
        cell=extra.get(j+1);if(!cell){cell=part(tag,'cell');row.append(cell);}extra.delete(j+1);
        let value=isHead?cols[j]:'—';
        if(!isHead){
          const k=row.closest('[data-gdh-xx-grid]')?.dataset.gdhXxGrid;
          if((k==='holders'&&j===7)||(k==='topTraders'&&j===2)){
            const amount=row.querySelector('[data-sentry-component="Balance"] [data-sentry-component="ChainAmount"]');
            if(amount)value=compact(amount.textContent)||'—';
          }
          if(k==='holders'&&j===2){
            const amount=row.querySelector('[data-sentry-component="OwnedAmountValue"]');
            if(amount)value=compact(amount.textContent)||'—';
          }
        }
        if(!isHead&&row.closest('[data-gdh-xx-grid="scanning"]')&&j===1){
          const a=all[src[0]]?.querySelector('a[href*="/token/"]');if(a)try{const u=new URL(a.href);const id=u.pathname.split('/token/')[1]?.split('/').pop();
            if(u.origin===location.origin&&/^(?:0x[\da-f]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})$/i.test(id||'')){value=id.slice(0,6)+'…'+id.slice(-4);attr(cell,'title',id);}else cell.removeAttribute('title');}catch{}
        }
        text(cell,value);
      }else if(isHead){
        let caption=Array.from(cell.children).find(e=>e.getAttribute(owned)==='caption');
        if(!caption){caption=part('span','caption');caption.setAttribute('aria-hidden','true');cell.append(caption);}
        text(caption,cols[j]);attr(cell,'data-gdh-xx-headcell','');
      }
      tagged.add(cell);attr(cell,'data-gdh-xx-cell',j+1);
    }
    for(const e of extra.values())e.remove();
    for(const e of all)if(!tagged.has(e)){e.removeAttribute('data-gdh-xx-cell');e.removeAttribute('data-gdh-xx-headcell');e.querySelector(':scope > [data-gdh-xx-part="caption"]')?.remove();}
    attr(row,'data-gdh-xx-row',isHead?'head':'body');
    // Split the real maker and operations into two source columns; no cloned
    // trade button, no synthesized order, and no replaced React listeners.
    if(!isHead&&row.closest('[data-gdh-xx-grid="trades"]')){
      const cell=all[src[6]],op=cell?.querySelector(':scope > '+sc('OperationCellView'));
      if(op){attr(cell,'data-gdh-xx-split','');const mask=row.querySelector(':scope > [data-gdh-xx-part="cell"][data-gdh-xx-cell="8"]');if(mask)attr(mask,'data-gdh-xx-mask','');}
      else{cell?.removeAttribute('data-gdh-xx-split');row.querySelector('[data-gdh-xx-mask]')?.removeAttribute('data-gdh-xx-mask');}
    }
  }
  const rectGrid=k=>({holders:1390,topTraders:985,scanning:680})[k]||860;
  function renderNative(p,k,zh,sub,dirty){
    const orderKind=row=>{
      const val=compact(row.querySelector(sc('ActionTag'))?.textContent);
      if(/dev\s*sell|开发者卖出/i.test(val))return 2;
      if(/(止盈|止损|take profit|stop loss|TP\s*\/\s*SL)/i.test(val))return 1;
      if(/限价|(?:买入|卖出)(?:高于|低于)|limit|(?:buy|sell) (?:above|below)/i.test(val))return 0;
      return -1;
    };
    for(const header of p.querySelectorAll(sc('TableHeader')+' > .flex-row, thead > tr')){
      const h=children(header);if(h.length<3||!h.some(c=>nativeText(c)))continue;
      const table=header.closest('table,'+sc('TableNew'));if(!table)continue;
      const model=map(k,h,table,zh);if(model.src.filter(i=>i>=0).length<2)continue;
      if(k==='orders'&&sub?.i===2){
        const keys=h.map(nativeText),match=re=>keys.findIndex(s=>re.test(s));
        model.src=[-1,match(/^(币种|代币|token)$/i),match(/^(钱包|wallet)$/i),match(/Dev卖出比例|Dev sell ratio/i),match(/状态|status/i),match(/创建时间|Created at/i)];
        model.cols=zh?sub.variant.columns:['','Token','Wallet','Dev sell ratio','Status','Created'];
      }
      layout(table,k,sub?.variant);if(table.style.getPropertyValue('--xx-min')!==rectGrid(k)+'px')table.style.setProperty('--xx-min',rectGrid(k)+'px');fill(header,model,true);
      if(['holds','scanning','holders','topTraders'].includes(k)){
        let leaf=table.closest('.gmgn-table-container')||table;
        for(let parent=leaf.parentElement;parent&&parent!==p;leaf=parent,parent=parent.parentElement){
          attr(parent,'data-gdh-xx-native-path','');
          for(const sibling of parent.children){
            if(sibling===leaf||sibling.matches('[data-gdh-xx-part],script,style')||sibling.querySelector('table,'+sc('TableNew')))continue;
            attr(sibling,'data-gdh-xx-native-extra','');
          }
        }
      }
      if(table.tagName==='TABLE'){
        for(const r of dirty||table.querySelectorAll(':scope > tbody > tr'))if(r.parentElement?.parentElement===table&&children(r).length===h.length&&!r.querySelector('td[colspan]:not([colspan="1"])')){
          fill(r,model,false);
          if(k==='orders'){const hide=orderKind(r)!==(sub?.i||0);r.toggleAttribute('data-gdh-xx-order-unmatched',hide);}
        }
        if(k==='orders'){
          const box=table.closest('[data-sentry-component="OrderList"]')||table.parentElement;
          let note=box.querySelector(':scope > [data-gdh-xx-part="order-state"]');
          const visible=table.querySelector('tbody tr[data-gdh-xx-row=body]:not([data-gdh-xx-order-unmatched])');
          if(!visible&&!note){note=part('div','order-state');box.append(note);}
          if(visible)note?.remove();else if(note)text(note,zh?'GMGN 当前列表没有可识别为此类型的订单。':'No matching order type in the current GMGN list.');
        }
      }else{
        const rows=dirty||table.querySelectorAll('[data-recycler-key] .flex-row,'+sc('ActivityItemViewNew'));
        for(const r of rows)if(r.closest(sc('TableNew'))===table&&children(r).length===h.length)fill(r,model,false);
      }
    }
  }
  function detach(n){
    n.removeAttribute('data-gdh-xx-has-quick');
    for(const e of n.querySelectorAll('[data-gdh-xx-part]'))e.remove();
    for(const key of ['data-gdh-xx-quick','data-gdh-xx-native-path','data-gdh-xx-native-extra','data-gdh-xx-order-unmatched','data-gdh-xx-mine'])for(const e of n.querySelectorAll('['+key+']'))e.removeAttribute(key);
    for(const e of [n,...n.querySelectorAll('[data-gdh-xx-grid],[data-gdh-xx-cell],[data-gdh-xx-row],[data-gdh-xx-split],[data-gdh-xx-dashboard],[data-gdh-xx-headcell]')]){
      for(const key of ['data-gdh-xx-grid','data-gdh-xx-cell','data-gdh-xx-row','data-gdh-xx-split','data-gdh-xx-headcell','data-gdh-xx-dashboard','data-gdh-xx-local'])e.removeAttribute(key);
      for(const key of ['--xx-cols','--xx-gap','--xx-pad','--xx-cell-pad','--xx-head','--xx-min'])e.style.removeProperty(key);
    }
  }
  const mounts=new Map();
  function mount(root){
    const nav=root.querySelector(':scope > .pi-tabs-nav'), bar=part('div','nav'),scroll=part('div','nav-scroll'),ul=document.createElement('ul');
    const local=part('div','local');local.setAttribute('role','tabpanel');ul.setAttribute('role','tablist');scroll.append(ul);bar.append(scroll);nav.before(bar);root.append(local);
    let manual='',previous='',lastLocal='',timer=0,mut,stopMonitor=null,applied=null,ticket=0;
    const dialogs=new WeakMap(), listeners=new AbortController();
    const inner=globalThis.xxMakeSubpage(root,bar,update);
    const original=()=>[...nav.querySelectorAll('[role="tab"]')];
    const zh=()=>original().some(n=>/[\u3400-\u9fff]/.test(n.textContent));
    // Only use an alias after the user confirms the native dialog; never mirror
    // an unfiltered public trade stream into the personal-trades page.
    function afterApply(d,id,kind,check,wallet=''){
      if(!d||id!==ticket||listeners.signal.aborted||dialogs.get(d)===id)return;dialogs.set(d,id);
      d.addEventListener('click',e=>{const btn=e.target.closest('button,.cursor-pointer,[role=button]');
        if(!e.isTrusted||id!==ticket||!btn||!(/^(应用|Apply)$/i.test(compact(btn.textContent)))||!check())return;
        setTimeout(()=>{if(!root.isConnected||id!==ticket||d.getBoundingClientRect().width)return;
          applied={kind,path:location.pathname,wallet};if(kind==='insider')inner.selectInsider();update();},120);
      },{capture:true,signal:listeners.signal});
    }
    function invalidate(e){if(e.target.closest('[data-gdh-xx-sub],[aria-haspopup=dialog]')){applied=null;ticket++;}}
    root.addEventListener('pointerdown',invalidate,true);root.addEventListener('keydown',invalidate,true);
    function choose(entry){
      applied=null;ticket++;
      const [k,key]=entry,nt=original().find(n=>key&&n.id.endsWith('-tab-'+key));
      inner.leave(k);if(nt){manual='';nt.click();}
      else{manual=k;previous=original().find(n=>n.getAttribute('aria-selected')==='true')?.id||'';}
      update();
    }
    const bs=pages.map((entry,i)=>{const li=document.createElement('li'),b=document.createElement('button');b.type='button';b.setAttribute('role','tab');b.dataset.gdhXxTab=entry[0];
      b.addEventListener('click',()=>choose(entry));b.addEventListener('keydown',e=>{let j=e.key==='ArrowRight'?(i+1)%8:e.key==='ArrowLeft'?(i+7)%8:e.key==='Home'?0:e.key==='End'?7:-1;if(j>=0){e.preventDefault();bs[j].focus();bs[j].click();}});
      li.append(b);ul.append(li);return b;});
    function update(dirty){
      const native=original(),sel=native.find(n=>n.getAttribute('aria-selected')==='true')||nav.querySelector('.pi-tabs-tab-active [role=tab]');
      if(manual&&previous&&sel&&sel.id!==previous)manual='';
      const nk=nativeKey(sel);if(applied&&(applied.path!==location.pathname||nk!==(applied.kind==='personal'?'trades':'holders')))applied=null;
      const k=manual||(applied?.kind==='personal'?'myTrades':nk),ch=zh();if(k!=='monitors'&&stopMonitor){stopMonitor();stopMonitor=null;}
      if(!k){root.removeAttribute('data-gdh-xx-dashboard');return;}
      const quick=[...nav.querySelectorAll('.pi-tabs-extra-content button')].find(b=>/^(一键买卖|Quick Buy\s*\/\s*Sell|Quick Trade)$/i.test(compact(b.textContent)));
      root.toggleAttribute('data-gdh-xx-has-quick',!!quick);
      if(quick)for(let n=quick;n&&n!==nav;n=n.parentElement)attr(n,'data-gdh-xx-quick','');
      attr(root,'data-gdh-xx-dashboard',k);
      for(const [i,page] of pages.entries()){
        const b=bs[i],nt=native.find(n=>page[1]&&n.id.endsWith('-tab-'+page[1]));
        const count=/^(holders|scanning)$/.test(page[0])?nt?.textContent.match(/[\d][\d,.]*(?:[KM万])?/i)?.[0]:null;
        text(b,(ch?page[2]:page[3])+(count?'('+count+')':''));attr(b,'aria-selected',page[0]===k);attr(b,'tabindex',page[0]===k?0:-1);
      }
      const pane=document.getElementById(sel?.getAttribute('aria-controls')||sel?.id.replace('-tab-','-panel-')||'');
      const sub=inner.render(k,ch,pane,applied?.kind==='insider'),useLocal=!!(manual||sub.missing);attr(root,'data-gdh-xx-local',useLocal?'yes':'no');
      if(useLocal){
        const cols=labels(k,ch),sig=JSON.stringify([k,cols,ch,sub.i,location.pathname]);if(sig===lastLocal)return;lastLocal=sig;stopMonitor?.();stopMonitor=null;local.replaceChildren();layout(local,k,sub.variant);
        const header=part('div','local-head');attr(header,'data-gdh-xx-row','head');cols.forEach((label,i)=>{const c=part('div','cell');attr(c,'data-gdh-xx-cell',i+1);text(c,label);header.append(c);});local.append(header);
        const gaps={
          2:['GMGN 提供 KOL 持仓查询（renowned），此页尚未接入；不是零持仓。','GMGN supports KOL holdings (renowned); this tab is not connected.'],
          3:['GMGN 有钱包备注；尚未核实备注钱包与本币完整持仓的交集。','Wallet notes exist; their intersection with all holders is not verified.'],
          4:['GMGN 提供新钱包持仓查询（fresh_wallet），此页尚未接入；不是零持仓。','GMGN supports new-wallet holdings (fresh_wallet); this tab is not connected.'],
          5:['使用 GMGN 持有人表的「老鼠仓」筛选；已有筛选不会被清空。','Use the native insider holder filter; existing filters will not be cleared.']
        };
        const msg=part('div','empty');text(msg,sub.missing?(gaps[sub.i]?.[ch?0:1]||(ch?'当前 GMGN 表未确认此分类。':'This category is not verified for this table.')):k==='myTrades'?(ch?'完整逐笔明细请用 GMGN 原生个人钱包筛选。':'View your trades using GMGN’s native wallet filter.'):(ch?'钱包和分组由 GMGN 的原生追踪页管理。':'Wallets and groups are managed on GMGN.'));local.append(msg);
        if(k==='holders'&&sub.i===5){
          const b=document.createElement('button');b.type='button';b.textContent=ch?'打开老鼠仓持仓筛选':'Open insider holder filter';msg.append(document.createElement('br'),b);
          b.onclick=e=>{if(!e.isTrusted)return;root.querySelector('[data-gdh-xx-sub="0"]')?.click();const id=++ticket;
            setTimeout(()=>{if(id!==ticket||!root.isConnected||root.dataset.gdhXxDashboard!=='holders')return;
              const p=root.querySelector('.pi-tabs-tabpane-active[id$="-panel-holders"]'),trigger=p?.querySelector('[data-sentry-component=TableHeader] > .flex-row')?.firstElementChild?.querySelector('button[aria-haspopup=dialog]');
              if(!trigger)return;if(trigger.getAttribute('aria-expanded')!=='true')trigger.click();
              let tries=0;const fill=()=>{if(id!==ticket||!root.isConnected||root.dataset.gdhXxDashboard!=='holders')return;
                const findTag=d=>d&&[...d.querySelectorAll('[title]')].find(n=>/^(老鼠仓|Insiders?|Rat traders?)$/i.test(n.title));
                const d=[document.getElementById(trigger.getAttribute('aria-controls')||''),...document.querySelectorAll('[role=dialog]')].find(d=>d?.getBoundingClientRect().width&&findTag(d));const tag=findTag(d);
                if(!tag){if(++tries<10)setTimeout(fill,70);return;}
                const item=tag.closest('.cursor-pointer');if(item?.querySelector('[data-icon=IconSinglechoice16px]'))item.click();
                afterApply(d,id,'insider',()=>{const selected=[...d.querySelectorAll('[data-sentry-component=FilterCheckboxBase] .cursor-pointer')].filter(n=>!n.querySelector('[data-icon=IconSinglechoice16px]'));
                  return selected.length===1&&!!selected[0].querySelector('[title]')&&/^(老鼠仓|Insiders?|Rat traders?)$/i.test(selected[0].querySelector('[title]').title);});
              };fill();
            },110);
          };
        }
        if(k==='monitors'){
          const link=document.createElement('a');link.href='/follow'+(location.pathname.startsWith('/bsc/')?'?chain=bsc':'');
          const real=[...document.querySelectorAll('a[href]')].find(a=>{try{const u=new URL(a.href);return u.origin===location.origin&&u.pathname==='/follow'}catch{return false}});
          if(real)link.href=real.href;
          link.target='_blank';link.rel='noopener noreferrer';link.textContent=ch?'在 GMGN 管理追踪钱包与分组 ↗':'Manage tracked wallets on GMGN ↗';msg.append(document.createElement('br'),link);
          stopMonitor=globalThis.xxMonitorList?.(root,local,header,msg,link,ch);
        }
        if(k==='myTrades'){
          const b=document.createElement('button');b.type='button';b.textContent=ch?'打开个人成交筛选':'Open my trades filter';
          b.title=ch?'在 GMGN 原生成交表中预填你的钱包，由你确认应用。':'Prefill your wallet in the native activity filter; you confirm Apply.';
          b.addEventListener('click',e=>{
            if(!e.isTrusted)return;choose(pages.find(p=>p[0]==='trades'));const id=ticket;
            let tries=0;
            const start=()=>{if(id!==ticket||!root.isConnected||root.dataset.gdhXxDashboard!=='trades')return;
              const pane=root.querySelector('[role=tabpanel][id$="-panel-activity"]'),m=pane?.querySelector('[data-sentry-component=MakerTitleNew]');
              const btn=m?.querySelector('button[aria-haspopup=dialog]')||m?.closest('[data-sentry-component=TableHeader] > .flex-row > div')?.querySelector('button[aria-haspopup=dialog]');
              if(!btn){if(++tries<12)setTimeout(start,80);return;}
              if(btn.getAttribute('aria-expanded')!=='true')btn.click();
              let retries=0;const prefill=()=>{if(id!==ticket||!root.isConnected||root.dataset.gdhXxDashboard!=='trades')return;
                const dialog=document.getElementById(btn.getAttribute('aria-controls')||'')||[...document.querySelectorAll('[role=dialog]')].find(d=>d.querySelector('[data-sentry-component=FilterWalletSearch]')&&d.getBoundingClientRect().width);
                const mine=dialog&&[...dialog.querySelectorAll('button')].find(n=>/^(筛选你的钱包|Filter (?:by )?your wallets?|Filter my wallets?)$/i.test(compact(n.textContent)));
                if(mine){mine.click();setTimeout(()=>{const val=dialog.querySelector('input')?.value?.trim();if(!/^(?:0x[0-9a-fA-F]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})$/.test(val||''))return;
                  afterApply(dialog,id,'personal',()=>dialog.querySelector('input')?.value?.trim()===val,val);},80);return;}if(retries++<8)setTimeout(prefill,65);
              };prefill();
            };setTimeout(start,110);
          });msg.append(document.createElement('br'),b);
        }
      }else{
        lastLocal='';
        if(pane&&root.contains(pane)){
          renderNative(pane,k==='myTrades'?'trades':k,ch,sub,dirty);
          if(k==='myTrades'&&applied?.wallet){const norm=s=>/^0x/i.test(s)?s.toLowerCase():s,w=norm(applied.wallet);
            for(const row of dirty||pane.querySelectorAll('[data-gdh-xx-row=body]')){
              if(!pane.contains(row))continue;
              const c=row.querySelector(':scope > [data-gdh-xx-cell="7"],:scope > [data-gdh-xx-split]');let ok=false;
              for(const n of c?.querySelectorAll('a[href],[title],[data-address]')||[]){
                const vals=[n.title,n.dataset.address];if(n.tagName==='A')try{const u=new URL(n.href);if(u.origin===location.origin&&/\/(address|wallet)\//.test(u.pathname))vals.push(u.pathname.split('/').filter(Boolean).pop());}catch{}
                if(vals.some(v=>v&&norm(v)===w)){ok=true;break;}
              }attr(row,'data-gdh-xx-mine',ok?'yes':'no');
            }}
        }
      }
    }
    const dirty=new Set();
    let full=false;
    function flush(){
      clearTimeout(timer);timer=0;
      if(root.isConnected&&!document.hidden)update(full?null:dirty);
      dirty.clear();full=false;
    }
    function visible(){if(!document.hidden){full=true;flush();}}
    document.addEventListener('visibilitychange',visible);
    mut=new MutationObserver(records=>{
      if(document.hidden||full)return;
      for(const r of records){
        const el=r.target.nodeType===1?r.target:r.target.parentElement;
        if(!el||el.closest('[data-gdh-xx-part]'))continue;
        const changed=r.type==='childList'?[...r.addedNodes,...r.removedNodes]:null;
        if(changed?.every(n=>n.nodeType===1&&n.hasAttribute(owned)))continue;
        const row=el.closest('[data-gdh-xx-row=body]');
        // Virtualized trades can swap whole slots on every scroll frame.
        // Only project the incoming rows; fall back to full mapping for unknown shapes.
        if(!row&&changed&&el.closest('[data-gdh-xx-grid=trades]')&&
          changed.every(n=>n.nodeType===1&&n.hasAttribute('data-recycler-key'))){
          for(const slot of r.addedNodes){
            if(slot.matches(sc('ActivityItemViewNew')))dirty.add(slot);
            for(const item of slot.querySelectorAll('.flex-row,'+sc('ActivityItemViewNew')))dirty.add(item);
          }
          continue;
        }
        // Tab/header changes need the full column map. Existing trade values
        // are native nodes: a text tick needs no projection at all.
        if(!row){full=true;break;}
        if(root.dataset.gdhXxDashboard==='trades'&&el!==row&&
          (r.type==='characterData'||changed?.every(n=>n.nodeType===3)))continue;
        dirty.add(row);
      }
      if(!timer&&(full||dirty.size))timer=setTimeout(flush,85);
    });
    mut.observe(root,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['aria-selected']});
    update();return ()=>{ticket++;listeners.abort();document.removeEventListener('visibilitychange',visible);root.removeEventListener('pointerdown',invalidate,true);root.removeEventListener('keydown',invalidate,true);mut.disconnect();clearTimeout(timer);stopMonitor?.();inner.stop();detach(root);};
  }
  // A :has() on the whole tab pane invalidates thousands of descendants on
  // text replacement. Only the legacy layout needs a separate column check.
  const themed=new Map();
  function theme(r){
    attr(r,'data-gdh-xx-themed','');
    function nativeOrder(){
      for(const table of r.querySelectorAll(sc('TableNew'))){
        const head=sc('TableHeader')+' > .flex-row > ';
        table.toggleAttribute('data-gdh-xx-native-order',!table.hasAttribute('data-gdh-xx-grid')&&
          !!table.querySelector(head+':nth-child(3) '+sc('TitleMCPrice'))&&
          !!table.querySelector(head+':nth-child(5) '+sc('SwitchUnit'))&&
          !!table.querySelector(sc('ActivityItemViewNew')+' > :nth-child(5) '+sc('TotalCellContent')));
      }
    }
    const observer=new MutationObserver(records=>{
      if(document.hidden)return;
      for(const m of records){
        if(m.target.closest?.('[data-gdh-xx-grid],[data-gdh-xx-part]'))continue;
        if([...m.addedNodes,...m.removedNodes].some(n=>n.nodeType===1)){nativeOrder();break;}
      }
    });
    function visible(){if(!document.hidden)nativeOrder();}
    document.addEventListener('visibilitychange',visible);
    nativeOrder();observer.observe(r,{childList:true,subtree:true});
    return ()=>{observer.disconnect();document.removeEventListener('visibilitychange',visible);r.removeAttribute('data-gdh-xx-themed');
      for(const t of r.querySelectorAll('[data-gdh-xx-native-order]'))t.removeAttribute('data-gdh-xx-native-order');};
  }
  globalThis.xxDashboardSync=function(on){
    for(const [r,stop] of mounts)if(!on||!r.isConnected||!r.querySelector(':scope > [data-gdh-xx-part="nav"]')){stop();mounts.delete(r);}
    if(on)for(const r of document.querySelectorAll(ROOT))if(!mounts.has(r))mounts.set(r,mount(r));
    for(const [r,stop] of themed)if(!on||!r.isConnected||!r.matches(THEME)){stop();themed.delete(r);}
    if(on)for(const r of document.querySelectorAll(THEME))if(!themed.has(r))themed.set(r,theme(r));
  };
})();
