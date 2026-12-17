/* Read-only projection of GMGN's own /follow WalletTable. No client/API keys,
   requests to XXYY, account storage, or programmatic management operations. */
globalThis.xxMonitorList=(root,local,header,msg,link,zh)=>{
  const say=(en,cn)=>zh?cn:en;
  const source=new URL(link.href,location.href),chain=location.pathname.split('/')[1];
  if(source.origin!==location.origin||source.pathname!=='/follow')return ()=>{};
  if(/^(bsc|eth|sol|base|arb|arbitrum|tron|avax)$/i.test(chain))source.searchParams.set('chain',chain);
  const box=document.createElement('div'),status=document.createElement('span'),list=document.createElement('div');
  box.dataset.gdhXxPart='monitor-pager';list.dataset.gdhXxPart='monitor-list';
  const btn=(text,fn)=>{const b=document.createElement('button');b.type='button';b.textContent=text;b.onclick=e=>{if(e.isTrusted)fn()};return b};
  let frame=null,clock=0,scroller=null,signature='',switched=false,lastDoc=null,attempts=0;
  const prev=btn(say('Previous','上一页'),()=>page(-1)),next=btn(say('Next','下一页'),()=>page(1));
  const start=btn(say('Load tracked wallets','加载追踪钱包'),()=>{
    if(frame)return;attempts=0;frame=document.createElement('iframe');frame.dataset.gdhXxPart='follow-source';frame.inert=true;frame.tabIndex=-1;
    frame.setAttribute('aria-hidden','true');frame.title='GMGN · /follow';frame.src=source.href;local.append(frame);
    start.hidden=true;status.textContent=say('Loading GMGN wallets…','正在读取 GMGN 钱包…');
    document.addEventListener('visibilitychange',visibility);visibility();
  });
  msg.replaceWith(box);box.append(start,status,prev,next,link);local.append(list);prev.hidden=next.hidden=true;
  function page(dir){if(scroller){const rows=Math.max(1,Math.floor(scroller.clientHeight/44));scroller.scrollTop+=dir*rows*44;setTimeout(poll,120);}}
  const clean=n=>(n?.innerText||'').replace(/[\ue000-\uf8ff\u200b]/g,'').replace(/\s+/g,' ').trim().slice(0,110);
  function visibility(){
    clearInterval(clock);clock=0;
    if(!document.hidden){poll();if(frame)clock=setInterval(poll,700);}
  }
  function stop(){document.removeEventListener('visibilitychange',visibility);clearInterval(clock);clock=0;frame?.remove();frame=null;scroller=null;lastDoc=null;signature='';list.replaceChildren();}
  function fail(){stop();status.textContent=say('Wallet table unavailable. Use GMGN management.','未读到原生钱包表，请使用右侧管理入口。');start.hidden=false;prev.hidden=next.hidden=true;}
  function poll(){
    if(!frame||!root.isConnected||!local.contains(frame)||root.dataset.gdhXxDashboard!=='monitors'){stop();return;}
    if(document.hidden)return;
    try{
      const d=frame.contentDocument;if(!d||d.location.origin!==source.origin||d.location.pathname!=='/follow'){if(++attempts>22)fail();return;}
      if(lastDoc!==d){lastDoc=d;switched=false;signature='';}
      const t=d.querySelector('[data-sentry-component=WalletTable]');
      if(!t){const tab=[...d.querySelectorAll('[role=tab]')].find(b=>/^(钱包|Wallets?)\s*[\d,.KM万]*$/i.test(clean(b)));
        if(tab&&!switched&&tab.getAttribute('aria-selected')!=='true'){switched=true;tab.click();}
        if(++attempts>22)fail();return;
      }
      const h=t.querySelector('[data-sentry-component=Sticky]')?.firstElementChild, head=Array.from(h?.children||[],clean);
      const iName=head.findIndex(x=>/^(钱包|Wallet)$/i.test(x)),iBal=head.findIndex(x=>/^(余额|Balance)$/i.test(x)),iTime=head.findIndex(x=>/^(最近时间|Last active|Last activity|Last time|Recent time)$/i.test(x));
      if(iName<0||iBal<0){if(++attempts>22)fail();return;}
      scroller=t.querySelector('.virtual-list-container')?.firstElementChild;
      if(!scroller){if(++attempts>22)fail();return;}attempts=0;
      const items=[];
      for(const slot of scroller.firstElementChild?.children||[]){
        const cells=slot.firstElementChild?.firstElementChild?.children;if(cells?.length!==head.length)continue;
        const nameCell=cells[iName],wallet=nameCell.querySelector('a[href]');if(!wallet)continue;
        const u=new URL(wallet.href,source);if(u.origin!==source.origin||!/^\/(?:[a-z0-9_-]+\/)?(?:address|wallet)\/[A-Za-z0-9]+\/?$/i.test(u.pathname))continue;
        const name=clean(nameCell.querySelector('[data-sentry-component=AutoTruncateText]'))||u.pathname.split('/').pop();
        items.push([name,clean(cells[iBal])||'—',iTime>=0?clean(cells[iTime])||'—':'—',u.origin+u.pathname]);
      }
      const timeCell=header.querySelector('[data-gdh-xx-cell="5"]'),time=iTime>=0?head[iTime]:say('Last trade','最后交易时间');
      if(timeCell&&timeCell.textContent!==time)timeCell.textContent=time;
      const balCell=header.querySelector('[data-gdh-xx-cell="4"]');if(balCell&&balCell.textContent!==head[iBal])balCell.textContent=head[iBal];
      const sig=JSON.stringify(items);if(sig!==signature){signature=sig;const frag=document.createDocumentFragment();
        for(const [name,bal,recent,url] of items){const r=document.createElement('div');r.dataset.gdhXxRow='body';
          for(const [i,v] of ['—',name,'—',bal,recent,'↗'].entries()){const c=document.createElement('span');c.dataset.gdhXxCell=i+1;
            if(i===5){const a=document.createElement('a');a.href=url;a.target='_blank';a.rel='noopener noreferrer';a.textContent=v;a.setAttribute('aria-label',say('View wallet','查看钱包'));c.append(a);}else c.textContent=v;r.append(c);}frag.append(r);}
        list.replaceChildren(frag);
      }
      const message=items.length?say('GMGN · current window: ','GMGN · 当前窗口：')+items.length:say('No wallet rows displayed by GMGN','GMGN 当前未显示钱包行');
      if(status.textContent!==message)status.textContent=message;
      const first=scroller.scrollTop<1,last=scroller.scrollTop+scroller.clientHeight>=scroller.scrollHeight-2;
      if(prev.hidden)prev.hidden=next.hidden=false;
      if(prev.disabled!==first)prev.disabled=first;
      if(next.disabled!==last)next.disabled=last;
    }catch{if(++attempts>22)fail();}
  }
  return stop;
};
