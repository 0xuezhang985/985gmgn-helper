(() => {
  'use strict';

  if (window.__gdhContentStarted) return;
  window.__gdhContentStarted = true;

  // BEGIN 985 TRADE LINKS
  if (window.top === window && ['https://985monitor.xyz', 'https://www.985monitor.xyz', 'https://985.nz', 'https://www.985.nz'].includes(location.origin)) {
    let enabled = false;
    // Only public post text and quotes. Never send message text, private feeds,
    // balances or a page-provided URL to the lookup worker.
    const caSelector = 'a.ca-trade-btn[data-ca]';
    const results = new WeakMap(), pending = new Map(), visible = new Set();
    // BEGIN 985 TRACKED HIGHLIGHTS
    const messageText = '.body,.event-spotlight-pin .event-spotlight-value,.em-body,.wechat-text,.tweet-text,.dex-tweet-text,.card-text,.fomo-comment,.fomo-post,.fomo-trans,.translation';
    const trackText = new Set(), decorated = new Map(), repaint = new Set();
    let observed985 = [], imported = [], mergeTimer;
    let retention = 60, pattern = '';
    // Separate the read-only archive from the live tab and GMGN indexes.
    const history985 = new Map();
    const tokenId = t => t.chain+':'+t.address;
    function requestMentionWindow() {
      if (enabled) document.dispatchEvent(new CustomEvent('gdh-985-mention-start',{detail:retention}));
    }
    document.addEventListener('gdh-985-mention-ready',requestMentionWindow);
    const shortTime = m => m < 60 ? m+'m' : (m/60)+'h';
    function windowPicker() {
      const label = document.createElement('label');
      label.className='gdh-ca-window';
      label.append((zh()?'回看 ':'Lookback ')+shortTime(retention));
      const select = document.createElement('select');
      select.setAttribute('aria-label',zh()?'推文关联 CA 回看时长':'Linked CA lookback for posts');
      for (const minutes of GdhMonitorFeedFilters.trackedWindows) {
        const option=document.createElement('option');
        option.value=String(minutes);
        option.label=zh() ? minutes<60 ? minutes+' 分钟' : minutes/60+' 小时' : shortTime(minutes);
        option.selected=minutes===retention;
        select.append(option);
      }
      label.addEventListener('click',e=>e.stopPropagation());
      select.addEventListener('change',async e=>{
        if (!e.isTrusted) return;
        const minutes=Number(select.value);
        if (!GdhMonitorFeedFilters.trackedWindows.includes(minutes)) return;
        try {
          await chrome.storage.local.set({trackedCaMinutes:minutes});
        } catch {
          select.value=String(retention);
          label.title=zh()?'保存失败，请刷新后重试':'Not saved. Refresh and retry.';
        }
      });
      label.append(select);
      return label;
    }
    let tracked = [], aliases = new Map(), matcher, style, ranges, paintTimer, expireTimer, indexVersion = 0;
    const byAddress = new Map();
    // Isolated world only. Never put WeChat addresses or messages in page events.
    globalThis.__gdhWxTracked = ca => (byAddress.get(ca)||[]).map(({chain,name,symbol,logo,mc,mcAt})=>
      ({chain,name,symbol,logo,mc:mcAt>Date.now()-retention*60000?mc:0}));
    const caKey = s => /^0x[0-9a-f]{40}$/i.test(s) ? s.toLowerCase() : s;
    const canon = s => s.replace(/^\$/,'').toLowerCase();
    const decorateKey = 'gdh-track-mention';
    function clearMention(el) {
      const old = decorated.get(el);
      if (!old) return;
      for (const range of old.ranges) ranges?.delete(range);
      for (const mark of old.marks) mark.removeAttribute('data-gdh-ca-info');
      old.row.remove();
      decorated.delete(el);
    }
    // Each quote has its own toggle. The compact 985 header moves that toggle
    // out of the text node after rendering; never click another segment's button.
    const originalHandled = new WeakMap();
    const manualTranslations = new Set();
    function segmentKey(box,original) {
      const card=box.closest('.card');
      return card.dataset.eventKey && [card.dataset.eventKey,box.matches('.em-body')?'quote':'body',original.textContent.slice(0,160)].join('|');
    }
    function originalToggle(box) {
      const inside=box.querySelector(':scope > .dc-translate');
      if (inside) return inside;
      if (box.matches('.em-body')) return box.closest('.embed')?.querySelector(':scope > .em-handle > .dc-translate');
      return box.closest('.card')?.querySelector(':scope > .dc-head .dc-end > .dc-translate');
    }
    document.addEventListener('click',e=>{
      const btn=e.target.closest?.('.dc-translate');
      const card=btn?.closest('.card[data-source="twitter"]');
      if (!enabled || !card || !e.isTrusted) return;
      const box=btn.closest('.dc-bilingual') ||
        btn.closest('.embed')?.querySelector(':scope > .em-body.dc-bilingual') ||
        card.querySelector(':scope > .body.dc-bilingual,:scope > .event-spotlight-pin .dc-bilingual');
      const original=box?.querySelector(':scope > .dc-original');
      if (!original || btn!==originalToggle(box)) return;
      originalHandled.set(box,original);
      const key=segmentKey(box,original);
      if (!key) return;
      if (box.classList.contains('dc-show-original')) manualTranslations.add(key);
      else manualTranslations.delete(key);
      if (manualTranslations.size>500) manualTranslations.delete(manualTranslations.values().next().value);
    },true);
    function preferOriginal(box,spans) {
      if (!box.matches('.dc-bilingual') || !box.closest('.card[data-source="twitter"]')) return;
      const original=box.querySelector(':scope > .dc-original');
      if (!original || originalHandled.get(box)===original || !spans.some(([node])=>original.contains(node))) return;
      const toggle=originalToggle(box);
      if (!toggle) return;
      originalHandled.set(box,original);
      if (!box.classList.contains('dc-show-original') && !manualTranslations.has(segmentKey(box,original))) toggle.click();
    }
    const compactUSD=new Intl.NumberFormat('en-US',{notation:'compact',maximumSignificantDigits:3});
    // Explicit contracts use the same time window and ledger as name hits.
    // Read only the monitor's full CA marks, never arbitrary text, URLs or wallet links.
    function exactContracts(el) {
      const exact = new Map(), marks = [];
      if (!byAddress.size) return {exact,marks};
      const all = el.querySelectorAll('mark.token-ca-highlight');
      for (const mark of all) {
        const address = caKey(mark.textContent.trim());
        const options = byAddress.get(address);
        if (!options || mark.closest('a,button,code')) continue;
        const badge = mark.nextElementSibling;
        const native = badge?.matches('.ca-token-meta') ? badge : null;
        const link = native ? native.nextElementSibling : badge;
        const trade = link?.matches(caSelector) ? link : null;
        if (trade && caKey(trade.dataset.ca) !== address) continue;
        const result = trade && results.get(trade);
        if (result?.type === 'address' || trade?.href.includes('/address/')) continue;
        const route = trade && GdhMonitorFeedFilters.tradeToken(trade.href);
        if (route && caKey(route.address) !== address) continue;
        let meta;
        if (native?.dataset.signature && native.dataset.signature.length<=4096) {
          try { meta = JSON.parse(native.dataset.signature); } catch {}
        }
        const slug = String(meta?.chain || '').toLowerCase();
        const nativeIcon = native?.querySelector('img')?.src || '';
        const nativeChain = ({bnb:'bsc',solana:'sol',ethereum:'eth',arb:'arbitrum'}[slug] || slug);
        const known = route?.chain || result?.chain || nativeChain ||
          (trade && address.startsWith('0x') ? hintFor(trade) : '');
        const keys = [];
        for (const t of options) {
          if ((known && t.chain !== known) || (result?.chains && !result.chains.includes(t.chain))) continue;
          const key = t.chain+':'+address;
          const sameChain = nativeChain===t.chain || (!nativeChain && options.length===1);
          const fallback = sameChain && meta;
          exact.set(key,{...t, name:t.name || String(fallback?.name || ''), symbol:t.symbol || String(fallback?.ticker || ''),
            inline:true, showAddress:all.length>1, nativeIcon:sameChain && nativeIcon.startsWith(location.origin+'/') ? nativeIcon : ''});
          keys.push(key);
        }
        if (keys.length) marks.push({mark,keys});
      }
      return {exact,marks};
    }

    function mentionRow(el, hits) {
      const row = document.createElement('div');
      row.className = 'gdh-track-links';
      row.setAttribute('translate','no');
      for (const t of hits) {
        const line = document.createElement('div');
        const token = document.createElement('b');
        token.textContent = t.symbol ? '$'+t.symbol.replace(/^\$/,'') : t.name;
        token.title = t.name || token.textContent;
        const chain = document.createElement('small');
        chain.textContent = t.chain==='robinhood' ? 'RH' : labels[t.chain] || t.chain.toUpperCase();
        chain.title = labels[t.chain] || t.chain;
        line.className='gdh-track-entry';
        const head=document.createElement('div'), actions=document.createElement('div');
        head.className='gdh-coin'; actions.className='gdh-coin-actions';
        const avatar=document.createElement('span');
        avatar.className='gdh-coin-icon';
        const initial=[...token.textContent.replace(/^\$+/,'')][0] || '·';
        avatar.textContent=initial;
        if (t.logo || t.nativeIcon) {
          const img=new Image();
          img.alt=''; img.referrerPolicy='no-referrer'; img.loading='lazy';
          img.onerror=()=>{avatar.textContent=initial;};
          img.src=t.logo || t.nativeIcon;
          avatar.replaceChildren(img);
        }
        const mc=document.createElement('span');
        mc.className='gdh-coin-mc';
        const current=t.mcAt>Date.now()-retention*60000;
        mc.textContent=current && t.mc ? 'MC $'+compactUSD.format(t.mc) : 'MC —';
        mc.title=zh()?'最近有市值的监控成交，非实时行情':'Market cap at tracked trade, not a live quote';
        head.append(avatar,token,chain);
        if (t.inline) {
          // The original CA and trade button remain the only controls.
          line.classList.add('gdh-ca-info');
          line.title=[t.name,t.symbol,chain.textContent,t.address].filter(Boolean).join(' · ');
          line.append(head,mc);
          const nameLabel=t.symbol && canon(t.name)!==canon(t.symbol) ? t.name : '';
          if (nameLabel || t.showAddress) {
            const name=document.createElement('span');
            name.className='gdh-ca-name';
            name.textContent=[nameLabel,
              t.showAddress ? t.address.slice(0,6)+'…'+t.address.slice(-4) : ''].filter(Boolean).join(' · ');
            line.append(name);
          }
          row.append(line);
          continue;
        }
        const ca = document.createElement('button');
        ca.className = 'token-ca-highlight';
        ca.type = 'button';
        ca.dataset.ca = t.address;
        ca.title = (zh() ? '复制完整 CA：' : 'Copy full CA: ') + t.address;
        ca.textContent = t.address.slice(0,4)+'…'+t.address.slice(-4);
        const trade = document.createElement('a');
        trade.className = 'ca-trade-btn';
        trade.href = urlFor('token',t.chain,t.address);
        trade.target = '_blank';
        trade.rel = 'noopener noreferrer';
        trade.textContent = '↗ '+(zh() ? '交易' : 'Trade');
        const summary=document.createElement('div');
        summary.className='gdh-coin-moves';
        summary.title=zh()?'点击修改推文回看范围。按最近 '+shortTime(retention)+' 的 985 FOMO/Pump 历史和本机已收到的 GMGN 成交匹配。':'Change lookback. Match the last '+shortTime(retention)+' of 985 FOMO/Pump history and locally observed GMGN trades.';
        summary.append(windowPicker());
        const labelsBySide=zh()?['建仓','加仓','减仓','清仓','买入','卖出']:['Open','Add','Trim','Exit','Buy','Sell'];
        if (t.validTo>Date.now() && t.counts?.some(Boolean)) {
          t.counts.forEach((n,i)=>{
            if (!n) return;
            const item=document.createElement('span');
            item.className=[0,1,4].includes(i)?'gdh-buy':'gdh-sell';
            item.textContent=labelsBySide[i]+' '+n;
            summary.append(item);
          });
        } else summary.append(zh()?'暂无近期追踪数据':'No recent tracking data');
        actions.append(ca,trade);
        line.append(head,mc,summary,actions);
        row.append(line);
      }
      if (row.childElementCount) el.after(row);
      return row;
    }
    // Screen the matched alias, not the whole token. A distinctive name or
    // explicit cashtag can still identify a contract with a generic ticker.
    const commonWordMinMc = 1_000_000;
    const commonWords = new Set((
      '我们 你们 他们 她们 它们 咱们 自己 大家 别人 人们 谁的 有人 每个人 所有人 朋友 这个 那个 这些 那些 这里 那里 ' +
      '这样 那样 这么 那么 什么 怎么 为什么 如何 哪个 哪些 什么时候 多少 哪里 其中 时候 时间 今天 昨天 明天 现在 ' +
      '刚刚 目前 最近 以前 以后 之前 之后 一直 已经 正在 还是 也是 就是 只是 这是 那是 不是 没有 不能 不会 不用 ' +
      '不要 不知道 知道 觉得 认为 看到 看看 希望 想要 需要 可以 能够 可能 应该 一定 必须 如果 因为 所以 但是 而且 ' +
      '然后 不过 关于 对于 通过 因此 还有 以及 或者 一个 一些 一起 一下 一点 所有 每个 很多 更多 大部分 非常 ' +
      '真的 只有 任何 其他 做到 开始 结束 谢谢 你好 早上好 晚安 哈哈 哈哈哈 ' +
      '我們 你們 他們 她們 它們 咱們 別人 人們 誰的 每個人 這個 那個 這些 這裡 那裡 這樣 那樣 這麼 那麼 什麼 ' +
      '怎麼 為什麼 哪個 什麼時候 哪裡 時候 時間 現在 剛剛 已經 還是 這是 沒有 不會 覺得 認為 能夠 應該 必須 ' +
      '因為 後來 然後 不過 關於 對於 通過 還有 一個 一點 每個 開始 結束 謝謝 ' +
      'the and for but not you are was has how why all one our who your its we us it my me he she his her him them they their ' +
      'is am be been being of in on to at as by or an if so no yes do did can may could would should than then there these those ' +
      'this that with from will have just more time when what long short news base pump coin moon token trade buy sell open live ' +
      'free only safe good best real love like first world here into about chain crypto money based now today new very also some ' +
      'other every still know think people many most much make take get see want need thanks hello'
    ).split(' '));
    function mentionCandidates(raw, key) {
      const entries = aliases.get(key);
      if (!entries || raw.startsWith('$')) return entries;
      if ([...key].length < 2 || /^\d+$/.test(key)) return;
      const common = commonWords.has(key);
      // Keep the existing uppercase requirement for short/common Latin terms.
      if ((common || key.length <= 3) && raw !== raw.toUpperCase()) return;
      return common ? entries.filter(t=>t.mc >= commonWordMinMc) : entries;
    }
    function markMentions(el) {
      if (!enabled || !tracked.length || !el.isConnected || !el.closest('.card') || el.closest('a,[contenteditable=true]')) return clearMention(el);
      const {exact,marks:matched} = exactContracts(el);
      const hits = new Map(), selected = [], spans = [];
      const walker = document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
      let node;
      while (matcher && ranges && (node=walker.nextNode()) && spans.length < 50) {
        const parent = node.parentElement;
        if (parent.closest('a,button,script,style,code,textarea,.token-ca-highlight,.ca-token-meta,.gdh-track-links') ||
            !node.data.trim()) continue;
        for (const m of node.data.matchAll(matcher)) {
          const raw = m[0], key = canon(raw);
          const entries = mentionCandidates(raw,key);
          if (!entries?.length) continue;
          if (/(?:https?:\/\/|www\.)[^\s]*$/i.test(node.data.slice(Math.max(0,m.index-250),m.index))) continue;
          for (const t of entries) {
            hits.set(t.chain+':'+t.address,t);
          }
          spans.push([node,m.index,m.index+raw.length]);
          if (spans.length>=50) break;
        }
      }
      if (!hits.size && !exact.size) return clearMention(el);
      preferOriginal(el,spans);
      // Exact CA wins over a matching name, even while the trade URL is resolving.
      for (const [key,t] of exact) hits.set(key,t);
      const rank = (a,b)=>b.mc-a.mc || b.at-a.at ||
        (a.chain+':'+a.address).localeCompare(b.chain+':'+b.address);
      // Reserve room for explicit CAs before applying the usual 12-row cap.
      const ranked = [...hits.values()].sort((a,b)=>Number(!!b.inline)-Number(!!a.inline) || rank(a,b)).slice(0,12);
      const shown = new Set(ranked.filter(t=>t.inline).map(t=>t.chain+':'+t.address));
      const marks = matched.filter(({keys})=>keys.some(k=>shown.has(k))).map(m=>m.mark);
      if (shown.size) ranked.sort(rank);
      const signature=retention+':'+zh()+':'+JSON.stringify(ranked.map(t=>[t.chain,t.address,t.name,t.symbol,t.logo,t.mc,t.counts,t.inline,t.showAddress,t.nativeIcon]));
      const old=decorated.get(el);
      if (old && old.signature===signature && old.row===el.nextElementSibling &&
          old.marks.length===marks.length && marks.every((m,i)=>m===old.marks[i]) &&
          old.ranges.length===spans.length && spans.every(([node,start,end],i)=>{
            const r=old.ranges[i];
            return r.startContainer===node && r.startOffset===start && r.endOffset===end;
          })) return;
      clearMention(el);
      for (const [node,start,end] of spans) {
        const r = new Range(); r.setStart(node,start); r.setEnd(node,end);
        ranges.add(r); selected.push(r);
      }
      const row = mentionRow(el,ranked);
      for (const mark of marks) mark.setAttribute('data-gdh-ca-info','');
      decorated.set(el,{row,ranges:selected,signature,marks});
    }
    function queuePaint(el) {
      if (!trackText.has(el) && !decorated.has(el)) return;
      repaint.add(el);
      if (!paintTimer) paintTimer = requestAnimationFrame(function draw() {
        paintTimer=0;
        for (const target of [...repaint].slice(0,15)) {
          repaint.delete(target);
          if (trackText.has(target) || decorated.has(target)) markMentions(target);
        }
        if (repaint.size) paintTimer=requestAnimationFrame(draw);
      });
    }
    function setIndex() {
      if (!enabled) return;
      const now = Date.now();
      const merge=GdhMonitorFeedFilters.mergeTracked;
      observed985 = observed985.filter(t=>t.until>now);
      imported = imported.filter(t=>t.until>now && (!t.at || t.at>now-retention*60000));
      const live = merge(imported,observed985,now,1200,retention);
      // Do not reparse an entire day of fills on each SSE tick.
      const tokens = new Map();
      for (const [key,item] of history985) {
        if (item.until<=now) { history985.delete(key); continue; }
        if ((item.validTo && item.validTo<=now) || (item.mcAt && item.mcAt+retention*60000<=now)) {
          const fresh=merge([item],[],now,1,retention)[0];
          if (!fresh) { history985.delete(key); continue; }
          history985.set(key,fresh);
        }
        tokens.set(key,history985.get(key));
      }
      for (const t of live) {
        const key=tokenId(t), older=tokens.get(key);
        tokens.set(key,older ? merge([older],[t],now,1,retention)[0] : t);
      }
      clearTimeout(expireTimer);
      tracked = [...tokens.values()].filter(t=>t.until>now);
      const next = new Map();
      byAddress.clear();
      for (const t of tracked) {
        if (!byAddress.has(t.address)) byAddress.set(t.address,[]);
        byAddress.get(t.address).push(t);
        for (let name of [t.name,t.symbol,...t.aliases]) {
          if (!name) continue;
          name=canon(name.trim());
          if (!name || name.length>64 || !/[\p{L}\p{N}]/u.test(name) || /^0x[a-f0-9]{40}$/.test(name)) continue;
          if (!next.has(name)) next.set(name,[]);
          if (!next.get(name).includes(t)) next.get(name).push(t);
        }
      }
      if (tracked.length) {
        const now=Date.now();
        const oldest=Math.min(...tracked.flatMap(t=>[t.until,...[t.validTo,t.mcAt+retention*60000].filter(n=>n>now)]));
        expireTimer=setTimeout(setIndex,Math.max(1000,oldest-Date.now()+10));
      }
      const terms = [...next.keys()].sort((a,b)=>b.length-a.length).map(s=>s.replace(/[.*+?^$(){}|[\]\\]/g,'\\$&'));
      aliases=next;
      const source=terms.join('|');
      if (pattern!==source || (!matcher && source)) {
        pattern=source;
        matcher=terms.length ? new RegExp('(?<![a-zA-Z0-9_@#$])\\$?(?:'+pattern+')(?![a-zA-Z0-9_])','giu') : null;
      }
      globalThis.__gdhWxIndexChanged?.();
      if (!tracked.length) for (const el of decorated.keys()) clearMention(el);
      for (const el of trackText) queuePaint(el);
    }
    const textViewport = new IntersectionObserver(entries=>{
      for (const {target,isIntersecting} of entries) {
        if (isIntersecting && target.isConnected) {trackText.add(target);queuePaint(target);}
        else trackText.delete(target); // Keep the measured row height while scrolling.
      }
    },{rootMargin:'150px'});
    function watchText(node,add) {
      const visit = el => {
        if (add) {
          if (el.closest('.card') && !el.parentElement?.closest(messageText)) textViewport.observe(el);
        } else { textViewport.unobserve(el);trackText.delete(el);repaint.delete(el);clearMention(el); }
      };
      if (node.matches(messageText)) visit(node);
      for (const el of node.querySelectorAll(messageText)) visit(el);
    }
    function refreshIndex() {
      if (!enabled || !chrome.runtime?.id) return;
      const before = ++indexVersion;
      let scope = '';
      try { scope = GdhMonitorFeedFilters.accountKey(localStorage.getItem('xMonitorWalletAddress')); } catch {}
      chrome.runtime.sendMessage({type:'985-track-read',scope}).then(list=>{
        if (before===indexVersion && enabled && Array.isArray(list)) {
          imported = list;
          setIndex();
        }
      }).catch(()=>{});
    }
    chrome.runtime.onMessage.addListener((msg,sender)=>{
      if (sender.id===chrome.runtime.id && msg?.type==='985-track-index') refreshIndex();
    });
    // This input stays in the current 985 tab. Never publish a 985 post or
    // accept a target URL from it. Only validated chain/address pairs get links.
    let pending985 = [];
    function clearMonitorTrades() {
      clearTimeout(mergeTimer);
      mergeTimer = 0;
      observed985 = []; pending985 = []; imported = []; history985.clear();
      indexVersion++;
    }
    document.addEventListener('gdh-985-mention-history',event=>{
      if (!enabled || typeof event.detail!=='string' || event.detail.length>24000000) return;
      let data;
      try { data=JSON.parse(event.detail); } catch { return; }
      if (data?.minutes!==retention || !Array.isArray(data.rows) || data.rows.length>120000) return;
      let count=0;
      const rows=[];
      for (const row of data.rows) {
        if (!Number.isSafeInteger(row?.at) || row.at<=0 || !Array.isArray(row.fills) || !row.fills.length) continue;
        if ((count+=row.fills.length)>120000) return;
        const {chain,address,at,name,symbol,logo,mc,mcAt,fills}=row;
        rows.push({chain,address,at,name,symbol,logo,mc,mcAt,fills});
      }
      const history=GdhMonitorFeedFilters.mergeTracked([],rows,Date.now(),120000,retention);
      history985.clear();
      for (const t of history) if (t.fills.length) history985.set(tokenId(t),t);
      setIndex();
    });
    document.addEventListener('gdh-985-mention-trades',event=>{
      if (!enabled || typeof event.detail!=='string' || event.detail.length>200000 || pending985.length>=12000) return;
      let rows;
      try { rows = JSON.parse(event.detail); } catch { return; }
      if (!Array.isArray(rows) || rows.length>128) return;
      for (const row of rows) {
        if (!row || typeof row.chain!=='string' || typeof row.address!=='string' ||
            typeof row.tx!=='string' && typeof row.key!=='string' || !Number.isSafeInteger(row.at) || row.at<=Date.now()-retention*60000 || row.at>Date.now()+30000) continue;
        const trade = GdhMonitorFeedFilters.monitorTrade(row);
        if (trade) pending985.push(trade);
      }
      if (!mergeTimer && pending985.length) mergeTimer = setTimeout(()=>{
        mergeTimer = 0;
        observed985 = GdhMonitorFeedFilters.mergeTracked(observed985,pending985,Date.now(),1200,retention);
        pending985 = [];
        setIndex();
      },100);
    });
    document.addEventListener('gdh-985-mention-reset',()=>{
      clearMonitorTrades();
      if (enabled) { setIndex(); refreshIndex(); }
    });
    function enableMentions(on) {
      if (!on) {
        clearTimeout(expireTimer);
        clearMonitorTrades();
        document.dispatchEvent(new Event('gdh-985-mention-stop'));
        textViewport.disconnect();
        for (const el of decorated.keys()) clearMention(el);
        trackText.clear(); repaint.clear(); aliases.clear(); byAddress.clear(); tracked=[]; matcher=null;
        globalThis.__gdhWxIndexChanged?.();
        style?.remove(); style=null; CSS.highlights?.delete(decorateKey); ranges=null;
        return;
      }
      if (style) return;
      style=document.createElement('style');
      style.textContent = [
        '::highlight(gdh-track-mention){color:#052319;background-color:#62edb2;text-decoration:underline}',
        '.card .gdh-track-links{display:grid;gap:4px;margin:5px 0 3px;min-width:0;white-space:normal}',
        '.card .gdh-track-links>div{display:flex;align-items:center;flex-wrap:wrap;gap:3px 5px;border-left:2px solid #24c691;padding:4px 6px;background:#26c99112;border-radius:3px;font-size:.87em;line-height:1.4;min-width:0}',
        '.card .gdh-track-links b{color:#45dca4;max-width:clamp(42px,calc(100% - 163px),58%);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
        '.card .gdh-track-links>div.gdh-track-entry{display:grid;grid-template-columns:minmax(0,1fr) auto;grid-template-areas:"coin cap" "moves moves" "actions actions";gap:3px 6px;padding:5px 6px;text-align:left}',
        '.card .gdh-coin{grid-area:coin}.card .gdh-coin-mc{grid-area:cap}.card .gdh-coin-moves{grid-area:moves}.card .gdh-coin-actions{grid-area:actions}',
        '.card .gdh-track-links .gdh-coin,.card .gdh-track-links .gdh-coin-actions,.card .gdh-track-links .gdh-coin-moves{display:flex;align-items:center;gap:3px 6px;min-width:0}',
        '.card .gdh-track-links .gdh-coin b{max-width:none;min-width:0;flex:1 1 auto}',
        '.card .gdh-coin-icon{display:grid;place-items:center;flex:none;width:1.42em;height:1.42em;border-radius:50%;background:#68928e47;font-weight:bold;overflow:hidden}',
        '.card .gdh-coin-icon img{width:100%!important;height:100%!important;object-fit:cover;margin:0!important}',
        '.card .gdh-coin-mc{flex:none;white-space:nowrap;font-variant-numeric:tabular-nums;font-size:.94em;font-weight:600}',
        '.card .gdh-coin-moves{flex-wrap:wrap;font-size:.94em;color:inherit;opacity:.94}',
        '.card .gdh-coin-moves span{white-space:nowrap;font-weight:600}',
        '.card .gdh-coin-moves .gdh-ca-window{display:inline-flex;position:relative;align-items:center;gap:3px;cursor:pointer;color:inherit;white-space:nowrap;line-height:1.45;margin:0}',
        '.card .gdh-ca-window:after{content:"";border:3px solid transparent;border-top-color:currentColor;margin-top:4px;opacity:.72}',
        '.card .gdh-ca-window:hover,.card .gdh-ca-window:focus-within{color:#4edfb4;text-decoration:underline}',
        '.card .gdh-ca-window select{position:absolute;inset:0;opacity:0;cursor:pointer;width:100%;height:100%;min-width:0;padding:0;margin:0}',
        '.card .gdh-coin-moves .gdh-buy{color:#72edbf}.card .gdh-coin-moves .gdh-sell{color:#ff9a9f}',
        'body.theme-light .card .gdh-coin-moves .gdh-sell{color:#ad222a}',
        'body.theme-light .card .gdh-coin-moves .gdh-buy,body.theme-light .card .gdh-track-links b{color:#00784b}',
        '.card .gdh-coin-actions button[data-ca]{min-width:0;overflow:hidden;text-overflow:ellipsis;max-width:100%}',
        '@container tracked-token (max-width:18em){.card .gdh-track-links>div.gdh-track-entry{grid-template-areas:"coin coin" "moves cap" "actions actions"}.card .gdh-coin-mc{align-self:start}.card .gdh-track-links .gdh-coin-moves{gap:2px 5px}}',
        '@container tracked-token (max-width:14em){.card .gdh-track-links>div.gdh-track-entry{grid-template-areas:"coin coin" "cap cap" "moves moves" "actions actions"}.card .gdh-track-links .gdh-coin-actions{flex-wrap:wrap}.card .gdh-coin b{font-size:.92em}.card .gdh-track-links .gdh-coin-actions button[data-ca]{font-size:.9em}}',
        '.card mark[data-gdh-ca-info]+.ca-token-meta{display:none!important}',
        '.card .gdh-track-links>div.gdh-ca-info{grid-template-areas:"coin cap" "name name";row-gap:1px}',
        '.card .gdh-ca-name{grid-area:name;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;opacity:.86}',
        '@container tracked-token (max-width:15em){.card .gdh-track-links>div.gdh-ca-info{grid-template-areas:"coin coin" "name cap"}.card .gdh-ca-info:not(:has(.gdh-ca-name)){grid-template-areas:"coin coin" "cap cap"}}',
        '.card .gdh-track-links small{opacity:.77;font-size:.9em}',
        '.card .gdh-track-links .token-ca-highlight{cursor:pointer;color:inherit;background:#8798af1a;border:1px solid #8798af38;border-radius:4px;padding:1px 4px;font:inherit;font-family:monospace;white-space:nowrap}',
        '.card .gdh-track-links a.ca-trade-btn{margin:0 0 0 auto;padding:1px 5px;white-space:nowrap;font-size:.93em}'
      ].join('\n');
      document.head.append(style);
      if (CSS.highlights && typeof Highlight==='function') {
        ranges=new Highlight(); CSS.highlights.set(decorateKey,ranges);
      }
      refreshIndex();
      requestMentionWindow();
    }
    // END 985 TRACKED HIGHLIGHTS

    const zh = () => document.documentElement.lang.toLowerCase().startsWith('zh');
    const labels = { robinhood: 'Robinhood', eth: 'ETH', bsc: 'BSC', base: 'Base', arbitrum: 'Arbitrum',
      arc: 'Arc', monad: 'Monad', hyperevm: 'HyperEVM', xlayer: 'X Layer', megaeth: 'MegaETH', stable: 'Stable', blast: 'Blast' };
    function postAddress(link) {
      const ca = link?.dataset.ca;
      if (!/^0x[a-fA-F0-9]{40}$/.test(ca) || !link.closest('.card[data-source="twitter"]')) return '';
      let mark = link.previousElementSibling;
      if (mark?.matches('.ca-token-meta')) mark = mark.previousElementSibling;
      if (!mark?.matches('mark.token-ca-highlight') || mark.textContent.trim().toLowerCase() !== ca.toLowerCase()) return '';
      return ca.toLowerCase();
    }
    function hintFor(link) {
      const text = link.parentElement?.textContent || '';
      const hints = [];
      if (/\brobinhood(?:[\s_-]*chain)?\b/i.test(text)) hints.push('robinhood');
      if (/\bethereum\b|以太坊/i.test(text)) hints.push('eth');
      if (/\b(?:bnb\s*(?:smart\s*)?chain|bsc)\b/i.test(text)) hints.push('bsc');
      if (/\bon base\b|\bbase\s*chain\b|Base\s*链/i.test(text)) hints.push('base');
      return hints.length === 1 && new Set((text.match(/0x[a-f0-9]{40}/ig) || []).map(v=>v.toLowerCase())).size === 1 ? hints[0] : '';
    }
    function resetResult(link) {
      const old = results.get(link);
      if (!old) return;
      if (link.href === old.applied) link.href = old.href;
      link.textContent = old.label;
      link.title = old.title;
      results.delete(link);
    }
    const urlFor = (type, chain, ca) => 'https://gmgn.ai/' + chain + '/' + type + '/' + ca;
    function paint(link, ca, data) {
      if (!enabled || !link.isConnected || postAddress(link) !== ca || !data?.chains?.length) return;
      const {type, chains} = data, wallet = type === 'address';
      const hint = hintFor(link);
      const chain = hint && chains.includes(hint) ? hint : !hint && chains.length === 1 ? chains[0] : '';
      if (wallet && ((hint && !chains.includes(hint)) || /^https:\/\/gmgn\.ai\/[a-z0-9]+\/token\//i.test(link.href))) return;
      resetResult(link);
      const applied = chain ? urlFor(type, chain, ca) : 'https://dexscreener.com/search?q=' + ca;
      const label = wallet ? (zh() ? '查看钱包' : 'Wallet') : (zh() ? '交易' : 'Trade');
      results.set(link, { ca, type, chains, chain, applied, label: link.textContent, title: link.title, href: link.href });
      link.removeAttribute('data-chain-pending');
      link.href = applied;
      link.textContent = (chain ? '↗ ' + (labels[chain] || chain) + ' ' : '') + label + (chain ? '' : ' ▾');
      link.title = wallet ? (zh() ? 'GMGN 钱包候选，查看地址活动' : 'Possible wallet · view address activity')
        : (chain ? 'GMGN · ' + ca : (zh() ? '多个链命中，请选择链' : 'Multiple matches · choose a chain'));
    }
    function choose(link, state) {
      document.getElementById('gdh-ca-options')?.remove();
      const row = document.createElement('span');
      row.id = 'gdh-ca-options';
      row.style.cssText = 'display:flex;flex-wrap:wrap;gap:5px;margin:5px 0;align-items:center';
      for (const chain of state.chains) {
        const a = document.createElement('a');
        a.className = 'ca-trade-btn';
        a.textContent = labels[chain] || chain;
        a.href = urlFor(state.type, chain, state.ca);
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        row.append(a);
      }
      const close = document.createElement('button');
      close.textContent = '×';
      close.type = 'button';
      close.onclick = () => row.remove();
      row.append(close);
      link.after(row);
    }
    function lookup(ca) {
      if (!pending.has(ca)) {
        const req = chrome.runtime.sendMessage({type:'985-lookup-address', address:ca})
          .catch(() => null).finally(() => pending.delete(ca));
        pending.set(ca, req);
      }
      return pending.get(ca);
    }
    let lookupTimer;
    function schedule() {
      if (!enabled || lookupTimer || document.hidden || !visible.size) return;
      lookupTimer = setTimeout(async () => {
        if (!enabled || document.hidden || !chrome.runtime?.id) { lookupTimer = null; return; }
        const first = visible.values().next().value;
        const ca = first?.isConnected && !results.has(first) && postAddress(first);
        if (ca) {
          const group = [...visible].filter(a => postAddress(a) === ca);
          group.forEach(a => visible.delete(a));
          const data = await lookup(ca).catch(() => null);
          for (const link of group) paint(link, ca, data);
        } else visible.delete(first);
        lookupTimer = null;
        schedule();
      }, 520);
    }
    const viewport = new IntersectionObserver(entries => {
      for (const {target, isIntersecting} of entries) {
        if (isIntersecting && target.isConnected && !results.has(target)) visible.add(target);
        else visible.delete(target);
      }
      schedule();
    });
    function track(node, add) {
      if (node.nodeType !== 1 || node.matches('.gdh-track-links')) return;
      watchText(node,add);
      const links = node.matches(caSelector) ? [node] : node.querySelectorAll(caSelector);
      for (const link of links) {
        if (add && postAddress(link)) viewport.observe(link);
        if (!add) { viewport.unobserve(link); visible.delete(link); resetResult(link); }
      }
    }
    const changes = new MutationObserver(batch => {
      for (const entry of batch) {
        const parent = entry.target.nodeType === 1 ? entry.target : entry.target.parentElement;
        if (entry.type==='attributes' && !parent?.matches(caSelector)) continue;
        if (parent?.closest('.gdh-track-links')) continue;
        const text = parent?.closest(messageText);
        if (text && tracked.length) queuePaint(text.parentElement?.closest(messageText) || text);
        for (const node of entry.removedNodes) track(node, false);
        for (const node of entry.addedNodes) track(node, true);
      }
    });
    function setEnabled(on) {
      enabled = on;
      changes.disconnect();
      viewport.disconnect();
      visible.clear();
      enableMentions(on);
      if (on) {
        changes.observe(document.body, {childList:true, subtree:true, characterData:true, attributeFilter:['href']});
        track(document.body, true);
      } else {
        document.querySelectorAll(caSelector).forEach(resetResult);
        document.getElementById('gdh-ca-options')?.remove();
      }
    }
    document.addEventListener('visibilitychange', schedule);
    chrome.storage.local.get({ enabled:true, trackedCaMinutes:60 }, prefs => {
      retention=GdhMonitorFeedFilters.trackedMinutes(prefs.trackedCaMinutes);
      setEnabled(prefs.enabled !== false);
    });
    chrome.storage.onChanged.addListener((updates, area) => {
      if (area !== 'local') return;
      if (updates.trackedCaMinutes) {
        const old=retention;
        retention=GdhMonitorFeedFilters.trackedMinutes(updates.trackedCaMinutes.newValue);
        if (enabled && old!==retention && !updates.enabled) {
          const now=Date.now();
          imported=GdhMonitorFeedFilters.mergeTracked(imported,[],now,1200,retention);
          observed985=GdhMonitorFeedFilters.mergeTracked(observed985,[],now,1200,retention);
          for (const [key,item] of history985) {
            const t=GdhMonitorFeedFilters.mergeTracked([item],[],now,1,retention)[0];
            if (t) history985.set(key,t); else history985.delete(key);
          }
          setIndex();
          requestMentionWindow();
          // The user's explicit window change also applies to offscreen cards.
          for (const el of decorated.keys()) queuePaint(el);
          refreshIndex();
        }
      }
      if (updates.enabled) setEnabled(updates.enabled.newValue !== false);
    });
    function reportTradeError() {
      document.getElementById('gdh-trade-error')?.remove();
      const node = document.createElement('div');
      node.id = 'gdh-trade-error';
      node.setAttribute('role', 'status');
      node.style.cssText = 'position:fixed;bottom:48px;left:50%;transform:translateX(-50%);z-index:2147483647;pointer-events:none;padding:10px 14px;border-radius:8px;background:#211e1c;color:#fff;font:14px/1.5 sans-serif;box-shadow:0 3px 20px #0008';
      node.textContent = document.documentElement.lang.toLowerCase().startsWith('zh')
        ? '未能切换代币，未强制刷新。按住 Ctrl / ⌘ 点击可另开标签。'
        : 'Could not switch tokens. No forced reload. Ctrl / ⌘ + click to open a new tab.';
      document.body.appendChild(node);
      setTimeout(() => node.remove(), 4500);
    }
    // 985 stops propagation in document capture, so intercept on window, before it.
    window.addEventListener('click', (e) => {
      if (!enabled || !e.isTrusted || e.defaultPrevented || e.button !== 0 ||
          e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || !chrome.runtime?.id) return;
      const link = e.target.closest?.('a.ca-trade-btn, a.fomo-trade-btn');
      const state = link && results.get(link);
      if (state && state.ca === postAddress(link) && !state.chain) {
        e.preventDefault(); e.stopPropagation();
        choose(link, state); return;
      }
      const href = link?.href;
      const address = link && postAddress(link);
      const unresolved = address && !state && href === 'https://dexscreener.com/search?q=' + link.dataset.ca;
      if (!unresolved && !globalThis.GdhMonitorFeedFilters?.tradeToken(href)) return;
      try {
        const open = url => chrome.runtime.sendMessage({ type: '985-open-trade-token', href: url })
          .then(result => { if (!result?.ok) reportTradeError(); }, reportTradeError);
        const request = unresolved ? lookup(address) : open(href);
        e.preventDefault();
        e.stopPropagation();
        if (unresolved) request.then(data => {
          if (!enabled || !link.isConnected || postAddress(link) !== address) return;
          paint(link, address, data);
          const hit = results.get(link);
          if (hit && !hit.chain) return choose(link, hit);
          if (globalThis.GdhMonitorFeedFilters.tradeToken(link.href)) return open(link.href);
          // No match, no GMGN tab, or a wallet candidate. Only fixed origins.
          const url = hit?.type === 'address' ? hit.applied : 'https://dexscreener.com/search?q=' + address;
          window.open(url, '_blank', 'noopener,noreferrer');
        });
      } catch { /* Extension reloading: leave the original link alone. */ }
    }, true);
  }
  // END 985 TRADE LINKS

  // BEGIN 985 X QUICK FOLLOW UI
  function installMonitorQuickFollowPresence() {
    if (window.top !== window || !['https://985monitor.xyz', 'https://www.985monitor.xyz', 'https://985.nz', 'https://www.985.nz'].includes(location.origin)) return;
    let last = '';
    const sync = () => {
      if (!chrome.runtime?.id) return;
      try {
        const payload = { loggedIn: !!(localStorage.getItem('xMonitorWalletAddress') && localStorage.getItem('xMonitorWalletToken')),
          language: document.documentElement.lang === 'zh' || document.documentElement.lang.startsWith('zh-') ? 'zh' : 'en' };
        const stamp = JSON.stringify(payload);
        if (last === stamp) return;
        chrome.runtime.sendMessage({ type: '985-x-quick-presence', payload }).then(r => { if (r?.ok) last = stamp; }).catch(() => {});
      } catch {}
    };
    const timer = setInterval(() => { if (!chrome.runtime?.id) clearInterval(timer); else sync(); }, 15000);
    window.addEventListener('storage', sync);
    window.addEventListener('focus', sync);
    document.addEventListener('visibilitychange', sync);
    sync();
  }
  installMonitorQuickFollowPresence();

  function installXQuickFollow() {
    if (window.top !== window || !['x.com', 'www.x.com', 'twitter.com', 'www.twitter.com'].includes(location.hostname)) return false;
    const reserved = new Set(['home','explore','search','notifications','messages','i','settings','compose','login','logout','signup','intent','share','tos','privacy','jobs','communities','lists','premium','grok','connect_people']);
    const profile = () => {
      const parts = location.pathname.split('/').filter(Boolean), handle = (parts[0] || '').toLowerCase();
      return /^[a-z0-9_]{1,15}$/.test(handle) && !reserved.has(handle) && parts.length <= 2
        && (!parts[1] || ['with_replies','media','highlights','articles'].includes(parts[1])) ? handle : '';
    };
    let host, button, status, currentHandle = '', availability = null, pending = false, timer = 0, checkedAt = 0, checking = false;
    const text = (en, zh) => availability?.language === 'zh' ? zh : en;
    function remove() { host?.remove(); host = button = status = null; }
    function validHeader(handle) {
      const main = document.querySelector('[data-testid="primaryColumn"]') || document.querySelector('main');
      const name = main?.querySelector('[data-testid="UserName"]');
      if (!name || !name.innerText.split(/\s+/).some(t => t.toLowerCase() === '@' + handle)) return null;
      const actions = main.querySelector('[data-testid="userActions"]');
      return actions && !actions.closest('article,[data-testid="tweet"]') ? actions.parentElement : null;
    }
    function render() {
      if (!host) return;
      button.textContent = pending ? text('Opening…', '正在打开…') : text('985 Follow', '985 关注');
      button.title = text('Follow and configure this account in 985', '在 985 关注并设置这个账号');
      button.disabled = pending;
    }
    async function check(force = false) {
      if (checking || !chrome.runtime?.id || (!force && Date.now() - checkedAt < 30000)) return;
      checking = true;
      try { availability = await chrome.runtime.sendMessage({ type: '985-x-quick-state' }); }
      catch { availability = null; }
      finally { checking = false; checkedAt = Date.now(); schedule(); }
    }
    function scan() {
      timer = 0;
      if (!chrome.runtime?.id) { observer.disconnect(); clearInterval(heartbeat); remove(); return; }
      const handle = profile();
      if (handle !== currentHandle) { currentHandle = handle; pending = false; remove(); }
      if (!handle) { remove(); return; }
      check();
      const anchor = validHeader(handle);
      if (!anchor || !availability?.loggedIn) { remove(); return; }
      if (host?.parentElement !== anchor) {
        remove(); host = document.createElement('span'); host.id = 'gdh-985-x-follow';
        host.style.cssText = 'display:inline-flex;flex:0 0 auto;margin:0 8px 6px 0;max-width:100%;';
        const shadow = host.attachShadow({ mode: 'closed' });
        const style = document.createElement('style');
        style.textContent = ':host{font-family:Arial,sans-serif}button{appearance:none;box-sizing:border-box;border:1px solid #8b701e;border-radius:999px;min-height:34px;padding:5px 12px;background:#191710;color:#f7d56b;font:700 13px/1.2 Arial,sans-serif;cursor:pointer;white-space:nowrap;transition:background .15s}button:hover{background:#302818}button:focus-visible{outline:2px solid #f7d56b;outline-offset:3px}button:disabled{opacity:.65;cursor:wait}[role=status]{position:absolute;background:#191710;color:#f7d56b;padding:8px;border-radius:8px;font:12px/1.4 Arial,sans-serif;max-width:220px;margin-top:38px;z-index:10}[role=status]:empty{display:none}@media(prefers-reduced-motion:reduce){button{transition:none}}';
        button = document.createElement('button'); button.type = 'button';
        status = document.createElement('span'); status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
        shadow.append(style, button, status); anchor.prepend(host);
        button.addEventListener('click', async event => {
          if (!event.isTrusted || pending || profile() !== handle || !validHeader(handle) || !host?.isConnected) return;
          event.preventDefault(); event.stopPropagation(); pending = true; status.textContent = ''; render();
          try {
            const result = await chrome.runtime.sendMessage({ type: '985-x-quick-open', handle });
            if (!result?.ok) {
              if (result?.reason === 'login-required') { availability = null; remove(); }
              else if (status) status.textContent = text('Could not open 985. Please try again.', '暂时无法打开 985，请重试。');
            }
          } catch { if (status) status.textContent = text('Extension updated. Reopen this X page.', '插件已更新，请重新打开此 X 页面。'); }
          finally { pending = false; render(); }
        });
      }
      render();
    }
    const schedule = () => { if (!timer && !document.hidden) timer = setTimeout(scan, 180); };
    // X is an SPA. One debounced observer; no per-tweet scanning, no X API calls.
    const observer = new MutationObserver(records => {
      if (records.some(r => !r.target.closest?.('#gdh-985-x-follow'))) schedule();
    });
    observer.observe(document.body, { childList: true, subtree: true });
    const heartbeat = setInterval(() => { if (!document.hidden) schedule(); }, 30000);
    window.addEventListener('popstate', schedule);
    window.addEventListener('focus', () => { check(true); schedule(); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { check(true); schedule(); } });
    chrome.storage.onChanged.addListener((changes, area) => { if (area === 'local' && changes.monitor985QuickPresenceV1) { check(true); schedule(); } });
    chrome.runtime.onMessage.addListener((message, _sender, reply) => {
      if (message?.type !== '985-x-quick-ping') return false;
      reply({ ok: true }); check(true); schedule(); return false;
    });
    scan(); return true;
  }
  if (installXQuickFollow()) return;
  // END 985 X QUICK FOLLOW UI
  // BEGIN 985 GMGN FOLLOW UI — injected only by the installed extension.
  function installMonitorGmgnFollow() {
    if (window.top !== window || !['https://985monitor.xyz', 'https://www.985monitor.xyz', 'https://985.nz', 'https://www.985.nz'].includes(location.origin)) return;
    const chains = [['eth', 'Ethereum'], ['bsc', 'BSC'], ['base', 'Base'], ['robinhood', 'Robinhood'], ['arc', 'Arc'], ['arbitrum', 'Arbitrum'], ['hyperevm', 'HyperEVM'], ['stable', 'Stable']];
    const labels = {
      add: ['Add to GMGN', '添加到 GMGN'], chain: ['Choose chain', '选择链'],
      added: ['Added ✓', '已添加 ✓'], exists: ['Following ✓', '已关注 ✓'],
      hint: ['Add to your GMGN tracking list. Your GMGN login stays in this browser.', '添加到您自己的 GMGN 追踪列表；登录信息仅留在本机。'],
      choose: ['Select a chain first.', '请先选择要追踪的链。'],
      'login-required': ['Log in to GMGN, then try again.', '请登录 GMGN 后重试。'],
      'open-gmgn': ['GMGN opened. Log in, then return here and click again.', '已打开 GMGN，请登录后返回这里再次点击。'],
      'not-ready': ['GMGN is still loading. Try again when ready.', 'GMGN 页面尚未就绪，加载完成后再试。'],
      'rate-limited': ['GMGN rate limit reached. Please wait before retrying.', 'GMGN 请求限流，请稍后再试。'],
      'list-incomplete': ['Could not verify the full list. Please add in GMGN.', '未能核验完整名单，请到 GMGN 添加。'],
      'rejected': ['GMGN rejected the request. Check GMGN before retrying.', 'GMGN 未接受请求，请到 GMGN 检查后重试。'],
      'unavailable': ['Extension unavailable. Reopen this profile after enabling it.', '插件未就绪，启用后重新打开人物详情。'],
      'unknown': ['Result unconfirmed. Check GMGN before trying again.', '结果未确认，请先到 GMGN 检查，避免重复添加。'],
      'busy': ['A request is in progress. Please wait.', '已有请求正在处理中，请稍候。'],
      'invalid': ['Invalid wallet or chain.', '钱包地址或链无效。'],
    };
    const text = key => (labels[key] || labels.unknown)[/^zh/i.test(document.documentElement.lang) ? 1 : 0];
    const kind = address => /^0x[a-fA-F0-9]{40}$/.test(address) ? 'evm' : /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address) ? 'sol' : '';
    let frame = 0;
    const controls = new Set();
    const style = document.createElement('style');
    style.textContent = '.fomo-profile-wallet-row.gdh-follow-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:5px 7px}.gdh-monitor-follow{grid-column:1/-1;display:flex;align-items:center;justify-content:flex-end;flex:1 0 100%;gap:6px;flex-wrap:wrap}.gdh-monitor-follow button,.gdh-monitor-follow select{box-sizing:border-box;max-width:100%;min-height:24px;padding:3px 7px;border:1px solid #344157;border-radius:6px;background:#151c27;color:#a9c8f5;font:600 11px/1.3 inherit;cursor:pointer}.gdh-monitor-follow button:disabled{cursor:default;opacity:.65}.gdh-monitor-follow button:focus-visible,.gdh-monitor-follow select:focus-visible{outline:2px solid #8fcfc0;outline-offset:2px}.gdh-monitor-follow [role=status]{flex-basis:100%;font-size:11px;line-height:1.4;color:#b6c0cf;text-align:right;overflow-wrap:anywhere}.gdh-monitor-follow [role=status]:empty{display:none}';
    document.head.appendChild(style);
    const render = control => {
      const { button, select, status } = control;
      const label = control.pending ? 'busy' : control.done || 'add';
      button.textContent = control.pending ? (/^zh/i.test(document.documentElement.lang) ? '添加中…' : 'Adding…') : text(label);
      button.title = text('hint');
      button.disabled = !!control.pending || !!control.done;
      if (select) { select.options[0].textContent = text('chain'); select.setAttribute('aria-label', text('chain')); select.disabled = !!control.pending; }
      status.textContent = control.reason ? text(control.reason) : '';
    };
    const scan = () => {
      frame = 0;
      if (!chrome.runtime?.id) { observer.disconnect(); profileObserver.disconnect(); languageObserver.disconnect(); for (const c of controls) c.wrap.remove(); return; }
      const modal = document.querySelector('.fomo-profile-modal');
      if (observedModal !== modal) { profileObserver.disconnect(); observedModal = modal; if (modal) profileObserver.observe(modal, { childList: true, subtree: true }); }
      for (const c of controls) { if (!c.row.isConnected) controls.delete(c); else render(c); }
      document.querySelectorAll('.fomo-profile-modal .fomo-profile-wallet-row').forEach(row => {
        if (row.querySelector('.gdh-monitor-follow')) return;
        const address = row.querySelector('[data-fomo-wallet-copy]')?.getAttribute('data-fomo-wallet-copy') || '';
        const type = kind(address); if (!type) return;
        const wrap = document.createElement('div'); wrap.className = 'gdh-monitor-follow'; wrap.setAttribute('data-i18n-content', '');
        let select = null;
        if (type === 'evm') {
          select = document.createElement('select');
          for (const [value, label] of [['', text('chain')], ...chains]) { const o = document.createElement('option'); o.value = value; o.textContent = label; select.appendChild(o); }
          wrap.appendChild(select);
        }
        const button = document.createElement('button'); button.type = 'button';
        const status = document.createElement('span'); status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite');
        wrap.append(button, status); row.classList.add('gdh-follow-row'); row.appendChild(wrap);
        const control = { row, wrap, button, select, status, pending: false, done: '', reason: '' }; controls.add(control); render(control);
        select?.addEventListener('change', () => { control.done = ''; control.reason = ''; render(control); });
        button.addEventListener('click', async event => {
          // No postMessage write bridge: only a real click on our own control can issue a request.
          if (!event.isTrusted || !row.isConnected || control.pending || control.done || row.querySelector('[data-fomo-wallet-copy]')?.getAttribute('data-fomo-wallet-copy') !== address) return;
          event.preventDefault(); event.stopPropagation();
          const chain = type === 'sol' ? 'sol' : select.value;
          if (!chain) { control.reason = 'choose'; render(control); select.focus(); return; }
          if (!chrome.runtime?.id) { control.reason = 'unavailable'; render(control); return; }
          const name = row.closest('.fomo-profile-modal')?.querySelector('[data-fomo-profile-name]')?.textContent.trim().slice(0, 32) || '';
          control.pending = true; control.reason = ''; render(control);
          let timer;
          try {
            const response = await Promise.race([
              chrome.runtime.sendMessage({ type: '985-gmgn-follow-add', payload: { chain, address, name } }),
              new Promise(resolve => { timer = setTimeout(() => resolve({ ok: false, reason: 'unknown' }), 22000); }),
            ]);
            if (response?.ok === true && ['added', 'exists'].includes(response.status)) control.done = response.status;
            else control.reason = response?.reason || 'unknown';
          } catch { control.reason = 'unavailable'; }
          finally { clearTimeout(timer); control.pending = false; if (row.isConnected) render(control); }
        });
      });
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(scan); };
    // Ignore ordinary feed churn and our own status text; only profile mount/body updates matter.
    let observedModal = null;
    const profileObserver = new MutationObserver(records => {
      if (records.some(r => !r.target.closest?.('.gdh-monitor-follow'))) schedule();
    });
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true });
    const languageObserver = new MutationObserver(schedule);
    languageObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
    chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (message?.type !== '985-gmgn-follow-ping') return false;
      sendResponse({ ok: true }); return false;
    });
    scan();
  }
  installMonitorGmgnFollow();
  // 985.nz currently needs only the wallet bridge; do not run GMGN-page features here.
  if (['985.nz', 'www.985.nz'].includes(location.hostname)) return;
  // END 985 GMGN FOLLOW UI


  // 985monitor 页面只负责一次无感绑定和网页偏好同步。钱包主令牌始终留在同源页面；
  // 扩展拿到的是 90 天只读会话，只能读取当前账号的 FOMO/Pump 配置与事件。
  if (/(^|\.)985monitor\.xyz$/.test(location.hostname)) {
    const readJson = (key, fallback) => {
      try {
        const parsed = JSON.parse(window.localStorage.getItem(key) || fallback);
        return parsed == null ? JSON.parse(fallback) : parsed;
      } catch {
        return JSON.parse(fallback);
      }
    };
    const storageGet = (defaults) => new Promise((resolve, reject) => {
      try { chrome.storage.local.get(defaults, (value) => {
        if (chrome.runtime.lastError) reject(new Error('extension storage unavailable'));
        else resolve(value);
      }); } catch (error) { reject(error); }
    });
    const storageSet = (values) => new Promise((resolve, reject) => {
      try { chrome.storage.local.set(values, () => {
        if (chrome.runtime.lastError) reject(new Error('extension storage unavailable'));
        else resolve();
      }); } catch (error) { reject(error); }
    });
    const accountKey = (value) => (/^0x/i.test(String(value || ''))
      ? String(value || '').toLowerCase() : String(value || ''));
    const pageAuth = () => {
      try {
        const wallet = String(window.localStorage.getItem('xMonitorWalletAddress') || '').trim();
        const token = String(window.localStorage.getItem('xMonitorWalletToken') || '').trim();
        return { wallet, token };
      } catch {
        return { wallet: '', token: '' };
      }
    };
    const pagePrefs = () => {
      let fomoMuted = readJson('xMonitorFomoMutedV1', '[]');
      let fomoPrefs = readJson('xMonitorFomoPrefsV1', '{}');
      let pumpMuted = readJson('xMonitorPumpMutedV1', '[]');
      let pumpPrefs = readJson('xMonitorPumpPrefsV1', '{}');
      if (!Array.isArray(fomoMuted)) fomoMuted = [];
      if (!fomoPrefs || typeof fomoPrefs !== 'object' || Array.isArray(fomoPrefs)) fomoPrefs = {};
      if (!Array.isArray(pumpMuted)) pumpMuted = [];
      if (!pumpPrefs || typeof pumpPrefs !== 'object' || Array.isArray(pumpPrefs)) pumpPrefs = {};
      let onlyMine = true;
      try { onlyMine = window.localStorage.getItem('xMonitorPumpOnlyMineV1') !== 'false'; } catch {}
      return {
        fomo: { muted: fomoMuted, prefs: fomoPrefs },
        pump: { muted: pumpMuted, prefs: pumpPrefs, onlyMine },
      };
    };
    const applyAccountConfig = async (config, session) => {
      if (!config?.connected || !config?.account?.userId) return;
      const at = Date.now();
      const expiresAt = Number(session?.expiresAt || config.sessionExpiresAt) || 0;
      await storageSet({
        monitorFomoConfig: { ...(config.fomo || {}), wallet: config.account.userId, connected: true, revision: config.revision, at },
        monitorPumpConfig: { ...(config.pump || {}), wallet: config.account.userId, connected: true, revision: config.revision, at },
        monitor985SyncStateV1: {
          connected: true,
          accountId: config.account.userId,
          displayName: String(config.account.displayName || ''),
          syncedAt: at,
          expiresAt,
        },
      });
    };
    const pageHeaders = ({ wallet, token }) => ({
      'Content-Type': 'application/json',
      'X-User-Id': wallet,
      'X-User-Token': token,
      'X-Wallet-Address': wallet,
    });
    let syncInflight = null;
    let lastPrefsStamp = '';
    let lastChannelsStamp = '';
    let lastFullSyncAt = 0;
    const syncAccount = async (force = false) => {
      if (!chrome.runtime?.id) return;
      if (syncInflight) return syncInflight;
      let lease = '';
      let retryAfterMs = 0;
      syncInflight = (async () => {
        const permission = await chrome.runtime.sendMessage({ type: '985-monitor-sync-acquire' });
        if (!permission?.ok || !permission.lease) return;
        lease = permission.lease;
        const auth = pageAuth();
        const stored = await storageGet({ monitor985SessionV1: null, monitor985ClientIdV1: '', monitor985SyncStateV1: null });
        let clientId = String(stored.monitor985ClientIdV1 || '').trim();
        if (!clientId) {
          clientId = typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID() : `chrome-${Date.now()}-${Math.random().toString(36).slice(2)}`;
          await storageSet({ monitor985ClientIdV1: clientId });
        }
        const session = stored.monitor985SessionV1;
        const sameAccount = accountKey(session?.accountId) === accountKey(auth.wallet);
        const sessionFresh = sameAccount && session?.token && Number(session.expiresAt) > Date.now() + 24 * 60 * 60 * 1000;
        if (!auth.wallet || !auth.token) {
          if (!session?.token || Number(session.expiresAt) <= Date.now()) {
            await storageSet({ monitor985SyncStateV1: { connected: false, reason: 'login-required', checkedAt: Date.now() } });
          }
          return;
        }
        // Chain/channel choices live in the website's wallet-synced UI prefs,
        // not /api/extension/config. Keep this small, account-scoped snapshot
        // separate so periodic server config refreshes cannot erase it.
        const owner = window.localStorage.getItem('xMonitorUiOwnerV1') || '';
        if (!owner || accountKey(owner) === accountKey(auth.wallet)) {
          const channels = GdhMonitorFeedFilters.captureChannels(readJson('xMonitorPushChannelsV1', '{}'), auth.wallet);
          const stamp = JSON.stringify(channels);
          if (stamp !== lastChannelsStamp) {
            await storageSet({ monitor985ChannelPrefsV1: channels });
            lastChannelsStamp = stamp;
          }
        }
        const prefs = pagePrefs();
        const prefsStamp = JSON.stringify(prefs);
        const needsRebind = !sessionFresh || stored.monitor985SyncStateV1?.reason === 'unauthorized';
        const periodic = Date.now() - lastFullSyncAt >= 3 * 60 * 1000;
        if (!force && !needsRebind && prefsStamp === lastPrefsStamp && !periodic) return;
        const endpoint = needsRebind ? '/api/extension/session' : '/api/extension/prefs';
        const payload = needsRebind ? { clientId, prefs } : { prefs };
        if (!chrome.runtime?.id) return;
        const response = await fetch(endpoint, {
          method: 'POST',
          headers: pageHeaders(auth),
          cache: 'no-store',
          signal: AbortSignal.timeout(20000),
          body: JSON.stringify(payload),
        });
        const body = await response.json().catch(() => null);
        if (!chrome.runtime?.id) return;
        if (!response.ok || body?.ok !== true || !body?.config) {
          if (response.status === 429) {
            const raw = response.headers.get('Retry-After') || '';
            retryAfterMs = Math.max(60000, /^\d+$/.test(raw) ? Number(raw) * 1000 : (Date.parse(raw) - Date.now()) || 0);
          } else if (response.status >= 500) retryAfterMs = 30000;
          if (response.status === 401) {
            await storageSet({ monitor985SyncStateV1: { connected: false, reason: 'login-required', checkedAt: Date.now() } });
          }
          return;
        }
        let activeSession = session;
        if (body.session?.token) {
          activeSession = {
            token: body.session.token,
            clientId: body.session.clientId || clientId,
            expiresAt: Number(body.session.expiresAt) || 0,
            accountId: body.config.account.userId,
          };
          await storageSet({ monitor985SessionV1: activeSession });
        }
        await applyAccountConfig(body.config, activeSession);
        lastPrefsStamp = prefsStamp;
        lastFullSyncAt = Date.now();
        try {
          chrome.runtime.sendMessage({ type: '985-monitor-session-updated' }, () => void chrome.runtime.lastError);
        } catch {}
      })().catch(() => {
        retryAfterMs = 30000;
        // 短暂离线沿用上次已验证配置，后台会继续重试专用只读会话。
      }).finally(async () => {
        if (lease) {
          try { await chrome.runtime.sendMessage({ type: '985-monitor-sync-release', lease, retryAfterMs }); } catch {}
        }
        syncInflight = null;
      });
      return syncInflight;
    };
    // 后台在扩展启动/升级时会 ping 已打开的 985monitor 页面。收到消息说明当前
    // content script 仍然活着，直接同步即可；收不到时后台才会重新注入本文件。
    try {
      chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
        if (message?.type !== '985-monitor-sync-now') return false;
        syncAccount(false);
        sendResponse({ ok: true });
        return false;
      });
    } catch {
      // 扩展正在重载时旧上下文会失效，新注入脚本会重新注册。
    }
    syncAccount(true);
    window.setInterval(() => syncAccount(false), 15000);
    window.addEventListener('focus', () => syncAccount(true));
    window.addEventListener('storage', () => syncAccount(false));
    let preferenceSyncTimer = 0;
    const schedulePreferenceSync = () => {
      clearTimeout(preferenceSyncTimer);
      preferenceSyncTimer = setTimeout(() => syncAccount(false), 250);
    };
    // Same-tab localStorage writes do not emit "storage". The website emits
    // these events for both local edits and restored cross-device preferences.
    window.addEventListener('xmonitor:preferences-applied', schedulePreferenceSync);
    window.addEventListener('xmonitor:preferences-status', schedulePreferenceSync);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') syncAccount(false);
    });
    return;
  }

  // 战壕卡：GMGN 自己写的 testid 优先，构建期的 sentry 标记作兼容
  // （实测有用户页面上一个 data-sentry-* 都没有，只认后者会让整块功能哑掉）
  const CARD_SELECTOR =
    '[data-testid="trench-token-card"], [data-sentry-source-file="TokenItem.tsx"][href*="/token/0x"]';
  const CALLOUT_SELECTOR = '[data-sentry-component="CalloutItem"]';
  const MANIFESTO_SELECTOR = '[data-sentry-component="ManifestoChipInner"]';
  const DEFAULTS = {
    enabled: true,
    showDevPerformance: true,
    showDevTooltip: true,
    enableDevBookmark: true,
    enableCalloutBlacklist: true,
    enableManifestoToast: true,
    enableManifestoTab: true,
    enableSpecialWallet: true,
    mergeTrackingTrades: true,
    disableTrackerPersonNavigation: false,
    enableRemindAlert: true,
    graduateFour: false,
    alertDurationSec: 15,
    graduateFlap: false,
    graduatePump: false,
    enableChartTrackedHoldings: true,
    fomoTranslate: false,
    enableHoldingSurge: true,
    holdingSurgeFollowApp: false,
    holdingSurgeHidePanel: false,
    holdingSurge5mThreshold: 5,
    holdingSurgeThreshold: 20,
    holdingSurgeCooldown: 60,
    addWalletStarPref: { on: false, color: '#f5b83d', pin: false },
    hideLightningTrade: false,
    watchedDevs: [],
    blockedCallers: [],
    blockedTokens: [],
    markedHolders: [
      { address: '0x38e47fece3ea323e864c65410f6458c820eaa897', name: '奶牛' },
      { address: '0xbf004bff64725914ee36d03b87d6965b0ced4903', name: '阿峰大号1' },
      { address: '0xbd28edf53231cd121a963b4b119d3cc4cb3a368a', name: '阿峰大号2' },
      { address: '0x92deb73329794a517f1a8be4925446300f159400', name: '阿峰小号1' },
      { address: '0xb9c970411d72584649c2a41c9d5996df582fcc06', name: '阿峰小号2' },
      { address: '0x2ce9d43d1cba6ae31d7f07bfe0098dfa2d833373', name: '枯坐' },
    ],
    enableMarkedHolders: true,
    enableFlapTax: true,
    // 徽章总开关下面的分项。总开关关掉=全关；开着时这几项各管各的那一种徽章。
    enableFlapTaxBadge: true,
    enableGeniusBadge: true,
    enableBrewFeeBadge: true,
    enableRhPoolBadge: true,
    enableRhDividendBadge: true,
    enableNativePoolBadge: true,
    enableTrackerSideColor: true,
    // 声音默认全关：没人希望装上插件就开始响。
    feedSound: { on: false, kind: 'beep', volume: 70 },
    feedSoundPeople: {},
    priorityStrategyLanguageV1: 'en',
    enableAllPools: true,
    flapRpc: '',
    enableFomoFeed: false,
    enablePumpFeed: true,
    fomoFeedChainOnly: false,
    enableMonitorAggregate: true,
    enableSimilarTokenPanel: true,
    similarTokenCacheMinutes: 5,
    trackedCaMinutes: 60,
    similarTokenPanelPin: null,
    syncGmgnTokenBlacklist: true,
    fomoFeedTypes: { buy: true, sell: true, swap: true, thesis: true, transferIn: true, refund: true },
    specialWallets: [],
    walletRulesV1: null,
    walletRulesLangV1: 'en',
    walletTokenMutesV1: [],
    specialFomoAccounts: [],
    priorityBuyStrategies: {},
    highlightColor: '#f5b83d',
    badgeColors: {
      marked: '#0f766e',
    },
  };

  let settings = { ...DEFAULTS };
  const MONITOR_AGGREGATE_ATTR = 'data-gdh-monitor-aggregate-enabled';

  function syncMonitorAggregateSetting() {
    if (location.hostname !== 'gmgn.ai') return;
    document.documentElement.setAttribute(
      MONITOR_AGGREGATE_ATTR,
      settings.enableMonitorAggregate === false ? '0' : '1',
    );
    document.documentElement.setAttribute('data-gdh-chart-holdings-enabled',
      settings.enableChartTrackedHoldings === false ? '0' : '1');
    document.dispatchEvent(new Event('gdh-monitor-config-changed'));
  }

  document.addEventListener('gdh-chart-holdings-close', () => {
    settings.enableChartTrackedHoldings = false;
    syncMonitorAggregateSetting();
    try {
      chrome.storage.local.set({ enableChartTrackedHoldings: false }, () => void chrome.runtime.lastError);
    } catch { /* Remains closed in this page if the extension was unloaded. */ }
  });

  let watchedMap = new Map();
  let blockedWallets = new Set();
  let blockedHandles = new Set();
  // 特别关注高亮预设色（每个钱包可单独循环切换，首个为默认金色）。
  const SPECIAL_COLOR_PALETTE = [
    '#f5b83d',
    '#ef5350',
    '#43c07a',
    '#4c9ffe',
    '#b48ae0',
    '#ed6ba4',
    '#3ec6c6',
  ];
  let specialWalletMap = new Map();
  let scanScheduled = false;
  let scrollScanTimer = 0;
  let calloutToastTimer = 0;
  let blacklistModalOpen = false;
  let activeCard = null;
  let tooltip = null;

  /** 页面长时间开着时，缓存只保留最近使用的一段，避免跨代币浏览后只增不减。 */
  function setBoundedMap(map, key, value, max) {
    if (map.has(key)) map.delete(key);
    map.set(key, value);
    while (map.size > max) map.delete(map.keys().next().value);
  }

  function rememberBoundedSet(set, value, max) {
    if (set.has(value)) set.delete(value);
    set.add(value);
    while (set.size > max) set.delete(set.values().next().value);
  }

  // Dev 历史最高市值：gmgn.ai/api/v1/dev_created_tokens（同源，带会话，免配置）。
  const DEV_ATH_TTL_MS = 5 * 60 * 1000;
  const DEV_ATH_ERROR_RETRY_MS = 60 * 1000;
  const DEV_ATH_CACHE_MAX = 400;
  const DEV_ATH_GAP_MS = 250;
  const DEV_ATH_QS =
    'device_id=&client_id=gmgn_web&from_app=gmgn&app_ver=&tz_name=Asia%2FShanghai&tz_offset=28800&app_lang=zh-CN&os=web';
  const devAthCache = new Map();
  const devAthQueue = [];
  const devAthQueued = new Set();
  let devAthTimer = 0;

  function getDevAth(creator) {
    if (!creator) return null;
    const hit = devAthCache.get(creator);
    const fresh = hit
      && Date.now() - hit.at < (hit.ok ? DEV_ATH_TTL_MS : DEV_ATH_ERROR_RETRY_MS);
    if (!fresh && !devAthQueued.has(creator)) {
      devAthQueued.add(creator);
      devAthQueue.push(creator);
      if (!devAthTimer) devAthTimer = window.setTimeout(processDevAthQueue, 50);
    }
    return hit && hit.ok && hit.mc > 0 ? hit : null;
  }

  async function processDevAthQueue() {
    devAthTimer = 0;
    if (settings.showDevPerformance === false) {
      devAthQueue.length = 0;
      devAthQueued.clear();
      return;
    }
    const creator = devAthQueue.shift();
    if (!creator) return;
    let entry = { at: Date.now(), ok: false, mc: 0, symbol: '' };
    try {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 10000);
      const res = await fetch(
        `https://gmgn.ai/api/v1/dev_created_tokens/bsc/${creator}?${DEV_ATH_QS}`,
        { credentials: 'include', signal: controller.signal },
      );
      window.clearTimeout(timeout);
      const body = await res.json().catch(() => null);
      if (res.ok && body?.code === 0) {
        const info = body.data?.creator_ath_info;
        entry = {
          at: Date.now(),
          ok: true,
          mc: Number(info?.ath_mc) || 0,
          symbol: String(info?.token_symbol || '').slice(0, 24),
        };
      }
    } catch {
      // 网络失败静默降级：峰段不显示，60s 后允许重试。
    }
    setBoundedMap(devAthCache, creator, entry, DEV_ATH_CACHE_MAX);
    devAthQueued.delete(creator);
    if (entry.ok && entry.mc > 0) scheduleScan();
    if (devAthQueue.length) devAthTimer = window.setTimeout(processDevAthQueue, DEV_ATH_GAP_MS);
  }

  function formatAthMc(value) {
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) return '';
    const fmt = (v) => (v < 10 ? v.toFixed(1).replace(/\.0$/, '') : String(Math.round(v)));
    if (n >= 1e9) return `$${fmt(n / 1e9)}B`;
    if (n >= 1e6) return `$${fmt(n / 1e6)}M`;
    if (n >= 1e3) return `$${fmt(n / 1e3)}K`;
    return `$${Math.round(n)}`;
  }

  function athTierClass(value) {
    const n = Number(value) || 0;
    if (n >= 1e7) return 'gdh-mc-t4';
    if (n >= 1e6) return 'gdh-mc-t3';
    if (n >= 1e5) return 'gdh-mc-t2';
    return 'gdh-mc-t1';
  }

  function normalizeAddress(value) {
    return typeof value === 'string' ? value.toLowerCase() : '';
  }

  // 钱包地址专用。EVM 大小写无关，统一小写便于比对；Solana 是 base58、
  // **大小写敏感**，转小写等于换了个地址——SOL 钱包的特别关注一直失效就是因为这个。
  // 不动通用的 normalizeAddress：那个还被代币地址等处共用，改了会和已存数据对不上。
  const EVM_ADDR_RE = /^0x[a-fA-F0-9]{40}$/;
  const SOL_ADDR_RE = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

  function isWalletAddress(value) {
    const v = String(value || '').trim();
    return EVM_ADDR_RE.test(v) || SOL_ADDR_RE.test(v);
  }

  function normalizeWalletAddress(value) {
    if (typeof value !== 'string') return '';
    const v = value.trim();
    if (SOL_ADDR_RE.test(v)) return v;
    return EVM_ADDR_RE.test(v) ? v.toLowerCase() : '';
  }

  /** 从 /xxx/address/<addr> 这类链接里取钱包地址，EVM 与 Solana 都认。 */
  function walletAddressFromHref(href) {
    const seg = String(href || '').match(/\/address\/([^/?#]+)/)?.[1] || '';
    return normalizeWalletAddress(seg);
  }

  function normalizeHandle(value) {
    return typeof value === 'string' ? value.trim().replace(/^@/, '').toLowerCase() : '';
  }

  function rebuildWatchedMap() {
    watchedMap = new Map(
      (Array.isArray(settings.watchedDevs) ? settings.watchedDevs : [])
        .filter((item) => item && typeof item.address === 'string')
        .map((item) => [
          normalizeAddress(item.address),
          { address: normalizeAddress(item.address), label: String(item.label || '') },
        ]),
    );
  }

  function normalizeBlockedCaller(item) {
    if (!item || typeof item !== 'object') return null;
    const wallet = normalizeAddress(item.wallet);
    const handle = normalizeHandle(item.handle);
    if (!wallet && !handle) return null;
    return {
      wallet,
      handle,
      name: String(item.name || item.handle || item.wallet || '').trim(),
    };
  }

  function getBlockedCallers() {
    return (Array.isArray(settings.blockedCallers) ? settings.blockedCallers : [])
      .map(normalizeBlockedCaller)
      .filter(Boolean);
  }

  function rebuildBlockedCallerIndex() {
    const callers = getBlockedCallers();
    blockedWallets = new Set(callers.map((item) => item.wallet).filter(Boolean));
    blockedHandles = new Set(callers.map((item) => item.handle).filter(Boolean));
  }

  function normalizeSpecialColor(color) {
    if (color === 'rainbow') return 'rainbow';
    if (/^#[0-9a-fA-F]{6}$/.test(String(color || ''))) return String(color).toLowerCase();
    return SPECIAL_COLOR_PALETTE[0];
  }

  function rebuildSpecialWalletSet() {
    specialWalletMap = new Map(
      (Array.isArray(settings.specialWallets) ? settings.specialWallets : [])
        .map((item) => {
          const address = normalizeWalletAddress(item?.address);
          if (!address) return null;
          return [address, {
            label: String(item?.label || ''),
            color: normalizeSpecialColor(item?.color),
            pin: item?.pin === true,
            persistentPin: item?.persistentPin === true,
          }];
        })
        .filter(Boolean),
    );
    // Handles are local star/highlight targets, never addresses for wallet rules or GMGN.
    for (const account of Array.isArray(settings.specialFomoAccounts) ? settings.specialFomoAccounts : []) {
      if (!/^[a-z0-9_.-]{1,64}$/.test(account?.handle || '')) continue;
      specialWalletMap.set('fomo:' + account.handle, {
        label: account.label || account.handle, color: SPECIAL_COLOR_PALETTE[0],
      });
    }
  }

  function formatCount(value) {
    if (value == null || value === '') return '--';
    const number = Number(value);
    return Number.isFinite(number) ? Math.trunc(number).toLocaleString('zh-CN') : '--';
  }

  function getRatioPercent(card) {
    const migrated = card.dataset.gdhMigrated === undefined
      ? Number.NaN
      : Number(card.dataset.gdhMigrated);
    const total = card.dataset.gdhTotal === undefined
      ? Number.NaN
      : Number(card.dataset.gdhTotal);
    if (Number.isFinite(migrated) && Number.isFinite(total) && total > 0) {
      return (migrated / total) * 100;
    }

    const rawRatio = card.dataset.gdhRatio === undefined
      ? Number.NaN
      : Number(card.dataset.gdhRatio);
    if (!Number.isFinite(rawRatio)) return Number.NaN;
    return rawRatio <= 1 ? rawRatio * 100 : rawRatio;
  }

  function formatRatio(card) {
    const percent = getRatioPercent(card);
    if (!Number.isFinite(percent)) return '--';
    if (percent === 0) return '0%';
    if (percent < 0.1) return '<0.1%';
    if (percent < 10) return `${percent.toFixed(1).replace(/\.0$/, '')}%`;
    return `${Math.round(percent)}%`;
  }

  function applyRateColor(performance, percent) {
    const rateKey = Number.isFinite(percent) ? percent.toFixed(6) : 'unknown';
    if (performance.dataset.gdhRateKey === rateKey) return;
    performance.dataset.gdhRateKey = rateKey;

    if (!Number.isFinite(percent)) {
      performance.style.setProperty('--gdh-rate-color', '#8b93a1');
      performance.style.setProperty('--gdh-rate-border', 'rgba(139, 147, 161, 0.38)');
      performance.style.setProperty('--gdh-rate-bg', 'rgba(139, 147, 161, 0.07)');
      performance.style.setProperty('--gdh-rate-glow', 'transparent');
      return;
    }

    const strength = Math.min(1, Math.log1p(Math.max(0, percent)) / Math.log1p(20));
    const saturation = Math.round(18 + (82 * strength));
    const lightness = Math.round(44 + (24 * strength));
    const borderAlpha = (0.34 + (0.56 * strength)).toFixed(2);
    const backgroundAlpha = (0.06 + (0.13 * strength)).toFixed(2);
    const glowAlpha = (0.28 * strength).toFixed(2);
    const color = `hsl(42 ${saturation}% ${lightness}%)`;

    performance.style.setProperty('--gdh-rate-color', color);
    performance.style.setProperty(
      '--gdh-rate-border',
      `hsl(42 ${saturation}% ${lightness}% / ${borderAlpha})`,
    );
    performance.style.setProperty(
      '--gdh-rate-bg',
      `hsl(42 ${saturation}% ${lightness}% / ${backgroundAlpha})`,
    );
    performance.style.setProperty(
      '--gdh-rate-glow',
      `hsl(42 ${saturation}% ${lightness}% / ${glowAlpha})`,
    );
  }

  function clearWatchState(card) {
    delete card.dataset.gdhWatched;
    delete card.dataset.gdhHighlighted;
    delete card.dataset.gdhBadge;
    delete card.dataset.gdhWatchLabel;
    if (card === activeCard) {
      activeCard = null;
      tooltip?.classList.remove('gdh-tooltip--visible');
    }
  }

  function applyDevPerformance(card) {
    const details = card.children[1]?.firstElementChild;
    const metricsRow = details
      ? [...details.children].find((element) => {
        const className = String(element.className);
        return className.includes('h-[24px]')
          && className.includes('font-medium')
          && className.includes('overflow-hidden');
      })
      : null;

    let performance = card.querySelector('.gdh-dev-performance');
    if (settings.showDevPerformance === false || !metricsRow || card.dataset.gdhReady !== '1') {
      performance?.remove();
      return;
    }

    if (!performance) {
      performance = document.createElement('span');
      performance.className = 'gdh-dev-performance';
      metricsRow.prepend(performance);
    }

    const migrated = formatCount(card.dataset.gdhMigrated);
    const total = formatCount(card.dataset.gdhTotal);
    const ratio = formatRatio(card);
    applyRateColor(performance, getRatioPercent(card));

    const ath = getDevAth(normalizeAddress(card.dataset.gdhCreator));
    const rateText = `迁${migrated}发${total}·${ratio}`;
    const mcText = ath ? `峰${formatAthMc(ath.mc)}` : '';
    const tier = ath ? athTierClass(ath.mc) : '';
    const signature = `${rateText}|${mcText}|${tier}`;
    if (performance.dataset.gdhSig !== signature) {
      performance.dataset.gdhSig = signature;
      performance.textContent = '';
      const rateEl = document.createElement('span');
      rateEl.textContent = rateText;
      performance.appendChild(rateEl);
      if (mcText) {
        const sep = document.createElement('span');
        sep.className = 'gdh-dev-performance__sep';
        sep.textContent = '·';
        const mcEl = document.createElement('span');
        mcEl.className = `gdh-dev-performance__mc ${tier}`;
        mcEl.textContent = mcText;
        performance.append(sep, mcEl);
      }
    }
    performance.title = `Dev 发币迁移数：${migrated}\nDev 发币总数：${total}\nDev 发币迁移比例：${ratio}${
      ath ? `\nDev 最高市值币：${ath.symbol || '未知'} ${formatAthMc(ath.mc)}` : ''
    }`;
  }

  function getDeveloperPanelContexts() {
    return [...document.querySelectorAll('div')]
      .filter((element) => (
        element.children.length === 0
        && element.textContent?.trim() === '代币统计'
        && element.getClientRects().length > 0
      ))
      .map((heading) => {
        const container = heading.parentElement;
        const creatorLink = [...container.querySelectorAll('a[href^="/bsc/address/"]')]
          .find((link) => /^\/bsc\/address\/0x[a-fA-F0-9]{40}$/.test(link.getAttribute('href') || ''));
        const match = creatorLink?.getAttribute('href')?.match(/\/bsc\/address\/(0x[a-fA-F0-9]{40})$/);
        const symbolElement = document.querySelector('#token-base-symbol[data-symbol]');
        const symbol = String(symbolElement?.dataset.symbol || symbolElement?.textContent || '').trim();
        if (!container || !match || !symbol) return null;
        return {
          container,
          creator: match[1].toLowerCase(),
          label: `${symbol}dev`,
          insertAfter: container.querySelector('[data-sentry-component="DevFundsSource"]'),
        };
      })
      .filter(Boolean);
  }

  function updateDeveloperButton(button) {
    const address = normalizeAddress(button.dataset.gdhDevAddress);
    const saved = watchedMap.get(address);
    const nextText = saved
      ? `✓ 已收藏 · ${saved.label || address}`
      : '☆ 一键收藏 Dev';
    button.classList.toggle('is-saved', Boolean(saved));
    if (button.textContent !== nextText) button.textContent = nextText;
    button.title = saved
      ? `已收藏 ${address}`
      : `收藏 GMGN Dev ${address}`;
  }

  function saveDeveloper(button) {
    const address = normalizeAddress(button.dataset.gdhDevAddress);
    const label = String(button.dataset.gdhDevLabel || '').trim();
    if (!address || !label) return;

    const current = Array.isArray(settings.watchedDevs) ? settings.watchedDevs : [];
    const next = [
      ...current.filter((item) => normalizeAddress(item?.address) !== address),
      { address, label },
    ];

    button.disabled = true;
    button.textContent = '正在收藏…';
    chrome.storage.local.set({ watchedDevs: next }, () => {
      button.disabled = false;
      const error = chrome.runtime?.lastError;
      if (error) {
        button.textContent = '收藏失败，请重试';
        button.title = error.message;
        return;
      }
      settings.watchedDevs = next;
      rebuildWatchedMap();
      updateDeveloperButton(button);
      scheduleScan();
    });
  }

  function ensureDeveloperBookmarkButtons() {
    if (settings.enableDevBookmark === false) {
      document.querySelectorAll('.gdh-dev-save-button').forEach((button) => button.remove());
      return;
    }

    for (const context of getDeveloperPanelContexts()) {
      let button = context.container.querySelector(':scope > .gdh-dev-save-button');
      if (!button) {
        button = document.createElement('button');
        button.type = 'button';
        button.className = 'gdh-dev-save-button';
        button.addEventListener('click', (event) => {
          event.preventDefault();
          event.stopPropagation();
          saveDeveloper(button);
        });
        if (context.insertAfter) context.insertAfter.insertAdjacentElement('afterend', button);
        else context.container.appendChild(button);
      }
      button.dataset.gdhDevAddress = context.creator;
      button.dataset.gdhDevLabel = context.label;
      updateDeveloperButton(button);
    }
  }

  function applyCardState(card) {
    // 这层护栏只为把范围限定在战壕三列；页面不带 sentry 标记时，
    // 卡片自身的 testid 已经足够说明它就是战壕卡，不能因为没有护栏就整个跳过
    if (!card.closest('[data-sentry-component="PumpSubX"]')
      && !card.matches('[data-testid="trench-token-card"]')) return;

    applyDevPerformance(card);

    const creator = normalizeAddress(card.dataset.gdhCreator);
    const watched = watchedMap.get(creator);
    const highlightEnabled = settings.enabled !== false;
    const tooltipEnabled = settings.showDevTooltip !== false;
    if (!watched || (!highlightEnabled && !tooltipEnabled)) {
      clearWatchState(card);
      return;
    }

    card.dataset.gdhWatched = '1';
    card.dataset.gdhWatchLabel = watched.label;
    if (highlightEnabled) {
      card.dataset.gdhHighlighted = '1';
      card.dataset.gdhBadge = watched.label ? `★ ${watched.label}` : '★ 重点 DEV';
    } else {
      delete card.dataset.gdhHighlighted;
      delete card.dataset.gdhBadge;
    }
  }

  function getCallerFromElement(element) {
    return normalizeBlockedCaller({
      wallet: element.dataset.gdhCallerWallet,
      handle: element.dataset.gdhCallerHandle,
      name: element.dataset.gdhCallerName,
    });
  }

  function callersMatch(left, right) {
    return Boolean(
      (left.wallet && right.wallet && left.wallet === right.wallet)
      || (left.handle && right.handle && left.handle === right.handle),
    );
  }

  function isCallerBlocked(caller) {
    return Boolean(
      settings.enableCalloutBlacklist !== false
      &&
      caller
      && ((caller.wallet && blockedWallets.has(caller.wallet))
        || (caller.handle && blockedHandles.has(caller.handle))),
    );
  }

  function findCalloutHeading(scope) {
    return [...scope.querySelectorAll('span')].find((element) => (
      element.children.length === 0 && element.textContent?.trim() === '喊单'
    ));
  }

  function getCalloutPanelContext() {
    // 2026-08-07 之前的构建：面板根节点带 GlobalCalloutPanel 标记。
    const panel = document.querySelector('[data-sentry-component="GlobalCalloutPanel"]');
    if (panel) {
      const heading = findCalloutHeading(panel);
      const header = heading?.parentElement?.parentElement;
      const controls = header?.children[1];
      if (!heading || !header || !controls) return null;
      return { panel, header, controls };
    }

    // 2026-08-08 GMGN 改版去掉了 GlobalCalloutPanel：改从喊单面板的
    // tab 按钮（我的 / GMGN全部）定位，再用同面板内的“喊单”标题确认。
    for (const tab of document.querySelectorAll('button[data-sentry-component="renderTab"]')) {
      const tabsRow = tab.parentElement?.parentElement;
      const headerBlock = tabsRow?.parentElement;
      const header = headerBlock?.children[0];
      const root = headerBlock?.parentElement;
      if (!header || !root || header === tabsRow) continue;
      const heading = findCalloutHeading(header);
      const controls = heading ? header.children[1] : null;
      if (!heading || !controls) continue;
      return { panel: root, header, controls };
    }
    return null;
  }

  function showCalloutToast(text) {
    const context = getCalloutPanelContext();
    if (!context) return;
    let toast = context.panel.querySelector(':scope > .gdh-callout-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.className = 'gdh-callout-toast';
      context.panel.appendChild(toast);
    }
    toast.textContent = text;
    window.clearTimeout(calloutToastTimer);
    calloutToastTimer = window.setTimeout(() => toast.remove(), 1800);
  }

  function persistBlockedCallers(next, successMessage) {
    const previous = getBlockedCallers();
    settings.blockedCallers = next;
    rebuildBlockedCallerIndex();
    scanCalloutBlacklist();

    chrome.storage.local.set({ blockedCallers: next }, () => {
      const error = chrome.runtime?.lastError;
      if (error) {
        settings.blockedCallers = previous;
        rebuildBlockedCallerIndex();
        scanCalloutBlacklist();
        showCalloutToast('黑名单保存失败');
        return;
      }
      showCalloutToast(successMessage);
    });
  }

  function blockCaller(caller) {
    if (!caller) return;
    const next = [
      ...getBlockedCallers().filter((item) => !callersMatch(item, caller)),
      caller,
    ];
    const label = caller.handle ? `@${caller.handle}` : caller.name || caller.wallet;
    persistBlockedCallers(next, `已屏蔽 ${label}`);
  }

  function unblockCaller(caller) {
    const next = getBlockedCallers().filter((item) => !callersMatch(item, caller));
    const label = caller.handle ? `@${caller.handle}` : caller.name || caller.wallet;
    persistBlockedCallers(next, `已解除 ${label}`);
  }

  function renderBlacklistModal(modal) {
    const callers = getBlockedCallers();
    const key = JSON.stringify(callers);
    if (modal.dataset.gdhBlacklistKey === key) return;
    modal.dataset.gdhBlacklistKey = key;

    const list = modal.querySelector('.gdh-callout-blacklist-list');
    list.replaceChildren();
    if (!callers.length) {
      const empty = document.createElement('div');
      empty.className = 'gdh-callout-blacklist-empty';
      empty.textContent = '暂未屏蔽任何喊单人';
      list.appendChild(empty);
      return;
    }

    for (const caller of callers) {
      const item = document.createElement('div');
      item.className = 'gdh-callout-blacklist-item';

      const identity = document.createElement('div');
      identity.className = 'gdh-callout-blacklist-identity';
      const name = document.createElement('strong');
      name.textContent = caller.name || (caller.handle ? `@${caller.handle}` : caller.wallet);
      const details = document.createElement('span');
      const wallet = caller.wallet
        ? `${caller.wallet.slice(0, 8)}…${caller.wallet.slice(-6)}`
        : '';
      details.textContent = [caller.handle ? `@${caller.handle}` : '', wallet]
        .filter(Boolean)
        .join(' · ');
      identity.append(name, details);

      const removeButton = document.createElement('button');
      removeButton.type = 'button';
      removeButton.className = 'gdh-callout-unblock-button';
      removeButton.textContent = '解除';
      removeButton.addEventListener('pointerdown', (event) => event.stopPropagation());
      removeButton.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        unblockCaller(caller);
      });

      item.append(identity, removeButton);
      list.appendChild(item);
    }
  }

  function ensureBlacklistModal(panel) {
    let modal = panel.querySelector(':scope > .gdh-callout-blacklist-modal');
    if (!blacklistModalOpen) {
      modal?.remove();
      return;
    }

    if (!modal) {
      modal = document.createElement('section');
      modal.className = 'gdh-callout-blacklist-modal';
      modal.addEventListener('pointerdown', (event) => event.stopPropagation());

      const header = document.createElement('div');
      header.className = 'gdh-callout-blacklist-header';
      const title = document.createElement('strong');
      title.textContent = '喊单黑名单';
      const close = document.createElement('button');
      close.type = 'button';
      close.className = 'gdh-callout-blacklist-close';
      close.textContent = '×';
      close.title = '关闭黑名单';
      close.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        blacklistModalOpen = false;
        modal.remove();
        scheduleScan();
      });
      header.append(title, close);

      const list = document.createElement('div');
      list.className = 'gdh-callout-blacklist-list';
      modal.append(header, list);
      panel.appendChild(modal);
    }
    renderBlacklistModal(modal);
  }

  function ensureCalloutControls() {
    const context = getCalloutPanelContext();
    if (!context) return;
    context.panel.classList.add('gdh-callout-panel-host');

    let button = context.controls.querySelector(':scope > .gdh-callout-blacklist-button');
    if (!button) {
      button = document.createElement('button');
      button.type = 'button';
      button.className = 'gdh-callout-blacklist-button';
      button.title = '管理喊单黑名单';
      button.addEventListener('pointerdown', (event) => event.stopPropagation());
      button.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        blacklistModalOpen = !blacklistModalOpen;
        if (blacklistModalOpen) maniListOpen = false;
        scheduleScan();
      });
      context.controls.prepend(button);
    }

    const count = getBlockedCallers().length;
    const text = count ? `黑名单 ${count}` : '黑名单';
    if (button.textContent !== text) button.textContent = text;
    button.classList.toggle('is-active', blacklistModalOpen);
    ensureBlacklistModal(context.panel);
  }

  function ensureCalloutBlockButton(card) {
    const addressView = card.querySelector('[data-sentry-component="WalletAddressView"]');
    const addressLink = addressView?.closest('a[href*="/address/"]');
    const titleRow = addressLink?.parentElement;
    if (!titleRow) return;

    let button = titleRow.querySelector(':scope > .gdh-callout-block-button');
    if (!button) {
      button = document.createElement('button');
      button.type = 'button';
      button.className = 'gdh-callout-block-button';
      button.textContent = '屏蔽';
      button.title = '一键屏蔽此喊单人';
      button.addEventListener('pointerdown', (event) => event.stopPropagation());
      button.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        blockCaller(getCallerFromElement(card));
      });
      titleRow.appendChild(button);
    }
  }

  function applyCalloutCardState(card) {
    const host = card.closest('.gmgn-vlist-item') || card;
    if (host.dataset.gdhCalloutHost !== '1') host.dataset.gdhCalloutHost = '1';
    const caller = getCallerFromElement(card);
    const blocked = isCallerBlocked(caller);
    if (blocked) host.dataset.gdhCallerBlocked = '1';
    else delete host.dataset.gdhCallerBlocked;
    if (caller) ensureCalloutBlockButton(card);
  }

  function applyManifestoState(chip) {
    const blocked = isCallerBlocked(getCallerFromElement(chip));
    if (blocked) chip.dataset.gdhCallerBlocked = '1';
    else delete chip.dataset.gdhCallerBlocked;
  }

  // ---- Flap / Genius 代币税收徽章（共用原生税标槽位） ----
  // 数据全部由用户浏览器直连公开 BSC RPC 读链上合约得到，不经任何第三方服务。
  // Genius 按官方工厂注册记录确认，不按币名、地址尾号或总税率猜测。
  const FLAP_ADDR_RE = /^0x[a-fA-F0-9]{36}(?:7777|8888)$/;
  const flapInfoCache = new Map();
  const flapPending = new Set();
  // 取失败的币的重试账本：{ at, tries }。not-flap 不进这里（那是定论）。
  const flapRetry = new Map();
  const FLAP_RETRY_BASE = 8000;
  const FLAP_RETRY_MAX = 5;
  const FLAP_CACHE_MAX = 400;
  const FLAP_SUCCESS_TTL = 5 * 60 * 1000;

  /** feeConfigV3 前四项是市场收款；由 Lens 再判定是真金库还是创作者收款。 */
  function flapMarketMode(dist) {
    const recipients = Array.isArray(dist?.marketRecipients)
      ? dist.marketRecipients : (Array.isArray(dist?.vault) ? dist.vault : []);
    const bps = Number(dist?.marketBps) || recipients.reduce((sum, item) => sum + Number(item?.bps || 0), 0);
    if (bps <= 0) return null;
    if (dist?.isVault === true) return { bps, icon: '🎁', name: '金库', cls: 'gift', pri: 1 };
    if (dist?.isVault === false) return { bps, icon: '👨‍🍳', name: '创作者收款', cls: 'creator', pri: 2 };
    return { bps, icon: '💰', name: '市场收款', cls: 'market', pri: 2 };
  }

  /** 按税收去向判定模式，与展示图标一一对应。 */
  function flapMode(dist) {
    if (!dist) return { icon: '❓', name: '未知', cls: 'unknown' };
    const parts = [
      { bps: dist.dividendBps, icon: '💎', name: '持币分红', cls: 'holder', pri: 0 },
      flapMarketMode(dist),
      { bps: dist.deflationBps, icon: '🔥', name: '销毁通缩', cls: 'burn', pri: 3 },
      { bps: dist.lpBps, icon: '💧', name: '加池子', cls: 'lp', pri: 4 },
    ].filter((x) => x?.bps > 0).sort((a, b) => b.bps - a.bps || a.pri - b.pri);
    if (!parts.length) return { icon: '❓', name: '无分配', cls: 'unknown' };
    if (parts.length > 1) return { icon: parts[0].icon, name: '混合分配', cls: 'hybrid', multi: parts.length };
    return parts[0];
  }

  const flapPct = (bps) => `${(Number(bps || 0) / 100).toFixed(Number(bps) % 100 ? 2 : 0)}%`;
  const flapShort = (addr) => (addr && !/^0x0+$/.test(addr) ? `${addr.slice(0, 6)}…${addr.slice(-4)}` : '—');

  /**
   * 徽章正文，格式对齐技术瓜 FlapFeeInfo：
   *   🪙底池币 | 各去向（按占比降序）
   * 每段是 emoji + 占比，满 100% 时只留 emoji；占比最大的那段额外带 →收款资产
   * （分红→分红币，金库/加池→底池币，销毁不带）。
   */
  /** 符号规范化，与技术瓜一致：去标点、WBNB 归一为 BNB、拉丁最多 4 字、中文最多 6 字。 */
  function flapSym(sym) {
    const cleaned = String(sym || '').trim().replace(/[^一-鿿A-Za-z0-9]/g, '');
    if (!cleaned) return '';
    if (/[一-鿿]/.test(cleaned)) return cleaned.slice(0, 6);
    const raw = cleaned.toUpperCase();
    if (raw === 'WBNB') return 'BNB';
    return raw.slice(0, 4);
  }

  /** 底池币需要保留可辨识名称；分红箭头仍用上面的紧凑四字符格式。 */
  function flapPoolSym(sym) {
    const cleaned = String(sym || '').trim().replace(/[^一-鿿A-Za-z0-9]/g, '');
    if (!cleaned) return '';
    if (/[一-鿿]/.test(cleaned)) return cleaned.slice(0, 8);
    const raw = cleaned.toUpperCase();
    if (raw === 'WBNB') return 'BNB';
    return raw.slice(0, 8);
  }

  function flapSegPct(bps) {
    const n = Number(bps) || 0;
    if (n % 100 === 0) return `${n / 100}%`;
    return `${String((n / 100).toFixed(1)).replace(/\.0$/, '')}%`;
  }

  function flapBadgeText(info) {
    const d = info.dist;
    if (!d) return `🪙${flapPoolSym(info.quoteSymbol)}`.trim() || '❓';
    const market = flapMarketMode(d);
    const segs = [
      { kind: 'holder', emoji: '💎', bps: d.dividendBps, pri: 0 },
      market && { kind: market.cls, emoji: market.icon, bps: market.bps, pri: market.pri },
      { kind: 'burn', emoji: '🔥', bps: d.deflationBps, pri: 3 },
      { kind: 'lp', emoji: '💧', bps: d.lpBps, pri: 4 },
    ].filter((x) => x?.bps > 0).sort((a, b) => b.bps - a.bps || a.pri - b.pri);
    if (!segs.length) return `🪙${flapPoolSym(info.quoteSymbol)}`.trim() || '❓';

    const top = segs[0].kind;
    const topSym = top === 'holder'
      ? flapSym(info.dividendSymbol)
      : (top === 'burn' ? '' : flapSym(info.quoteSymbol));
    const fee = segs.map((seg) => {
      const base = `${seg.emoji}${seg.bps === 10000 ? '' : flapSegPct(seg.bps)}`;
      return seg.kind === top && topSym ? `${base}→${topSym}` : base;
    }).join('');
    const pool = flapPoolSym(info.quoteSymbol);
    return pool ? `🪙${pool} | ${fee}` : fee;
  }

  function flapTooltipText(info) {
    const d = info.dist;
    const pair = info.tokenSymbol && info.quoteSymbol
      ? `${info.tokenSymbol}/${info.quoteSymbol}` : '';
    const lines = [
      `总税率 ${flapPct(info.taxBps)}（买 ${flapPct(info.buyTaxBps)} / 卖 ${flapPct(info.sellTaxBps)}）`,
    ];
    if (d) {
      lines.push('—— 税收分配 ——');
      if (d.dividendBps) {
        const sym = info.dividendSymbol ? `${info.dividendSymbol} ` : '';
        lines.push(`💎 持币分红 ${flapPct(d.dividendBps)}　分红资产 ${sym}${flapShort(d.dividendToken)}`);
      }
      if (d.lpBps) lines.push(`💧 加池子 ${flapPct(d.lpBps)}`);
      if (d.deflationBps) lines.push(`🔥 销毁通缩 ${flapPct(d.deflationBps)}`);
      const market = flapMarketMode(d);
      const recipients = Array.isArray(d.marketRecipients)
        ? d.marketRecipients : (Array.isArray(d.vault) ? d.vault : []);
      recipients.forEach((v, i) => {
        if (!v.bps) return;
        const index = recipients.length > 1 ? i + 1 : '';
        lines.push(`${market?.icon || '💰'} ${market?.name || '市场收款'}${index} ${flapPct(v.bps)}　${flapShort(v.address)}`);
      });
      if (d.commissionBps) lines.push(`平台抽成 ${flapPct(d.commissionBps)}`);
    }
    lines.push(`底池 ${pair ? pair + '　' : ''}${flapShort(info.mainPool)}`);
    lines.push('数据直读链上，未经任何第三方服务');
    return lines.join('\n');
  }

  /**
   * GMGN 的图标是 <svg><text> + 图标字体，textContent 里会混进一个私用区码点
   * （实测搜索结果的税标是 "Tax 1.25%"），trim 去不掉。比对前先把这类
   * 不可见装饰字符剥掉，否则 ^Tax 永远匹配不上。
   */
  function chipText(el) {
    return (el.textContent || '').replace(/[-​-‍﻿️]/g, '').trim();
  }

  /** GMGN 原生的税率小标签：文案形如 Tax 2% / Tax 2%/5%。 */
  function findNativeTaxChip(card) {
    const re = /^Tax\s*[\d.]+%(\s*\/\s*[\d.]+%)?$/i;
    // 取最内层那个：外层容器的文本同样含 Tax x%，挂到外层会连累同行别的内容。
    // 旧规则要求「没有子元素」，而现在税标里有一个图标 <svg>，于是一个也认不出来。
    return [...card.querySelectorAll('div,span')].find((el) => (
      re.test(chipText(el)) && ![...el.children].some((kid) => re.test(chipText(kid)))
    )) || null;
  }

  /** 竖排容器：往里插一个兄弟节点等于「另起一行」，不会挤掉同一行的别的列。 */
  function isColumnFlow(el) {
    const { display, flexDirection } = getComputedStyle(el);
    if (display === 'block' || display === 'flow-root' || display === 'list-item') return true;
    return (display === 'flex' || display === 'inline-flex') && flexDirection.startsWith('column');
  }

  /** 在币名那一行下面开一行专门放徽章；这一行由插件自己创建和维护。 */
  function tokenMetaOwnRow(card, native, rowClass, roomKey) {
    let existing = card.querySelector(`:scope .${rowClass}`);
    if (existing) return existing;

    // 徽章行紧跟币名行（0.33.1 起的定位，塞进币名行会被 ellipsis 裁掉）。
    // 多出这一行会顶到下面 GMGN 的定高指标行（Dev 战绩挂在那儿，
    // `h-[24px] overflow-hidden`），所以给卡片打上标记，由 CSS 放开
    // 卡片与指标行的高度限制——不是互相挤，而是把卡片撑高、都完整显示。
    //
    // 必须停在「竖排容器里的那一行」。搜索结果整行是横向 flex、每一列宽度写死
    // （市值列 w-[88px]），往横向容器里插一行 width:100% 的兄弟就会把市值挤出去
    // ——0.46.106 之前「搜索结果徽章盖住市值」正是这么来的。找不到竖排落点就
    // 干脆不挂：宁可少一个徽章，也不能把 GMGN 自己的列顶跑。
    let anchor = native;
    if (!anchor) return null;
    for (let level = 0; level < 6 && anchor.parentElement && anchor.parentElement !== card; level += 1) {
      if (isColumnFlow(anchor.parentElement)) break;
      anchor = anchor.parentElement;
    }
    if (!anchor.parentElement || !isColumnFlow(anchor.parentElement)) return null;

    card.dataset[roomKey] = '1';
    const line = document.createElement('div');
    line.className = rowClass;
    anchor.insertAdjacentElement('afterend', line);
    return line;
  }

  function flapOwnRow(card, native) {
    return tokenMetaOwnRow(card, native, 'gdh-flap-row', 'gdhFlapRoom');
  }

  function restoreFlapNative(native) {
    // 兼容旧版留下的内联隐藏；新版仅用自有属性隐藏，不覆盖原生样式。
    if (native.style.getPropertyValue('display') === 'none'
      && native.style.getPropertyPriority('display') === 'important') native.style.removeProperty('display');
    native.removeAttribute('data-gdh-flap-native');
  }

  function clearFlapCard(card) {
    card.querySelectorAll('.gdh-flap-row, .gdh-flap').forEach((el) => el.remove());
    card.querySelectorAll('[data-gdh-flap-native]').forEach(restoreFlapNative);
    card.querySelectorAll('[data-gdh-flap-slot]').forEach((el) => el.removeAttribute('data-gdh-flap-slot'));
    delete card.dataset.gdhFlapRoom;
    delete card.dataset.gdhFlapKey;
  }

  /** 战壕是定高虚拟列表：只替换原税标的显示位置，不增加行、不改卡片高度。 */
  function flapTrenchOwnRow(card, native) {
    const host = native?.parentElement;
    if (!host || host === card || !card.contains(native) || host.closest('.gdh-flap-row')) {
      clearFlapCard(card);
      return null;
    }
    let row = card.querySelector('.gdh-flap-row');
    // React 会替换/移动税标；缓存行存在不代表它还在正确的位置。
    card.querySelectorAll('[data-gdh-flap-native]').forEach((el) => {
      if (el !== native) restoreFlapNative(el);
    });
    card.querySelectorAll('[data-gdh-flap-slot]').forEach((el) => {
      if (el !== host) el.removeAttribute('data-gdh-flap-slot');
    });
    delete card.dataset.gdhFlapRoom;
    if (!row) {
      row = document.createElement('div');
      row.className = 'gdh-flap-row gdh-flap-row--trench';
    } else if (!row.classList.contains('gdh-flap-row--trench')) {
      row.classList.add('gdh-flap-row--trench');
    }
    if (row.previousElementSibling !== native) native.insertAdjacentElement('afterend', row);
    // 仅收窄税标自己的包装层，不能改币名/市值共用的原生横排。
    if ([...host.children].every((el) => el === native || el === row)) {
      if (!host.hasAttribute('data-gdh-flap-slot')) host.setAttribute('data-gdh-flap-slot', '1');
    } else host.removeAttribute('data-gdh-flap-slot');
    return row;
  }

  function clearFlapBadges() {
    if (!document.querySelector('.gdh-flap-row, .gdh-flap, [data-gdh-flap-room], [data-gdh-flap-native], [data-gdh-flap-slot]')) return;
    document.querySelectorAll('[data-gdh-flap-native]').forEach(restoreFlapNative);
    document.querySelectorAll('[data-gdh-flap-slot]').forEach((el) => el.removeAttribute('data-gdh-flap-slot'));
    document.querySelectorAll('.gdh-flap-row, .gdh-flap').forEach((el) => el.remove());
    document.querySelectorAll('[data-gdh-flap-room]').forEach((el) => {
      delete el.dataset.gdhFlapRoom;
      delete el.dataset.gdhFlapKey;
    });
    document.querySelectorAll('.gdh-token-detail-badges:empty').forEach(el => el.remove());
  }

  // Shared detail strip below the native header. Fee and marked-holder switches remain independent.
  function tokenDetailBadgeRow(create = true) {
    const route = currentTokenRoute();
    const anchor = document.querySelector('[data-sentry-component="BaseInfoBar"]') || document.querySelector('h1');
    const renderedAddress = anchor?.querySelector('#token-base-address[data-addr]')?.dataset.addr;
    const key = route ? `${route.chain}|${route.address}` : '';
    const ready = !!(key && anchor?.parentElement && (!renderedAddress || renderedAddress.toLowerCase() === route.address.toLowerCase()));
    let row = null;
    document.querySelectorAll('.gdh-token-detail-badges').forEach(el => {
      if (!ready || el.dataset.gdhDetailToken !== key || el.parentElement !== anchor.parentElement || row) el.remove();
      else row = el;
    });
    if (!ready) return null;
    if (!row && create) {
      row = document.createElement('div');
      row.className = 'gdh-token-detail-badges';
      row.dataset.gdhDetailToken = key;
    }
    if (row && row.previousElementSibling !== anchor) anchor.insertAdjacentElement('afterend', row);
    return row;
  }

  function geniusTrenchLink(card, token) {
    return [...card.querySelectorAll('a[href*="genius.fun/token/"]')].find(link => {
      try {
        const url = new URL(link.href);
        return url.origin === 'https://genius.fun' && url.pathname.toLowerCase() === `/token/${token}`;
      } catch { return false; }
    }) || null;
  }

  function geniusTrenchOwnRow(card, native, token) {
    if (native) {
      const row = flapTrenchOwnRow(card, native);
      if (row?.classList.contains('gdh-flap-row--genius-icon')) row.classList.remove('gdh-flap-row--genius-icon');
      return row;
    }
    // Before GMGN loads its tax chip, attach to its Genius platform icon, not guessed card levels.
    const link = geniusTrenchLink(card, token);
    if (!link) return void clearFlapCard(card);
    card.querySelectorAll('[data-gdh-flap-native]').forEach(restoreFlapNative);
    card.querySelectorAll('[data-gdh-flap-slot]').forEach(el => el.removeAttribute('data-gdh-flap-slot'));
    let row = card.querySelector('.gdh-flap-row');
    if (!row) row = document.createElement('div');
    const cls = 'gdh-flap-row gdh-flap-row--trench gdh-flap-row--genius-icon';
    if (row.className !== cls) row.className = cls;
    if (row.parentElement !== link) link.appendChild(row);
    return row;
  }

  // flap 官方税收详情页；Flap 目前只在 BSC，链名它那边写作 bnb
  function flapTaxUrl(token) {
    if (!FLAP_ADDR_RE.test(token || '')) return '';
    return `https://flap.sh/bnb/${token.toLowerCase()}/taxinfo?lang=zh`;
  }

  function geniusBadgeText(info) {
    return `${info.creatorPayoutBps > 25 ? '⚠' : '✓'} Genius ${flapPct(info.creatorPayoutBps)}`;
  }

  function geniusTooltipText(info) {
    const zh = settings.priorityStrategyLanguageV1 === 'zh';
    const lines = ['Genius.fun · BSC',
      `${zh ? '总交易费率' : 'Total trading fee'}: ${flapPct(info.totalBps)}`];
    if (info.toFoundation) lines.push(`${zh ? '基金会累积' : 'Foundation accumulation'}: ${flapPct(info.destinationBps)}`);
    lines.push(`Creator payout: ${flapPct(info.creatorPayoutBps)}`,
      `Genius platform: ${flapPct(info.platformBps)}`,
      `${zh ? '代币回购销毁' : 'Meme buyback and burn'}: ${flapPct(info.buybackBps)}`,
      `${zh ? '额外分成去向' : 'Destination'}: ${info.toFoundation ? 'Foundation' : 'Creator'}`,
      `Creator: ${info.creator}`);
    if (info.toFoundation) lines.push(`Foundation vault: ${info.foundationVault}`);
    lines.push('', info.creatorPayoutBps > 25
      ? (zh ? '⚠ Creator payout 超过 0.25%' : '⚠ Creator payout exceeds 0.25%')
      : (zh ? '✓ Creator payout 不超过 0.25%' : '✓ Creator payout is at most 0.25%'),
    zh ? '仅费率标记，不代表代币安全。数据直读链上。' : 'Fee indicator only, not a token safety rating. Read on-chain.',
    zh ? '点击打开 Genius 官方详情' : 'Click to open Genius token details');
    return lines.join('\n');
  }

  // ---- Brew 池子税徽章 ----
  // Brew 的手续费是 PancakeSwap V3 池子的费率档（GMGN 显示成「总税率」），不是代币税。
  // 徽章补上 GMGN 看不到的那一半：平台拿走多少、创作者那份最后去了哪。
  const BREW_MODES = {
    burn: { cls: 'burn', emoji: '🔥', en: 'Holder rewards: buyback & burn', zh: '持有人奖励：回购销毁' },
    dividend: { cls: 'holder', emoji: '💎', en: 'Dividends to holders', zh: '分红给持有人' },
    creator: { cls: 'creator', emoji: '👨‍🍳', en: 'Creator fees', zh: '创作者收取' },
  };

  /** V3 费率档单位是百万分之一：10000 = 1%。 */
  const brewFeePct = (fee) => flapPct(Number(fee || 0) / 100);

  function brewTokenUrl(token) {
    return /^0x[a-f0-9]{40}$/.test(token || '') ? `https://brewfamily.dev/token/?address=${token}` : '';
  }

  function brewBadgeText(info) {
    const mode = BREW_MODES[info.mode] || BREW_MODES.creator;
    return `🍺${brewFeePct(info.fee)} | ${mode.emoji}${flapSegPct(info.creatorBps)}`;
  }

  function brewTooltipText(info) {
    const zh = settings.priorityStrategyLanguageV1 === 'zh';
    const mode = BREW_MODES[info.mode] || BREW_MODES.creator;
    const kind = { standard: zh ? '标准' : 'Standard', dividend: zh ? '分红币' : 'Dividend', multipair: zh ? '多池' : 'Multi-pair' }[info.brewKind] || info.brewKind;
    const quotes = (info.quoteSymbols || []).filter(Boolean).join(' / ');
    const lines = [`Brew · ${kind} · ${zh ? mode.zh : mode.en}`,
      zh ? `池费 ${brewFeePct(info.fee)}（PancakeSwap V3 费率档，买卖都收；GMGN 显示为总税率）`
        : `Pool fee ${brewFeePct(info.fee)} (PancakeSwap V3 fee tier on every trade; GMGN shows it as tax)`,
      zh ? '—— 手续费分配 ——' : '— Fee split —',
      `${zh ? '平台' : 'Protocol'} ${flapSegPct(info.protocolBps)}`];
    if (info.mode === 'burn') {
      lines.push(zh ? `🔥 创作者 ${flapSegPct(info.creatorBps)} → 回购本币并销毁，不发到钱包`
        : `🔥 Creator ${flapSegPct(info.creatorBps)} → buys the token back and burns it (no wallet payouts)`,
      `${zh ? '分配器' : 'Distributor'} ${flapShort(info.distributor)}`);
    } else if (info.mode === 'dividend') {
      lines.push(zh ? `💎 创作者 ${flapSegPct(info.creatorBps)} → 按持仓分红给持有人`
        : `💎 Creator ${flapSegPct(info.creatorBps)} → paid out to holders as dividends`,
      `${zh ? '分红跟踪器' : 'Dividend tracker'} ${flapShort(info.tracker)}`);
    } else {
      lines.push(zh ? `👨‍🍳 创作者 ${flapSegPct(info.creatorBps)} → 收款地址 ${flapShort(info.recipient)}`
        : `👨‍🍳 Creator ${flapSegPct(info.creatorBps)} → recipient ${flapShort(info.recipient)}`);
    }
    if (quotes) lines.push(`${zh ? '计价' : 'Quote'} ${quotes}`);
    lines.push(zh ? '数据直读链上，未经任何第三方服务' : 'Read directly on-chain, no third-party service',
      '', zh ? '点击打开 Brew 代币页' : 'Click to open the Brew token page');
    return lines.join('\n');
  }

  /**
   * 分项开关：Flap 税收徽章与 Genius 创作者分成徽章各管各的。
   * 判断放在这里而不是 ensureFlapBadge 里，是为了让关掉的那一种连自有徽章行
   * 都不会创建——空行虽然看不见，但会占掉卡片的一行高度。
   */
  function flapBadgeEnabled(token) {
    const info = flapInfoCache.get(token);
    if (!info?.ok) return false;
    if (info.kind === 'brew') return settings.enableBrewFeeBadge !== false;
    return info.kind === 'genius'
      ? settings.enableGeniusBadge !== false
      : settings.enableFlapTaxBadge !== false;
  }

  function ensureFlapBadge(host, token, native) {
    const info = flapInfoCache.get(token);
    const genius = info?.kind === 'genius';
    const compact = genius && host.classList.contains('gdh-flap-row--trench');
    let badge = host.querySelector(':scope > .gdh-flap');
    if (!info || info.ok === false) {
      if (info && info.ok === false) {
        badge?.remove();
        // 读不到就把原生标签还回去，别让人两头落空
        if (native?.hasAttribute('data-gdh-flap-native')) restoreFlapNative(native);
        // 用户报「徽章不显示」时，看这个属性就知道是节点没取到还是压根不是 Flap 币
        host.dataset.gdhFlapFail = info.reason || 'unknown';
      }
      return;
    }
    delete host.dataset.gdhFlapFail;
    // 信息比原生的全，藏掉原生税标避免重复（读不到数据时上面已还原）
    if (compact && native?.hasAttribute('data-gdh-flap-native')) restoreFlapNative(native);
    if (!compact && native?.isConnected && !native.hasAttribute('data-gdh-flap-native')) native.setAttribute('data-gdh-flap-native', '1');
    if (!badge) {
      badge = document.createElement('span');
      badge.className = 'gdh-flap';
      badge.setAttribute('role', 'link');
      badge.setAttribute('tabindex', '0');
      // 徽章常嵌在 GMGN 自己的卡片链接里，直接点会被带去代币页；
      // 这里拦下冒泡与默认行为，自己开 flap 的税收详情页。
      const go = (event) => {
        event.preventDefault();
        event.stopPropagation();
        const token = badge.dataset.gdhFlapToken || '';
        const url = badge.dataset.gdhFeeKind === 'genius' && /^0x[a-f0-9]{40}$/.test(token)
          ? `https://genius.fun/token/${token}`
          : badge.dataset.gdhFeeKind === 'brew' ? brewTokenUrl(token) : flapTaxUrl(token);
        if (url) window.open(url, '_blank', 'noopener,noreferrer');
      };
      badge.addEventListener('pointerdown', (event) => event.stopPropagation());
      badge.addEventListener('click', go);
      badge.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') go(event);
      });
      host.appendChild(badge);
    }
    if (genius && (!Number.isInteger(info.creatorPayoutBps) || info.creatorPayoutBps < 0)) {
      badge.remove();
      if (native?.hasAttribute('data-gdh-flap-native')) restoreFlapNative(native);
      return;
    }
    const brew = info.kind === 'brew';
    const kind = genius ? 'genius' : brew ? 'brew' : 'flap';
    if (badge.dataset.gdhFeeKind !== kind) badge.dataset.gdhFeeKind = kind;
    const mode = genius ? { cls: info.creatorPayoutBps > 25 ? 'genius-warning' : 'genius-check' }
      : brew ? (BREW_MODES[info.mode] || BREW_MODES.creator) : flapMode(info.dist);
    const className = `gdh-flap is-${mode.cls}`;
    if (badge.className !== className) badge.className = className;
    if (badge.dataset.gdhFlapToken !== token) badge.dataset.gdhFlapToken = token;
    const text = compact ? (info.creatorPayoutBps > 25 ? '⚠' : '✓')
      : genius ? geniusBadgeText(info) : brew ? brewBadgeText(info) : flapBadgeText(info);
    if (badge.textContent !== text) badge.textContent = text;
    const label = genius ? geniusBadgeText(info) : text;
    if (badge.getAttribute('aria-label') !== label) badge.setAttribute('aria-label', label);
    const title = genius ? geniusTooltipText(info) : brew ? brewTooltipText(info) : `${mode.name}
${flapTooltipText(info)}

点击打开 flap 税收详情页`;
    if (badge.title !== title) badge.title = title;
  }

  /**
   * 取一次链上信息。要点是区分两种「没取到」：
   * - not-flap：这币根本不是 Flap 系（地址尾号 7777/8888 只是撞了个巧），是定论，别再问；
   * - 其它（节点抖动 / SW 正好被挂起 / 网络闪断）：是暂时的，必须能重试。
   * 之前这里把两种一起写进 flapInfoCache 且没有 TTL，一次抖动就把这个币永久钉死，
   * 徽章直到整页刷新都不会再出现——「开了却不显示」就是这么来的。
   */
  function requestFlapInfo(token) {
    if (flapPending.has(token)) return;
    const cached = flapInfoCache.get(token);
    if (cached) {
      if (cached.reason === 'not-flap') return;
      const last = flapRetry.get(token);
      if (cached.ok) {
        if (Date.now() - Number(cached.fetchedAt || 0) < FLAP_SUCCESS_TTL) return;
        // 刷新失败仍展示旧值，并冷却五分钟后再试，避免页面扫描持续打节点。
        if (last && Date.now() - last.at < FLAP_SUCCESS_TTL) return;
      } else {
        if (!last) return;
        // 指数退避，别拿一堆失败的币去连打节点
        const delay = last.tries >= FLAP_RETRY_MAX ? FLAP_SUCCESS_TTL : FLAP_RETRY_BASE * 2 ** (last.tries - 1);
        if (Date.now() - last.at < delay) return;
      }
    }
    if (flapPending.size >= 4) return;
    flapPending.add(token);
    chrome.runtime.sendMessage({
      type: 'token-fee-info',
      payload: { token, rpc: String(settings.flapRpc || '').trim() },
    }).then((res) => {
      // sendMessage 在 SW 被挂起时会拿到 undefined，那也是暂时的，同样要能重试
      if (res?.ok) {
        setBoundedMap(flapInfoCache, token, { ...res, fetchedAt: Date.now() }, FLAP_CACHE_MAX);
        flapRetry.delete(token);
      } else if (res?.reason === 'not-flap') {
        setBoundedMap(flapInfoCache, token, res, FLAP_CACHE_MAX);
        flapRetry.delete(token);
      } else {
        if (!cached?.ok || cached.kind === 'genius') {
          setBoundedMap(flapInfoCache, token, res || { ok: false, reason: 'no-response' }, FLAP_CACHE_MAX);
        }
        setBoundedMap(flapRetry, token, { at: Date.now(), tries: (flapRetry.get(token)?.tries || 0) + 1 }, FLAP_CACHE_MAX);
      }
    }).catch(() => {
      if (!cached?.ok || cached.kind === 'genius') setBoundedMap(flapInfoCache, token, { ok: false, reason: 'no-response' }, FLAP_CACHE_MAX);
      setBoundedMap(flapRetry, token, { at: Date.now(), tries: (flapRetry.get(token)?.tries || 0) + 1 }, FLAP_CACHE_MAX);
    }).finally(() => {
      flapPending.delete(token);
      scheduleScan();
    });
  }

  /**
   * 搜索结果所在的容器。GMGN 当前把全局搜索放在 `.pi-modal-wrap` 中；
   * 同时保留标准 dialog / aria-modal 作为布局兼容。搜索框本身仍用 placeholder
   * 作语义锚，但只接受它所在的原生模态框，绝不沿父节点爬到页面根布局——
   * 否则搜索框未展开时，根布局里的战壕/追踪链接也会被误当成搜索结果。
   */
  function searchScopes() {
    const inputs = document.querySelectorAll(
      'input[placeholder*="合约"], input[placeholder*="代币名"], input[placeholder*="代码"], input[placeholder*="Contract"], input[placeholder*="Search"]',
    );
    const scopes = new Set();
    inputs.forEach((input) => {
      const modal = input.closest('.pi-modal-wrap, [role="dialog"], [aria-modal="true"]');
      if (!(modal instanceof HTMLElement)) return;
      const rect = modal.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      if (modal.querySelector('a[href*="/token/0x"]')) scopes.add(modal);
    });
    return [...scopes];
  }

  function scanFlapBadges() {
    // 这一套合约 selector 与 RPC 只适用于 BSC。Robinhood 的 Flap 虽也以
    // 7777 结尾，但直接拿 BSC 节点查询会得到错误的 not-flap 结论。
    if (settings.enableFlapTax === false || currentChain() !== 'bsc') return void clearFlapBadges();
    const route = currentTokenRoute();
    const detailToken = route?.chain === 'bsc' && /^0x[a-fA-F0-9]{40}$/.test(route.address) ? route.address.toLowerCase() : '';
    if (detailToken) requestFlapInfo(detailToken);
    const seen = new Set();
    const put = (host, token, native) => {
      if (!/^0x[a-fA-F0-9]{40}$/.test(token)) return;
      const key = token.toLowerCase();
      seen.add(key);
      // requestFlapInfo 自己判断要不要真发（首次、或退避到点的重试），这里无条件叫一声。
      // 以前是「缓存里没有才请求」，于是一条失败记录就等于永久放弃。
      requestFlapInfo(key);
      ensureFlapBadge(host, key, native);
    };

    // 战壕只使用原生税标槽位。税标/数据未就绪时保留原样，禁止猜层级或塞进整卡。
    // Prioritize Genius cards already identified by GMGN's platform link, still verify on-chain.
    const cards = [...document.querySelectorAll(CARD_SELECTOR)];
    cards.sort((a, b) => Number(!!b.querySelector('a[href*="genius.fun/token/"]')) - Number(!!a.querySelector('a[href*="genius.fun/token/"]')));
    cards.forEach((card) => {
      const token = String(card.getAttribute('href') || '').match(/\/token\/(0x[a-fA-F0-9]{40})/)?.[1]?.toLowerCase();
      if (!token) return void clearFlapCard(card);
      if (card.dataset.gdhFlapKey && card.dataset.gdhFlapKey !== token) clearFlapCard(card);
      requestFlapInfo(token);
      if (!flapBadgeEnabled(token)) {
        if (card.querySelector('.gdh-flap-row, [data-gdh-flap-native]')) clearFlapCard(card);
        return;
      }
      // 优先语义槽位/自有标记，不在每轮遍历整卡后代。
      const native = card.querySelector('.trenches-tax-badge, [data-gdh-flap-native]') || findNativeTaxChip(card);
      const row = flapInfoCache.get(token).kind === 'genius'
        ? geniusTrenchOwnRow(card, native, token) : flapTrenchOwnRow(card, native);
      if (!row) return;
      if (card.dataset.gdhFlapKey !== token) card.dataset.gdhFlapKey = token;
      ensureFlapBadge(row, token, native);
    });

    // 追踪流不放税收徽章：那里一行本来就密（钱包 + 动作 + 金额 + 币名 + 市值 + 时间），
    // 再加一块只会更挤。要看税收去代币页或战壕卡。

    // 搜索弹层：以搜索框为锚圈定范围，再给里面的代币链接挂徽章。
    // 不全站扫 a[href*="/token/"]——那会扩散到持仓、喊单等一堆别处。
    searchScopes().forEach((scope) => {
      scope.querySelectorAll('[data-gdh-flap-key]').forEach(link => {
        if (!/\/bsc\/token\/0x[a-fA-F0-9]{40}/.test(link.getAttribute('href') || '')) clearFlapCard(link);
      });
      scope.querySelectorAll('a[href*="/bsc/token/0x"]').forEach((link) => {
        const token = link.getAttribute('href')?.match(/\/bsc\/token\/(0x[a-fA-F0-9]{40})/)?.[1]?.toLowerCase();
        if (!token) return;
        if (link.dataset.gdhFlapKey && link.dataset.gdhFlapKey !== token) clearFlapCard(link);
        requestFlapInfo(token);
        if (!flapBadgeEnabled(token)) return void clearFlapCard(link);
        const row = flapOwnRow(link, findNativeTaxChip(link));
        // 挂不上自有行就不挂：直接塞进这一行会顶掉 GMGN 写死宽度的市值列。
        if (!row) return void clearFlapCard(link);
        if (link.dataset.gdhFlapKey !== token) link.dataset.gdhFlapKey = token;
        // 搜索结果保留原生 Tax x%：我们的徽章只写底池与税收去向、不含税率，藏掉会丢信息。
        put(row, token, null);
      });
    });

    // 代币页：标题那一行是横向 flex（名称+价格+市值），塞进去会被 ellipsis 裁掉。
    // 越过横向 flex 行、插到它外面，让徽章独立成一整行（纵向流的下一行）。
    tokenDetailBadgeRow(false);
    document.querySelectorAll('.gdh-flap-row--detail').forEach(row => {
      if (!detailToken || !flapBadgeEnabled(detailToken)
        || row.querySelector('.gdh-flap')?.dataset.gdhFlapToken !== detailToken) row.remove();
    });
    if (detailToken && flapBadgeEnabled(detailToken)) {
      const detail = tokenDetailBadgeRow();
      if (detail) {
        let row = detail.querySelector('.gdh-flap-row--detail');
        if (!row) {
          row = document.createElement('span');
          row.className = 'gdh-flap-row gdh-flap-row--detail';
          detail.prepend(row);
        }
        put(row, detailToken);
      }
    }
    document.querySelectorAll('.gdh-token-detail-badges:empty').forEach(el => el.remove());
  }

  // ---- Robinhood 搜索结果：底池资产 / 持币分红徽章 ----
  // 使用 GMGN 搜索页自己调用的两个同源接口：mutil_window_token_info 返回
  // pool.quote_symbol，token_fee_info 返回 security.tax_allocation.dividend。
  // 不以代币名、税率或 7777 尾号猜测分红，营销税不会被误标成持币分红。
  const ROBINHOOD_SEARCH_TTL = 5 * 60 * 1000;
  const ROBINHOOD_SEARCH_ERROR_RETRY = 15 * 1000;
  const ROBINHOOD_SEARCH_CACHE_MAX = 300;
  const robinhoodSearchCache = new Map();
  const robinhoodSearchPending = new Set();

  function robinhoodSearchMeta(tokenInfo, quoteInfo, feeInfo) {
    const launchQuoteAddress = String(feeInfo?.launchpad?.launch_quote_address || '').toLowerCase();
    const poolInfo = tokenInfo?.pool || {};
    let poolSymbol = String(tokenInfo?.pool?.quote_symbol || '').trim();
    if (!poolSymbol && /^0x0{40}$/.test(launchQuoteAddress)) poolSymbol = 'ETH';
    if (!poolSymbol && quoteInfo
      && String(quoteInfo.address || '').toLowerCase() === launchQuoteAddress) {
      poolSymbol = String(quoteInfo.symbol || '').trim();
    }
    const allocation = feeInfo?.security?.tax_allocation;
    const dividendShare = Number(allocation?.dividend ?? feeInfo?.security?.dividend_tax ?? 0);
    return {
      poolSymbol: poolSymbol.replace(/[\r\n\t]/g, '').slice(0, 16),
      baseAddress: String(poolInfo.base_address || tokenInfo?.address || '').toLowerCase(),
      baseSymbol: String(tokenInfo?.symbol || '').replace(/[\r\n\t]/g, '').slice(0, 24),
      quoteAddress: String(poolInfo.quote_address || launchQuoteAddress || '').toLowerCase(),
      quoteSymbol: String(poolInfo.quote_symbol || quoteInfo?.symbol || poolSymbol)
        .replace(/[\r\n\t]/g, '').slice(0, 24),
      dividend: Number.isFinite(dividendShare) && dividendShare > 0,
      dividendShare: Number.isFinite(dividendShare) && dividendShare > 0 ? dividendShare : 0,
    };
  }

  async function fetchRobinhoodSearchInfo(token) {
    const apiQuery = gmgnApiQuery();
    if (!apiQuery) return { ok: false, reason: 'api-query' };

    let feeInfo = null;
    let feeLoaded = false;
    try {
      const res = await fetch(`https://gmgn.ai/api/v1/token_fee_info/robinhood/${token}?${apiQuery}`, {
        credentials: 'include',
      });
      const body = await res.json().catch(() => null);
      if (res.ok && body?.code === 0) {
        feeLoaded = true;
        feeInfo = body.data || null;
      }
    } catch {
      // 底池信息仍可由下面的批量代币详情接口给出。
    }

    const launchQuoteAddress = String(feeInfo?.launchpad?.launch_quote_address || '').toLowerCase();
    const addresses = [token];
    if (/^0x[a-f0-9]{40}$/.test(launchQuoteAddress) && !/^0x0{40}$/.test(launchQuoteAddress)) {
      addresses.push(launchQuoteAddress);
    }

    let tokenInfo = null;
    let quoteInfo = null;
    try {
      const res = await fetch(`https://gmgn.ai/api/v1/mutil_window_token_info?${apiQuery}`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chain: 'robinhood', addresses }),
      });
      const body = await res.json().catch(() => null);
      const items = res.ok && body?.code === 0 && Array.isArray(body?.data) ? body.data : [];
      tokenInfo = items.find((item) => String(item?.address || '').toLowerCase() === token) || null;
      quoteInfo = items.find((item) => String(item?.address || '').toLowerCase() === launchQuoteAddress) || null;
    } catch {
      // API 短暂失败时由 15 秒退避重试，不长期缓存错误。
    }

    const meta = robinhoodSearchMeta(tokenInfo, quoteInfo, feeInfo);
    return {
      ok: Boolean(meta.poolSymbol || meta.dividend),
      complete: Boolean(meta.poolSymbol && feeLoaded),
      reason: meta.poolSymbol || meta.dividend ? '' : 'no-data',
      ...meta,
    };
  }

  function robinhoodCachedInfo(token) {
    const hit = robinhoodSearchCache.get(token);
    if (!hit) return null;
    const ttl = hit.data?.complete ? ROBINHOOD_SEARCH_TTL : ROBINHOOD_SEARCH_ERROR_RETRY;
    return Date.now() - hit.at < ttl ? hit.data : null;
  }

  function requestRobinhoodSearchInfo(token) {
    const hit = robinhoodSearchCache.get(token);
    if (hit) {
      const ttl = hit.data?.complete ? ROBINHOOD_SEARCH_TTL : ROBINHOOD_SEARCH_ERROR_RETRY;
      if (Date.now() - hit.at < ttl) return;
    }
    if (robinhoodSearchPending.has(token) || robinhoodSearchPending.size >= 3) return;
    robinhoodSearchPending.add(token);
    fetchRobinhoodSearchInfo(token).then((data) => {
      // 页面客户端参数尚未就绪不是接口失败；不缓存，下一轮扫描立即再试。
      if (data.reason !== 'api-query') {
        setBoundedMap(robinhoodSearchCache, token, { at: Date.now(), data }, ROBINHOOD_SEARCH_CACHE_MAX);
      }
    }).catch(() => {
      setBoundedMap(robinhoodSearchCache, token, {
        at: Date.now(), data: { ok: false, reason: 'request' },
      }, ROBINHOOD_SEARCH_CACHE_MAX);
    }).finally(() => {
      robinhoodSearchPending.delete(token);
      scheduleScan();
    });
  }

  function robinhoodOwnRow(card, native) {
    return tokenMetaOwnRow(card, native, 'gdh-robinhood-row', 'gdhRobinhoodRoom');
  }

  function ensureRobinhoodSearchBadges(host, token, info) {
    let pool = host.querySelector(':scope > .gdh-robinhood-pool');
    let dividend = host.querySelector(':scope > .gdh-robinhood-dividend');
    if (info.poolSymbol && settings.enableRhPoolBadge !== false) {
      if (!pool) {
        pool = document.createElement('span');
        pool.className = 'gdh-robinhood-chip gdh-robinhood-pool';
        host.appendChild(pool);
      }
      pool.textContent = `🪙${info.poolSymbol}`;
      pool.title = `底池资产：${info.poolSymbol}`;
      pool.dataset.gdhRobinhoodToken = token;
    } else pool?.remove();

    if (info.dividend && settings.enableRhDividendBadge !== false) {
      if (!dividend) {
        dividend = document.createElement('span');
        dividend.className = 'gdh-robinhood-chip gdh-robinhood-dividend';
        host.appendChild(dividend);
      }
      dividend.textContent = '💎分红';
      dividend.title = `持币分红（占税收分配 ${(info.dividendShare * 100).toFixed(1).replace(/\.0$/, '')}%）`;
      dividend.dataset.gdhRobinhoodToken = token;
    } else dividend?.remove();
  }

  function clearRobinhoodSearchBadges() {
    if (!document.querySelector('.gdh-robinhood-row, [data-gdh-robinhood-room]')) return;
    document.querySelectorAll('.gdh-robinhood-row').forEach((el) => el.remove());
    document.querySelectorAll('[data-gdh-robinhood-room]').forEach((el) => {
      delete el.dataset.gdhRobinhoodRoom;
      delete el.dataset.gdhRobinhoodKey;
    });
  }

  function scanRobinhoodSearchBadges() {
    const anyBadge = settings.enableRhPoolBadge !== false || settings.enableRhDividendBadge !== false;
    if (settings.enableFlapTax === false || !anyBadge || currentChain() !== 'robinhood') {
      return void clearRobinhoodSearchBadges();
    }
    searchScopes().forEach((scope) => {
      scope.querySelectorAll('a[href*="/token/0x"]').forEach((link) => {
        const raw = link.getAttribute('href')?.match(/\/token\/(0x[a-fA-F0-9]{40})/)?.[1];
        if (!raw) return;
        const token = raw.toLowerCase();
        if (link.dataset.gdhRobinhoodKey && link.dataset.gdhRobinhoodKey !== token) {
          link.querySelector(':scope .gdh-robinhood-row')?.remove();
          delete link.dataset.gdhRobinhoodRoom;
        }
        link.dataset.gdhRobinhoodKey = token;
        requestRobinhoodSearchInfo(token);
        const info = robinhoodCachedInfo(token);
        if (!info?.ok) return;
        const row = robinhoodOwnRow(link, findNativeTaxChip(link));
        if (row) ensureRobinhoodSearchBadges(row, token, info);
      });
    });
  }

  // ---- GMGN 代币详情：RWA 底池资产资料浮窗 ----
  // PairInfo DOM 只有 symbol，没有合约地址。Robinhood 地址来自 GMGN
  // mutil_window_token_info.pool 并与 985monitor 目录精确相交；Solana 地址同样
  // 来自 GMGN pool，但只与 StonkFun 明确标为 xstock 的目录按 mint 精确相交。
  let robinhoodRwaCatalog = new Map();
  let robinhoodRwaCatalogReady = false;
  let robinhoodRwaCatalogLoading = false;
  let robinhoodRwaCatalogRetryAt = 0;
  let stonkfunRwaCatalog = new Map();
  let stonkfunRwaCatalogReady = false;
  let stonkfunRwaCatalogLoading = false;
  let stonkfunRwaCatalogRetryAt = 0;
  const STONKFUN_POOL_TTL = 5 * 60 * 1000;
  const STONKFUN_POOL_ERROR_RETRY = 15 * 1000;
  const STONKFUN_POOL_CACHE_MAX = 80;
  const stonkfunPoolCache = new Map();
  const stonkfunPoolPending = new Set();
  let robinhoodRwaPopover = null;
  let robinhoodRwaPopoverAnchor = null;

  function requestRobinhoodRwaCatalog() {
    if (robinhoodRwaCatalogReady || robinhoodRwaCatalogLoading
      || Date.now() < robinhoodRwaCatalogRetryAt) return;
    robinhoodRwaCatalogLoading = true;
    chrome.runtime.sendMessage({ type: 'robinhood-rwa-catalog' }, (response) => {
      robinhoodRwaCatalogLoading = false;
      if (chrome.runtime.lastError || !response?.ok || !Array.isArray(response.assets)) {
        robinhoodRwaCatalogRetryAt = Date.now() + 30000;
        return;
      }
      robinhoodRwaCatalog = new Map(response.assets
        .filter((item) => /^0x[a-f0-9]{40}$/.test(String(item?.address || '')))
        .map((item) => [String(item.address).toLowerCase(), item]));
      robinhoodRwaCatalogReady = robinhoodRwaCatalog.size > 0;
      scheduleScan();
    });
  }

  function clearRobinhoodRwaLink(node) {
    if (node === robinhoodRwaPopoverAnchor) closeRobinhoodRwaPopover();
    node.classList.remove('gdh-robinhood-rwa-link');
    node.removeAttribute('role');
    node.removeAttribute('tabindex');
    node.removeAttribute('title');
    delete node.dataset.gdhRobinhoodRwaAddress;
    delete node.dataset.gdhStonkfunRwaMint;
    delete node.dataset.gdhStonkfunPoolToken;
    delete node.dataset.gdhStonkfunPoolSide;
  }

  function clearRobinhoodRwaPoolLinks(except) {
    document.querySelectorAll('.gdh-robinhood-rwa-link').forEach((node) => {
      if (!except?.has(node)) clearRobinhoodRwaLink(node);
    });
  }

  function scanRobinhoodRwaPoolLinks() {
    const route = currentTokenRoute();
    if (route?.chain === 'sol') return void scanStonkfunRwaPoolLinks(route);
    if (!route || route.chain !== 'robinhood') return void clearRobinhoodRwaPoolLinks();
    const pool = document.querySelector('[data-sentry-component="PoolInfo"]');
    const pair = pool?.querySelector('[data-sentry-component="PairInfo"]');
    if (!pair) return void clearRobinhoodRwaPoolLinks();

    const token = String(route.address || '').toLowerCase();
    requestRobinhoodSearchInfo(token);
    requestRobinhoodRwaCatalog();
    const info = robinhoodCachedInfo(token);
    if (!info || !robinhoodRwaCatalogReady) return void clearRobinhoodRwaPoolLinks();

    const assets = [
      { address: info.baseAddress, symbol: info.baseSymbol },
      { address: info.quoteAddress, symbol: info.quoteSymbol },
    ];
    const cells = [...pair.children];
    const kept = new Set();
    assets.forEach((poolAsset, index) => {
      const cell = cells[3 + index * 3];
      const address = String(poolAsset.address || '').toLowerCase();
      const asset = robinhoodRwaCatalog.get(address);
      const shown = String(cell?.textContent || '').trim().toUpperCase();
      const expected = String(poolAsset.symbol || '').trim().toUpperCase();
      if (!(cell instanceof HTMLElement) || !asset || !shown || shown !== expected) return;
      cell.classList.add('gdh-robinhood-rwa-link');
      cell.setAttribute('role', 'button');
      cell.tabIndex = 0;
      cell.dataset.gdhRobinhoodRwaAddress = address;
      cell.title = `${asset.symbol} · ${asset.description || 'Robinhood RWA 资产'}\n点击查看资产资料`;
      kept.add(cell);
    });
    clearRobinhoodRwaPoolLinks(kept);
  }

  function scanStonkfunRwaPoolLinks(route) {
    const pool = document.querySelector('[data-sentry-component="PoolInfo"]');
    const pair = pool?.querySelector('[data-sentry-component="PairInfo"]');
    if (!pair) return void clearRobinhoodRwaPoolLinks();

    const token = String(route.address || '').trim();
    if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(token)) return void clearRobinhoodRwaPoolLinks();
    requestStonkfunPoolInfo(token);
    requestStonkfunRwaCatalog();
    const info = stonkfunCachedPoolInfo(token);
    if (!info?.ok || !stonkfunRwaCatalogReady) return void clearRobinhoodRwaPoolLinks();

    const assets = [
      { address: info.baseAddress, symbol: info.baseSymbol, side: 'base' },
      { address: info.quoteAddress, symbol: info.quoteSymbol, side: 'quote' },
    ];
    const cells = [...pair.children];
    const kept = new Set();
    assets.forEach((poolAsset, index) => {
      const cell = cells[3 + index * 3];
      const address = String(poolAsset.address || '').trim();
      const asset = stonkfunRwaCatalog.get(address);
      const shown = String(cell?.textContent || '').trim().toUpperCase();
      const expected = String(poolAsset.symbol || '').trim().toUpperCase();
      if (!(cell instanceof HTMLElement) || !asset || !shown || shown !== expected) return;
      cell.classList.add('gdh-robinhood-rwa-link');
      cell.setAttribute('role', 'button');
      cell.tabIndex = 0;
      cell.dataset.gdhStonkfunRwaMint = address;
      cell.dataset.gdhStonkfunPoolToken = token;
      cell.dataset.gdhStonkfunPoolSide = poolAsset.side;
      cell.title = `${asset.symbol} · ${asset.name || 'StonkFun xStocks RWA'}\n点击查看资产资料`;
      kept.add(cell);
    });
    clearRobinhoodRwaPoolLinks(kept);
  }

  function formatRobinhoodRwaNumber(value, decimals = 2) {
    const number = value === null || value === undefined || value === '' ? NaN : Number(value);
    if (!Number.isFinite(number)) return '—';
    const absolute = Math.abs(number);
    if (absolute >= 1e9) return `${(number / 1e9).toFixed(2)}B`;
    if (absolute >= 1e6) return `${(number / 1e6).toFixed(2)}M`;
    if (absolute >= 1e3) return `${(number / 1e3).toFixed(2)}K`;
    return number.toLocaleString('en-US', { maximumFractionDigits: decimals });
  }

  function formatRobinhoodRwaMoney(value, price = false) {
    const number = value === null || value === undefined || value === '' ? NaN : Number(value);
    if (!Number.isFinite(number)) return '—';
    return `$${formatRobinhoodRwaNumber(number, price && Math.abs(number) < 1 ? 6 : 2)}`;
  }

  function formatRobinhoodRwaDate(value) {
    const date = new Date(Number(value));
    if (!Number.isFinite(date.getTime())) return '—';
    return date.toLocaleString('zh-CN', {
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hour12: false,
    });
  }

  function closeRobinhoodRwaPopover() {
    robinhoodRwaPopover?.remove();
    robinhoodRwaPopover = null;
    robinhoodRwaPopoverAnchor = null;
  }

  function positionRobinhoodRwaPopover() {
    if (!robinhoodRwaPopover) return;
    if (!robinhoodRwaPopoverAnchor?.isConnected) {
      closeRobinhoodRwaPopover();
      return;
    }
    const anchor = robinhoodRwaPopoverAnchor.getBoundingClientRect();
    const popover = robinhoodRwaPopover.getBoundingClientRect();
    const gap = 8;
    let left = anchor.right + gap;
    if (left + popover.width > window.innerWidth - gap) left = anchor.left - popover.width - gap;
    if (left < gap) left = Math.min(window.innerWidth - popover.width - gap, gap);
    const top = Math.min(Math.max(gap, anchor.top), window.innerHeight - popover.height - gap);
    robinhoodRwaPopover.style.left = `${Math.max(gap, left)}px`;
    robinhoodRwaPopover.style.top = `${Math.max(gap, top)}px`;
  }

  function showRobinhoodRwaPopover(anchor, asset) {
    if (robinhoodRwaPopoverAnchor === anchor && robinhoodRwaPopover) {
      closeRobinhoodRwaPopover();
      return;
    }
    closeRobinhoodRwaPopover();
    const popover = document.createElement('section');
    popover.className = 'gdh-robinhood-rwa-popover';
    popover.setAttribute('role', 'dialog');
    popover.setAttribute('aria-label', `${asset.symbol} RWA 资产资料`);

    const top = document.createElement('div');
    top.className = 'gdh-robinhood-rwa-popover__top';
    const heading = document.createElement('div');
    const source = document.createElement('div');
    source.className = 'gdh-robinhood-rwa-popover__source';
    const isStonkfun = asset.source === 'stonkfun';
    source.textContent = isStonkfun ? 'StonkFun · xStocks RWA' : '985monitor · RWA 资产';
    const title = document.createElement('strong');
    title.className = 'gdh-robinhood-rwa-popover__title';
    title.textContent = asset.symbol;
    heading.append(source, title);
    const close = document.createElement('button');
    close.className = 'gdh-robinhood-rwa-popover__close';
    close.type = 'button';
    close.setAttribute('aria-label', '关闭资产资料');
    close.textContent = '×';
    close.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      closeRobinhoodRwaPopover();
    });
    top.append(heading, close);
    popover.append(top);

    if (asset.description) {
      const description = document.createElement('p');
      description.className = 'gdh-robinhood-rwa-popover__description';
      description.textContent = asset.description;
      popover.append(description);
    }

    const premium = asset.premiumPct === null || asset.premiumPct === undefined
      || asset.premiumPct === '' ? NaN : Number(asset.premiumPct);
    const poolInfo = asset.poolInfo || {};
    const isQuote = asset.poolSide === 'quote';
    const rows = isStonkfun ? [
      ['标的', asset.name || '—'],
      ['网络', asset.network || 'Solana'],
      ['池类型', poolInfo.exchange === 'ray_clmm' ? 'Raydium CLMM' : (poolInfo.exchange || '—')],
      ['总流动性', formatRobinhoodRwaMoney(poolInfo.liquidityUsd)],
      ['池中数量', formatRobinhoodRwaNumber(isQuote ? poolInfo.quoteReserve : poolInfo.baseReserve)],
      ['初始数量', formatRobinhoodRwaNumber(isQuote ? poolInfo.initialQuoteReserve : poolInfo.initialBaseReserve)],
      ['池内价值', formatRobinhoodRwaMoney(isQuote ? poolInfo.quoteReserveValueUsd : poolInfo.baseReserveValueUsd)],
      ['小数位', asset.decimals === null || asset.decimals === undefined ? '—' : String(asset.decimals)],
      ['底池创建', formatRobinhoodRwaDate(poolInfo.createdAtMs)],
    ] : [
      ['链上价', formatRobinhoodRwaMoney(asset.onchainPrice, true)],
      ['标的价', formatRobinhoodRwaMoney(asset.referencePrice, true)],
      ['溢价', Number.isFinite(premium) ? `${premium > 0 ? '+' : ''}${premium.toFixed(2)}%` : '—', Number.isFinite(premium) ? (premium > 0 ? 'up' : premium < 0 ? 'down' : '') : ''],
      ['流动性', formatRobinhoodRwaMoney(asset.liquidityUsd)],
      ['24h 成交', formatRobinhoodRwaMoney(asset.volume24hUsd)],
      ['链上市值', formatRobinhoodRwaMoney(asset.onchainMarketCapUsd)],
      ['正股市值', formatRobinhoodRwaMoney(asset.referenceMarketCapUsd)],
      ['链上流通量', formatRobinhoodRwaNumber(asset.onchainSupply)],
      ['正股占比', asset.referenceSharePct !== null && asset.referenceSharePct !== undefined
        && asset.referenceSharePct !== '' && Number.isFinite(Number(asset.referenceSharePct))
        ? `${Number(asset.referenceSharePct).toFixed(2)}%` : '—'],
      ['部署日期', asset.deployedAt || '—'],
    ];
    const grid = document.createElement('dl');
    grid.className = 'gdh-robinhood-rwa-popover__grid';
    rows.forEach(([label, value, tone]) => {
      const item = document.createElement('div');
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');
      dt.textContent = label;
      dd.textContent = value;
      if (tone) dd.dataset.tone = tone;
      item.append(dt, dd);
      grid.append(item);
    });
    popover.append(grid);

    const address = document.createElement('div');
    address.className = 'gdh-robinhood-rwa-popover__address';
    address.textContent = asset.address;
    address.title = asset.address;
    popover.append(address);

    document.body.append(popover);
    robinhoodRwaPopover = popover;
    robinhoodRwaPopoverAnchor = anchor;
    positionRobinhoodRwaPopover();
  }

  function openRobinhoodRwaPoolLink(event) {
    if (event.type === 'keydown' && event.key === 'Escape') {
      closeRobinhoodRwaPopover();
      return;
    }
    const target = event.target instanceof Element
      ? event.target.closest('.gdh-robinhood-rwa-link') : null;
    if (!target) {
      if (event.type === 'click' && robinhoodRwaPopover
        && !(event.target instanceof Node && robinhoodRwaPopover.contains(event.target))) {
        closeRobinhoodRwaPopover();
      }
      return;
    }
    if (event.type === 'keydown' && event.key !== 'Enter' && event.key !== ' ') return;
    const stonkfunMint = String(target.dataset.gdhStonkfunRwaMint || '');
    let asset = null;
    if (stonkfunMint) {
      const catalogAsset = stonkfunRwaCatalog.get(stonkfunMint);
      const poolInfo = stonkfunCachedPoolInfo(String(target.dataset.gdhStonkfunPoolToken || ''));
      if (catalogAsset && poolInfo?.ok) {
        asset = {
          ...catalogAsset,
          poolInfo,
          poolSide: target.dataset.gdhStonkfunPoolSide === 'quote' ? 'quote' : 'base',
        };
      }
    } else {
      asset = robinhoodRwaCatalog.get(String(target.dataset.gdhRobinhoodRwaAddress || '').toLowerCase());
    }
    if (!asset) return;
    event.preventDefault();
    event.stopPropagation();
    showRobinhoodRwaPopover(target, asset);
  }

  // ---- 标注人物持仓徽章 ----
  // 反过来查：不去逐个代币问"持有人里有谁"（那是几十上百个请求），
  // 而是查这几个被标注的钱包各自持有哪些币（人数个请求，缓存复用），
  // 再给命中的代币卡片打上 👤N。
  const MARKED_TTL = 120000;
  let markedMap = new Map();      // 当前链的 代币地址 -> [{ name, usd, amount, supply }]
  const markedByChain = new Map(); // chain -> { map, at }（按链各自缓存，来回切链不重拉）
  let markedLoading = false;

  function getMarkedHolders() {
    return (Array.isArray(settings.markedHolders) ? settings.markedHolders : [])
      .filter((x) => x && typeof x.address === 'string' && /^0x[a-fA-F0-9]{40}$/.test(x.address));
  }

  function currentChain() {
    // 代币页是 /bsc/token/0x...，但追踪流页是 /follow?chain=bsc——只认路径段的话
    // 追踪流上取不到链，标注持仓不加载、👤 徽章永远不出现。两种都认。
    const m = location.pathname.match(/^\/([a-z0-9]+)\//);
    if (m && m[1] in FOMO_NETWORK_ID) return m[1];
    const q = new URLSearchParams(location.search).get('chain');
    const chain = String(q || '').toLowerCase();
    return chain in FOMO_NETWORK_ID ? chain : '';
  }

  // GMGN 的 API 被 Cloudflare 盯着：不带它前端那串客户端参数（device_id/client_id/
  // app_ver…）就是 403 拦截页。参数不自己编——从本页已经发过的请求里原样抄一份
  // （resource timing 里有完整 URL），一次抄到后缓存本会话。
  let markedApiQuery = '';
  /**
   * GMGN 自己的登录令牌（localStorage.tgInfo → token.access_token），
   * 请求头写成 `Authorization: Bearer <它>`。GMGN 的钱包类接口都靠这个鉴权，
   * 只带 cookie 一律 401（code 40101611 "empty token"）。
   * 只读不存、只发回 gmgn.ai 自己，不落地不外传。
   */
  function gmgnAccessToken() {
    try {
      const raw = window.localStorage.getItem('tgInfo');
      if (!raw) return '';
      const token = JSON.parse(raw)?.token?.access_token;
      return typeof token === 'string' && token.length > 20 ? token : '';
    } catch {
      return '';
    }
  }

  function gmgnApiQuery() {
    if (markedApiQuery) return markedApiQuery;
    try {
      const src = performance.getEntriesByType('resource')
        .map((entry) => entry.name)
        .find((u) => u.includes('gmgn.ai/') && u.includes('device_id='));
      if (src) markedApiQuery = src.split('?')[1] || '';
    } catch {
      // resource timing 不可用
    }
    return markedApiQuery;
  }

  async function loadMarkedHoldings() {
    const chain = currentChain();
    if (!chain) return;
    if (settings.enableMarkedHolders === false) return void (markedMap = new Map());
    const people = getMarkedHolders();
    if (!people.length) return void (markedMap = new Map());
    const cached = markedByChain.get(chain);
    if (cached && Date.now() - cached.at < MARKED_TTL) {
      if (markedMap !== cached.map) markedMap = cached.map;
      return;
    }
    if (markedLoading) return;
    markedLoading = true;
    const next = new Map();
    const MARKED_MIN_USD = 30; // 灰尘/空投仓不算"持有"，不然满屏误标
    const put = (token, name, usd = 0, amount = 0, supply = 0) => {
      const key = String(token).toLowerCase();
      if (!next.has(key)) next.set(key, []);
      const list = next.get(key);
      if (list.some((item) => item.name === name)) return;
      list.push({
        name,
        usd: Number.isFinite(Number(usd)) ? Number(usd) : 0,
        amount: Number.isFinite(Number(amount)) ? Number(amount) : 0,
        supply: Number.isFinite(Number(supply)) ? Number(supply) : 0,
      });
    };
    // ① 默认公开人物优先吃 985 服务器发布的完整持仓（3 分钟一轮、翻页拉全）。
    //    用户私有新增人物绝不上报，落到下方浏览器直拉；名字始终以本地备注为准。
    const covered = new Set();
    try {
      const server = await new Promise((resolve) => {
        try {
          chrome.runtime.sendMessage({ type: 'marked-holdings' }, (resp) => {
            resolve(chrome.runtime.lastError ? null : resp);
          });
        } catch {
          resolve(null);
        }
      });
      if (server?.ok && Array.isArray(server.holdings)) {
        const nameOf = new Map(people.map((p2) => [p2.address.toLowerCase(), p2.name]));
        for (const h of server.holdings) {
          if (h?.chain !== chain) continue;
          const person = String(h.a || '').toLowerCase();
          if (!nameOf.has(person)) continue;
          covered.add(person);
          if (!(Number(h.u) >= MARKED_MIN_USD)) continue;
          put(h.t, nameOf.get(person), h.u, h.b, h.q);
        }
      }
    } catch {
      // 服务器数据拿不到就全走直拉
    }
    // ② 名单里服务器没覆盖的人（用户自己加的）留在浏览器本地，直拉 GMGN 新持仓
    // 接口（单钱包服务端硬顶 100 条）。不再把用户的私有标注名单上报成服务器公共名单。
    const rest = people.filter((p2) => !covered.has(p2.address.toLowerCase()));
    const apiQuery = rest.length ? gmgnApiQuery() : '';
    const accessToken = rest.length ? gmgnAccessToken() : '';
    try {
      let first = true;
      for (const person of rest) {
        if (apiQuery === '' || !accessToken) break; // 页面参数/登录态未就绪，下一轮再补
        // 名单可以自己加人；人与人之间垫最小间隔，名单再大也不会突发打接口
        if (!first) await new Promise((resolve) => setTimeout(resolve, 250));
        first = false;
        try {
          // 契约取自 GMGN 当前 _app 分包的 getWalletHoldingApi：数组用 repeat 格式。
          const addr = chain === 'eth' ? person.address.toLowerCase() : person.address;
          const params = new URLSearchParams(apiQuery);
          params.set('chain', chain);
          params.delete('wallet_addresses');
          params.append('wallet_addresses', addr);
          params.set('hide_abnormal', 'true');
          params.set('limit', '100');
          params.set('orderby', 'last_active_timestamp');
          params.set('direction', 'desc');
          params.set('show_small', 'true');
          params.set('sellout', 'false');
          const res = await fetch(`https://gmgn.ai/td/api/v1/wallets/holdings?${params}`, {
            credentials: 'include',
            headers: { Authorization: `Bearer ${accessToken}`, 'Cache-Control': 'no-cache' },
          });
          const body = await res.json().catch(() => null);
          const holdings = res.ok && body?.code === 0 && Array.isArray(body?.data?.holdings)
            ? body.data.holdings : [];
          for (const h of holdings) {
            const token = String(h?.token_address || h?.token_basic_stats?.address || '').toLowerCase();
            if (!token) continue;
            const usd = Number(h?.usd_value);
            if (Number.isFinite(usd) && usd < MARKED_MIN_USD) continue;
            const amount = Number(h?.balance ?? deepPick(h, /^(balance|human_?amount|token_?amount|amount)$/i, 'number'));
            const supply = Number(
              h?.token?.total_supply
              ?? h?.token?.max_supply
              ?? h?.token_basic_stats?.total_supply
              ?? h?.token_basic_stats?.max_supply,
            );
            put(token, person.name, usd, amount, supply);
          }
        } catch {
          // 单个人失败不影响其他人
        }
      }
      markedMap = next;
      markedByChain.set(chain, { map: next, at: Date.now() });
      scheduleScan();
    } finally {
      markedLoading = false;
    }
  }

  function markedHoldingSummary(items) {
    const entries = (Array.isArray(items) ? items : []).map((item) => (
      typeof item === 'string' ? { name: item, usd: 0, amount: 0, supply: 0 } : item
    ));
    const names = entries.map((item) => String(item?.name || '')).filter(Boolean);
    const known = entries.filter((item) => Number(item?.amount) > 0 && Number(item?.supply) > 0);
    const amount = known.reduce((sum, item) => sum + Number(item.amount), 0);
    const supply = known.length ? Number(known[0].supply) : 0;
    const pct = supply > 0 ? (amount / supply) * 100 : NaN;
    const lowerBound = known.length > 0 && known.length < entries.length;
    return { entries, names, pct, lowerBound };
  }

  function holdingShareText(pct, lowerBound = false) {
    if (!Number.isFinite(pct) || pct < 0) return '';
    const value = pct > 0 && pct < 0.01
      ? (lowerBound ? pct.toFixed(3).replace(/0+$/, '').replace(/\.$/, '') : '<0.01')
      : pct.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
    return `${lowerBound ? '≥' : ''}${value}%`;
  }

  function ensureMarkedBadge(host, tokenAddress) {
    const holdings = markedMap.get(String(tokenAddress).toLowerCase());
    let badge = host.querySelector(':scope > .gdh-marked');
    if (!holdings || !holdings.length) {
      badge?.remove();
      return;
    }
    if (!badge) {
      badge = document.createElement('span');
      badge.className = 'gdh-marked';
      host.appendChild(badge);
    }
    const summary = markedHoldingSummary(holdings);
    const share = holdingShareText(summary.pct, summary.lowerBound);
    const text = `👤${summary.names.length}${share ? ` · ${share}` : ''}`;
    if (badge.textContent !== text) badge.textContent = text;
    const details = summary.entries.map((item) => {
      const itemShare = Number(item?.supply) > 0
        ? holdingShareText((Number(item?.amount) / Number(item.supply)) * 100)
        : '';
      const usd = Number(item?.usd) > 0 ? fomoUsd(item.usd) : '';
      return `${item.name}${itemShare ? ` ${itemShare}` : ''}${usd ? ` (${usd})` : ''}`;
    });
    const title = [
      share ? `标注人物合计持仓占比：${share}` : '标注人物合计持仓占比：数据同步中',
      `持有人：${details.join('、')}`,
    ].join('\n');
    if (badge.title !== title) badge.title = title;
  }

  function watchlistMarkedBadgeHost(link) {
    // A watchlist link wraps the WHOLE native flex row. Adding a sibling to its
    // columns shrinks every numeric cell (and stretches the badge to row height).
    if (!link.closest('[data-sentry-component="WatchList"], [data-sentry-component="WatchTokens"]')) return link;
    link.querySelector(':scope > .gdh-marked')?.remove();
    const stack = link.querySelector('[data-sentry-component="TokenWatch"]')?.parentElement?.parentElement;
    // Fail closed on an unknown layout rather than adding a fifth table column.
    return stack?.classList.contains('flex-col') ? stack : null;
  }

  function scanMarkedBadges() {
    if (settings.enableMarkedHolders === false) {
      document.querySelectorAll('.gdh-marked').forEach((el) => el.remove());
      return;
    }
    loadMarkedHoldings();
    if (!markedMap.size) return;

    // 追踪推送卡：只挂在币名那一格里。GMGN 改版后若该格 testid 变了、找不到，
    // 宁可不显示也不 fallback 到整张卡片——那样徽章会乱位、盖住币名。
    // 两种布局都挂在「币种」列末尾（实测表格模式该列 131px、flex + gap，
    // 徽章跟在币名/时长后完整可见不裁切）。0.44.0 曾挂到名称列——那一格不是
    // flex，徽章被换行到下一行把整行撑乱，已回退。
    // 找不到落点就不显示，绝不 fallback 到整行——那会盖住币名。
    trackerCards().forEach((card) => {
      const addr = card.dataset.gdhTrackAddr;
      if (!addr) return;
      const host = card.querySelector(TRACKER_SYMBOL_CELL);
      if (host) ensureMarkedBadge(host, addr);
      else { card.querySelector(':scope .gdh-marked')?.remove(); }
    });

    // 搜索结果等其它地方：凡是指向代币页的链接都算一行，不依赖组件名。
    // 追踪流的行本身也是 <a href="/token/...">，必须排除——否则会在行上重复挂一个
    // 徽章、盖住币名（表格模式下尤其明显，那里没有 TrackerListItem 标记可认）。
    const tokenHeader = tokenHeaderBlock();
    tokenHeader?.querySelectorAll('.gdh-marked').forEach((badge) => {
      if (!badge.closest('.gdh-token-header-badges')) badge.remove();
    });
    document.querySelectorAll('a[href*="/token/0x"]').forEach((link) => {
      if (link.closest(TRACKER_ITEM_SELECTOR)) return;
      if (link.querySelector(TRACKER_SYMBOL_CELL) || link.querySelector(TRACKER_MAKER_CELL)) return;
      // 代币表头由专用徽章组承载；排除浏览器/社交图标的小链接，避免宽徽章盖住图标。
      if (tokenHeader?.contains(link)) return;
      const m = link.getAttribute('href')?.match(/\/token\/(0x[a-fA-F0-9]{40})/);
      if (!m) return;
      const host = watchlistMarkedBadgeHost(link);
      if (!host) return;
      ensureMarkedBadge(host, m[1]);
      const badge = host.querySelector(':scope > .gdh-marked');
      if (host !== link && badge && !badge.classList.contains('gdh-marked--watchlist')) badge.classList.add('gdh-marked--watchlist');
    });
  }

  // ---- 追踪里屏蔽某个币 ----
  // 长按可同步原生合约黑名单；旧版已存条目不会自动迁移。
  let blockedTokenSet = new Set();
  const nativeTokenBlockPending = new Set();

  function requestNativeTokenBlacklist(chain, address, action) {
    return new Promise((resolve) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const done = (result) => {
        window.clearTimeout(timer);
        document.removeEventListener('gdh-native-token-blacklist-result', onResult);
        resolve(result);
      };
      const onResult = () => {
        try {
          const result = JSON.parse(document.documentElement.getAttribute('data-gdh-native-blacklist-result') || '{}');
          if (result.id === id) done(result);
        } catch { /* 只接收本次请求的结果 */ }
      };
      const timer = window.setTimeout(() => done({ ok: false, reason: 'timeout' }), 10000);
      document.addEventListener('gdh-native-token-blacklist-result', onResult);
      document.documentElement.setAttribute('data-gdh-native-blacklist-request', JSON.stringify({ id, chain, address, action, expiresAt: Date.now() + 8000 }));
      document.dispatchEvent(new Event('gdh-native-token-blacklist'));
    });
  }

  function getBlockedTokens() {
    return (Array.isArray(settings.blockedTokens) ? settings.blockedTokens : [])
      .filter((item) => item && typeof item.address === 'string');
  }

  function rebuildBlockedTokenIndex() {
    blockedTokenSet = new Set(getBlockedTokens().map((item) => `${item.chain || item.nativeChain || ''}|${trackingFeedNormalizedAddress(item.address)}`));
    // Old star-tool blocks retain their original switch. Explicit all-wallet mutes are independent.
    publishTrackerProjection('blocks', settings.enableSpecialWallet === false
      ? getBlockedTokens().filter(item => item.allWallets).map(item => item.chain + '|' + trackingFeedNormalizedAddress(item.address))
      : [...blockedTokenSet]);
  }

  // Independent of group rules and of GMGN's own contract blacklist.
  let mutedWalletTokens = new Set();
  let closeWalletTokenMenu = null;
  function walletTokenKey(wallet, chain, token) {
    return [trackingFeedNormalizedAddress(wallet), String(chain || '').toLowerCase(), trackingFeedNormalizedAddress(token)].join('|');
  }

  function syncWalletTokenMutes() {
    const pairs = Array.isArray(settings.walletTokenMutesV1) ? settings.walletTokenMutesV1 : [];
    mutedWalletTokens = new Set(pairs.filter(p => p?.wallet && p.chain && p.token)
      .map(p => walletTokenKey(p.wallet, p.chain, p.token)));
    document.dispatchEvent(new CustomEvent('gdh-wallet-pairs', { detail:mutedWalletTokens.size ? 'on' : 'off' }));
  }
  document.addEventListener('gdh-wallet-pair-query', event => {
    if (typeof event.detail === 'string' && mutedWalletTokens.has(event.detail)) event.preventDefault();
  });

  function mutedTrackerCard(card) {
    if (!mutedWalletTokens.size) return false;
    const d = card.dataset;
    return mutedWalletTokens.has(walletTokenKey(d.gdhTrackMaker, d.gdhTrackChain, d.gdhTrackAddr));
  }

  function trackerMuteTarget(card) {
    const d = card.dataset;
    const wallet = normalizeWalletAddress(d.gdhTrackMaker);
    const token = normalizeWalletAddress(d.gdhTrackAddr);
    const chain = String(d.gdhTrackChain || '').toLowerCase();
    if (!wallet || !token || !chain || !card.isConnected || !card.closest('[data-sentry-component="TrackingBody"],[data-gdh-native-recycler]')) return null;
    const href = card.getAttribute('href') || card.querySelector('a[href*="/token/"]')?.getAttribute('href');
    if (href) {
      let url;
      try { url = new URL(href, location.href); } catch { return null; }
      const route = url.pathname.match(/^\/([\w-]+)\/token\/([a-z0-9]+)\/?$/i);
      if (url.origin !== location.origin || !route || route[1] !== chain || normalizeWalletAddress(route[2]) !== token) return null;
    }
    const linked = walletAddressFromHref(rowWalletLink(card)?.getAttribute('href'));
    if (linked && linked !== wallet) return null;
    if (card.dispatchEvent(new CustomEvent('gdh-verify-wallet-pair', {
      bubbles:true, cancelable:true, detail:walletTokenKey(wallet, chain, token)
    }))) return null;
    const label = (settings.walletRulesV1?.labels?.[wallet] || extractRowWalletLabel(card) || '').trim().slice(0,48);
    const symbol = String(d.gdhTrackSymbol || '').trim().slice(0,32);
    return { wallet, chain, token, label, symbol };
  }

  function appendTradeBreakdown(menu, raw, zh) {
    let burst;
    try { burst = JSON.parse(raw); } catch { return; }
    if (!Array.isArray(burst?.items) || burst.items.length < 2) return;
    const actions = zh ? {open:'建仓',add:'加仓',reduce:'减仓',close:'清仓',buy:'买入',sell:'卖出'}
      : {open:'Open',add:'Add',reduce:'Reduce',close:'Exit',buy:'Buy',sell:'Sell'};
    const time = new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
    const money = new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
    const rows = document.createElement('section');
    rows.className = 'gdh-menu-burst';
    const head = document.createElement('b');
    head.textContent = burst.items.length + (zh ? ' 笔合计 ' : ' fills · ') + money.format(burst.usd);
    rows.append(head);
    for (const fill of burst.items) {
      if (!fill || !Number.isFinite(fill.ts) || Math.abs(fill.ts)>8.64e15 || !Number.isFinite(fill.usd)) return;
      const line = document.createElement('div'), amount = document.createElement('span');
      amount.textContent = fill.usd < 0.01 ? '<$0.01' : money.format(fill.usd);
      line.append(time.format(fill.ts) + ' ' + (actions[fill.action] || ''),amount);
      rows.append(line);
    }
    menu.insertBefore(rows,menu.querySelector('button'));
  }

  // Both the native and the XXYY renderer run in the extension's isolated world.
  function showWalletTokenMenu(card, anchor, overlay = null) {
    closeWalletTokenMenu?.();
    const target = trackerMuteTarget(card);
    const zh = settings.walletRulesLangV1 === 'zh';
    const warn = () => showTrackToast(zh ? '记录或设置已变化，请重新选择。' : 'Trade or settings changed. Select again.');
    const current = () => anchor.isConnected && (overlay ? overlay.isCurrent() : card.contains(anchor));
    if (!target || !current()) return warn();
    const {wallet,chain,token,symbol,label} = target;
    const matches = () => {
      const now = current() && trackerMuteTarget(card);
      return now && now.wallet === wallet && now.chain === chain && now.token === token;
    };
    const short = s => s.slice(0,6) + '…' + s.slice(-5);
    const menu = document.createElement('div');
    menu.className = 'gdh-pair-menu';
    menu.setAttribute('role','dialog');
    const name = document.createElement('strong');
    name.textContent = (label || short(wallet)) + '  ×  ' + (symbol || short(token));
    const ids = document.createElement('small');
    ids.textContent = chain.toUpperCase() + ' · ' + short(wallet) + ' / ' + short(token);
    ids.title = wallet + '\n' + token;
    const mute = document.createElement('button');
    mute.type = 'button';
    mute.textContent = zh ? '只屏蔽此人交易此币' : 'Mute this wallet for this token';
    const hint = document.createElement('small');
    hint.textContent = zh ? '单人屏蔽仅本机 · 全局屏蔽需确认' : 'Wallet mute is local · Global block requires confirmation';
    const block = document.createElement('button');
    block.type = 'button';
    block.className = 'gdh-menu-block-all';
    block.textContent = zh ? '全局屏蔽这个币' : 'Block token for all wallets';
    const rules = document.createElement('button');
    rules.type = 'button';
    rules.className = 'gdh-menu-secondary';
    rules.textContent = zh ? '此人规则' : 'Wallet rules';
    rules.addEventListener('click', e => {
      if (!e.isTrusted) return;
      close();
      if (!matches()) return warn();
      openWalletRules(wallet,e);
    });
    block.addEventListener('click', e => {
      if (!e.isTrusted) return;
      if (!matches()) { close(); return warn(); }
      if (isTokenBlocked(token,chain)) { close(); return showTrackToast(zh ? '该币已在屏蔽列表中' : 'Token already blocked'); }
      const sync = settings.syncGmgnTokenBlacklist !== false;
      name.textContent = chain.toUpperCase() + ' · ' + (symbol || short(token));
      ids.textContent = token;
      hint.textContent = zh
        ? '屏蔽所有钱包对这个合约的追踪。' + (sync ? '将同步到 GMGN 账号的合约黑名单。' : '仅本机，不同步 GMGN 黑名单。')
        : 'Hide trades for this contract across wallets. ' + (sync ? 'Also add to your GMGN blacklist.' : 'Local only. No GMGN sync.');
      const cancel = document.createElement('button');
      cancel.type = 'button';
      cancel.className = 'gdh-menu-secondary';
      cancel.textContent = zh ? '取消' : 'Cancel';
      cancel.onclick = close;
      const confirm = document.createElement('button');
      confirm.type = 'button';
      confirm.className = 'gdh-menu-block-all';
      confirm.textContent = zh ? (sync ? '确认屏蔽并同步 GMGN' : '确认全局屏蔽') : (sync ? 'Block and sync with GMGN' : 'Confirm global block');
      confirm.addEventListener('click', ev => {
        if (!ev.isTrusted || confirm.disabled) return;
        confirm.disabled = true;
        close();
        if (!matches() || sync !== (settings.syncGmgnTokenBlacklist !== false)) return warn();
        void toggleBlockedToken(token,symbol,chain,true);
      });
      menu.replaceChildren(name,ids,hint,cancel,confirm);
      positionMenu();
      cancel.focus({preventScroll:true});
    });
    menu.append(name,ids,mute,block,rules,hint);
    const burst = card.dataset.gdhTrackBurst;
    if (burst) appendTradeBreakdown(menu,burst,zh);
    const controller = new AbortController();
    const options = {capture:true,signal:controller.signal};
    function close() {
      controller.abort();
      menu.remove();
      anchor.setAttribute('aria-expanded','false');
      if (closeWalletTokenMenu === close) closeWalletTokenMenu = null;
    }
    if (overlay) {
      const details = document.createElement('button');
      details.type = 'button';
      details.className = 'gdh-menu-secondary';
      details.textContent = zh ? '查看原卡详情' : 'View original card';
      details.addEventListener('click', e => {
        if (!e.isTrusted) return;
        close();
        if (!current()) return warn();
        overlay.showDetails();
      });
      menu.insertBefore(details,hint);
    }
    closeWalletTokenMenu = close;
    document.addEventListener('pointerdown', e => { if (!menu.contains(e.target)) close(); },options);
    document.addEventListener('keydown', e => { if (e.key === 'Escape') { close(); anchor.focus({preventScroll:true}); } },options);
    window.addEventListener('resize',close,options);
    document.addEventListener('scroll',e => { if (e.target?.contains?.(card)) close(); },options);
    mute.addEventListener('click', async e => {
      if (!e.isTrusted || mute.disabled) return;
      if (!matches()) {
        close(); warn(); return;
      }
      mute.disabled = true;
      close();
      try {
        const res = await chrome.runtime.sendMessage({type:'gdh-wallet-token-mute',action:'add',item:target});
        if (!res?.ok) throw new Error();
        showTrackToast(zh ? '已屏蔽此人 × 此币 · 可在钱包规则恢复' : 'Pair muted · Manage in Wallet rules');
      } catch { showTrackToast(zh ? '保存失败，请检查插件' : 'Mute failed. Check extension.'); }
    });
    document.body.append(menu);
    anchor.setAttribute('aria-expanded','true');
    function positionMenu() {
      const box = anchor.getBoundingClientRect();
      menu.style.left = Math.max(6,Math.min(innerWidth-menu.offsetWidth-6,box.right-menu.offsetWidth))+'px';
      menu.style.top = Math.max(6,box.bottom+menu.offsetHeight+10 <= innerHeight ? box.bottom+5 : box.top-menu.offsetHeight-5)+'px';
    }
    positionMenu();
    mute.focus({preventScroll:true});
  }

  globalThis.gdhShowWalletTokenMenu = showWalletTokenMenu;

  function syncWalletTokenMenu(card) {
    if (card.closest('.gdh-pin-strip,.gdh-priority-push,.gdh-fomofeed')) return;
    const d = card.dataset;
    const symbol = card.querySelector(TRACKER_SYMBOL_CELL);
    const maker = card.querySelector(TRACKER_MAKER_CELL);
    // 单行列表的首列只有 32px。不能把它当成双行卡片的时间栏：
    // 追加菜单会换行并改变 lastElementChild，下一次扫描又把菜单搬走。
    const table = !!card.closest('[data-sentry-component="TableItem"]')
      || (symbol?.parentElement === card && maker?.parentElement === card);
    card.toggleAttribute('data-gdh-track-table', table);
    let button = card.querySelector('.gdh-pair-trigger');
    if (!d.gdhTrackMaker || !d.gdhTrackAddr || !d.gdhTrackChain) { button?.remove(); return; }
    const host = table ? symbol || maker
      : card.querySelector('[data-testid="follow-tracking-row-top-right"]') || trackerCardTimeRow(card) || symbol || maker;
    if (!host) return;
    if (!button) {
      button = document.createElement('button');
      button.type = 'button';
      button.className = 'gdh-pair-trigger';
      button.textContent = '⋯';
      button.setAttribute('aria-haspopup','dialog');
      button.setAttribute('aria-expanded','false');
      button.addEventListener('pointerdown',e=>e.stopPropagation());
      button.addEventListener('click',e=>{
        e.preventDefault(); e.stopPropagation();
        if (e.isTrusted) showWalletTokenMenu(card,button);
      });
    }
    const title = settings.walletRulesLangV1 === 'zh' ? '交易明细 · 屏蔽 · 此人规则' : 'Trade details · Mute · Wallet rules';
    if (button.title !== title) {
      button.title = title;
      button.setAttribute('aria-label',title);
    }
    if (button.parentElement !== host) host.append(button);
  }

  let activeWalletRules = new Map();
  let walletRulesSince = 0;
  function syncWalletRules() {
    activeWalletRules = globalThis.GdhMonitorFeedFilters?.walletRules?.(settings.walletRulesV1) || new Map();
    walletRulesSince = Date.now();
    document.dispatchEvent(new CustomEvent('gdh-tracker-rules', { detail: activeWalletRules.size ? 'on' : 'off' }));
  }

  // Keep the directory, group membership, labels and notification preferences in
  // the isolated world. Only project the numeric predicate for a single maker.
  document.addEventListener('gdh-rule-request', event => {
    if (typeof event.detail !== 'string' || event.detail.length > 44) return;
    const r = activeWalletRules.get(event.detail);
    if (!r) return;
    const { mask, chains, min, max, mcMin, mcMax, age, cool } = r;
    document.dispatchEvent(new CustomEvent('gdh-rule-response', {
      detail: JSON.stringify({ mask, chains, min, max, mcMin, mcMax, age, cool })
    }));
  });

  function openWalletRules(value, event) {
    const address = normalizeWalletAddress(value);
    if (!address || !event.isTrusted) return;
    event.preventDefault();
    event.stopPropagation();
    try { chrome.runtime.sendMessage({ type:'gdh-open-wallet-rules', address }).catch(() => {}); }
    catch { /* The extension may have been reloaded. */ }
  }

  function publishTrackerProjection(kind, data) {
    const attribute = `data-gdh-tracker-${kind}`;
    const value = JSON.stringify(data);
    if (document.documentElement.getAttribute(attribute) === value) return;
    document.documentElement.setAttribute(attribute, value);
    document.dispatchEvent(new Event('gdh-tracker-projection'));
  }

  function isTokenBlocked(address, chain = '') {
    if (!address) return false;
    const key = trackingFeedNormalizedAddress(address);
    return blockedTokenSet.has(`|${key}`) || blockedTokenSet.has(`${chain}|${key}`);
  }

  function persistBlockedTokens(next, message) {
    const previous = getBlockedTokens();
    settings.blockedTokens = next;
    rebuildBlockedTokenIndex();
    scanSpecialWallets();

    chrome.storage.local.set({ blockedTokens: next }, () => {
      const error = chrome.runtime?.lastError;
      if (error) {
        settings.blockedTokens = previous;
        rebuildBlockedTokenIndex();
        scanSpecialWallets();
        showTrackToast('插件本地屏蔽记录保存失败；如已同步 GMGN，请在原生黑名单中核对');
        return;
      }
      showTrackToast(message);
    });
  }

  async function toggleBlockedToken(address, symbol, chain = '', addOnly = false) {
    if (!address) return;
    const key = trackingFeedNormalizedAddress(address);
    const list = getBlockedTokens();
    const matches = (item) => trackingFeedNormalizedAddress(item.address) === key
      && (!(item.chain || item.nativeChain) || (item.chain || item.nativeChain) === chain);
    const existing = list.find(matches);
    if (existing && addOnly) return;
    if (!existing && list.length >= 300) return void showTrackToast('本机屏蔽列表已满，未移除旧记录');
    const removing = Boolean(existing);
    const targetChain = existing?.nativeChain || chain;
    const syncNative = removing ? existing?.nativeSynced : settings.syncGmgnTokenBlacklist !== false;
    if (syncNative) {
      if (!targetChain) return void showTrackToast('无法确认代币所属链，未修改黑名单');
      const pendingKey = `${targetChain}|${key}`;
      if (nativeTokenBlockPending.has(pendingKey)) return;
      nativeTokenBlockPending.add(pendingKey);
      let result;
      try { result = await requestNativeTokenBlacklist(targetChain, address, removing ? 'remove' : 'add'); }
      catch { result = { ok: false }; }
      finally { nativeTokenBlockPending.delete(pendingKey); }
      if (!result?.ok) return void showTrackToast(result?.reason === 'full'
        ? 'GMGN 黑名单已满，未删除其它条目' : 'GMGN 黑名单未保存成功，请稍后重试或在原生黑名单中操作');
    }
    const latest = getBlockedTokens(); // 等待期间可能有其它币完成操作，不覆盖新条目。
    if (removing) {
      persistBlockedTokens(
        latest.filter((item) => !matches(item)),
        syncNative ? `已从 GMGN 黑名单移除 ${symbol || '该币'}` : `已恢复 ${symbol || '该币'} 的追踪推送`,
      );
      return;
    }
    persistBlockedTokens(
      [{ address: key, chain, symbol: String(symbol || '').slice(0, 24), at: Date.now(),
        ...(addOnly ? { allWallets: true } : {}),
        ...(syncNative ? { nativeSynced: true, nativeChain: targetChain } : {}) },
      ...latest.filter((item) => !matches(item))],
      syncNative ? `已加入 GMGN 合约黑名单：${symbol || '该币'}` : `已屏蔽 ${symbol || '该币'}，可在 🚫 列表里恢复`,
    );
  }

  let trackToastTimer = 0;
  function showTrackToast(text) {
    const panel = document.querySelector('[data-sentry-component="WalletTrack"]');
    if (!panel || !text) return;
    let toast = panel.querySelector(':scope > .gdh-track-toast');
    if (!toast) {
      toast = document.createElement('div');
      toast.className = 'gdh-track-toast';
      panel.appendChild(toast);
    }
    toast.textContent = text;
    window.clearTimeout(trackToastTimer);
    trackToastTimer = window.setTimeout(() => toast.remove(), 2000);
  }

  /** 币名所在的叶子节点：拿 fiber 读到的 symbol 去比对渲染文本，命中才算，不靠类名猜。 */
  function findTrackerSymbolNode(card, symbol) {
    if (!symbol) return null;
    const target = symbol.trim();
    if (!target) return null;
    const nodes = card.querySelectorAll('span, div, p');
    for (const node of nodes) {
      if (node.querySelector('span, div, p')) continue;
      if (node.closest('a[href*="/address/"]')) continue;
      if ((node.textContent || '').trim() === target) return node;
    }
    return null;
  }

  /**
   * 折叠被屏蔽的推送。追踪流是 react-virtuoso：它用 ResizeObserver 量高，且会忽略
   * display:none 的测量结果，所以隐藏会留下占位空档；而 GMGN 在卡片外面到底套了
   * 几层壳、哪一层才是被量的那层，并不确定。这里不猜层数——从卡片往上，只要某一层
   * 「只包着这一张追踪卡」就说明它是这张卡的专属外壳，一并折叠；一旦某层里出现了
   * 别的追踪卡，那就是列表容器，停手。
   */
  /**
   * 给这条推送的各层打上「已屏蔽」标记，最高只到那层绝对定位的虚拟化外壳为止。
   * 边界必须按 position:absolute 判，不能按 TrackerListItem 判——表格模式下压根
   * 没有那个标记，旧写法会一路向上标满 6 层，可能把整个列表容器一起压掉。
   */
  function markBlockedHosts(card, blocked) {
    let el = card;
    for (let level = 0; level < 6 && el instanceof HTMLElement; level += 1) {
      if (blocked) el.dataset.gdhTokenBlocked = '1';
      else delete el.dataset.gdhTokenBlocked;
      if ((el.style.position || '') === 'absolute') break; // 外壳本身标完就停
      const parent = el.parentElement;
      if (!parent) break;
      if (parent.querySelectorAll(TRACKER_ITEM_SELECTOR).length > 1) break;
      el = parent;
    }
  }

  function ensureTokenBlockButton(card, address, symbol) {
    let button = card.querySelector('.gdh-tokenblock');
    if (!button) {
      button = document.createElement('button');
      button.type = 'button';
      button.className = 'gdh-tokenblock';
      // 屏蔽要长按一秒才生效（这个按钮就在币名边上，单击太容易误触）；
      // 解除屏蔽是无害操作，保持单击即可。
      let holdTimer = 0;
      const cancelHold = () => {
        window.clearTimeout(holdTimer);
        holdTimer = 0;
        button.classList.remove('is-holding');
      };
      button.addEventListener('pointerdown', (event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.stopPropagation();
        if (isTokenBlocked(button.dataset.gdhTbAddr || '', button.dataset.gdhTbChain || '')) return;
        cancelHold();
        const heldAddress = button.dataset.gdhTbAddr;
        const heldChain = button.dataset.gdhTbChain;
        button.classList.add('is-holding');
        holdTimer = window.setTimeout(() => {
          cancelHold();
          if (!button.isConnected || button.dataset.gdhTbAddr !== heldAddress || button.dataset.gdhTbChain !== heldChain) return;
          const live = (card.getAttribute('href') || '').match(/^\/(\w+)\/token\/([A-Za-z0-9]+)/);
          if (live && (live[1] !== heldChain || trackingFeedNormalizedAddress(live[2]) !== trackingFeedNormalizedAddress(heldAddress))) return;
          button.dataset.gdhTbFiredAt = String(Date.now());
          void toggleBlockedToken(heldAddress || '', button.dataset.gdhTbSymbol || '', heldChain || '');
        }, 1000);
      });
      ['pointerup', 'pointerleave', 'pointercancel'].forEach((type) => {
        button.addEventListener(type, cancelHold);
      });
      button.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        // 长按刚触发过，紧随其后的这一下 click 是它的尾巴，不能又把它解除。
        // 用时间戳而不是一次性标志：万一那下 click 没产生，标志会残留下来吃掉下一次点击。
        if (Date.now() - Number(button.dataset.gdhTbFiredAt || 0) < 500) return;
        if (isTokenBlocked(button.dataset.gdhTbAddr || '', button.dataset.gdhTbChain || '')) {
          void toggleBlockedToken(button.dataset.gdhTbAddr || '', button.dataset.gdhTbSymbol || '', button.dataset.gdhTbChain || '');
        }
      });
      // 首选 GMGN 自己给币名那一行的 testid（取自其 TrackerListItem.tsx），最稳；
      // 其次按渲染文本匹配币名；都不行才退到动作文案后面。
      const symbolRow = card.querySelector(TRACKER_SYMBOL_CELL);
      const nameNode = symbolRow ? null : findTrackerSymbolNode(card, symbol);
      if (symbolRow) symbolRow.appendChild(button);
      else if (nameNode) nameNode.insertAdjacentElement('afterend', button);
      else {
        const fallback = findCardActionContainer(card);
        if (fallback) fallback.appendChild(button);
        else card.appendChild(button);
      }
    }
    button.dataset.gdhTbAddr = address;
    button.dataset.gdhTbSymbol = symbol || '';
    button.dataset.gdhTbChain = (card.getAttribute('href') || '').match(/^\/(\w+)\/token\//)?.[1] || card.dataset.gdhTrackChain || '';
    const blocked = isTokenBlocked(address, button.dataset.gdhTbChain);
    const icon = blocked ? '🔔' : '🚫';
    if (button.textContent !== icon) button.textContent = icon;
    button.title = blocked
      ? `点一下恢复 ${symbol || '该币'} 在追踪里的推送`
      : settings.syncGmgnTokenBlacklist !== false
        ? `长按一秒：将 ${symbol || '该币'} 加入 GMGN 原生合约黑名单`
        : `长按一秒：仅屏蔽插件内 ${symbol || '该币'} 的追踪推送`;
    button.classList.toggle('is-blocked', blocked);
  }

  // ---- 钱包追踪"特别关注"高亮 ----
  const TRACKER_ITEM_SELECTOR = '[data-sentry-component="TrackerListItem"]';
  // 表格布局外层是 TableItem，交易数据则在它的内层行 Fiber 上。有些用户的
  // 构建不带 follow-tracking-row-* testid，所以同时保留这个已实测的布局锚点。
  const TRACKER_TABLE_ITEM_SELECTOR = '[data-sentry-component="TrackingBody"] [data-sentry-component="TableItem"][href*="/token/"]';
  const TRACKER_DATA_SELECTOR = '[data-gdh-track-addr][data-gdh-track-ts]';
  const TRACKER_SYMBOL_CELL = '[data-testid="follow-tracking-row-symbol"]';
  const TRACKER_MAKER_CELL = '[data-testid="follow-tracking-row-maker"]';
  const TRACKER_PERSON_CONTROL_SELECTOR = '.gdh-star-button, .gdh-color-button, .gdh-tokenblock, .gdh-wallet-follow-settings, .gdh-pair-trigger';
  let trackerCardsScanCache = null;
  let trackerCardsScanCacheActive = false;
  // 追踪流有卡片/表格两种布局，GMGN 自己带了切换按钮的 testid，用表头是否存在判断当前模式。
  // 表格模式下币种列较窄且 overflow-hidden；关系徽章必须用紧凑尺寸放在最前，
  // 不能绝对定位或挂到整行，否则会盖住币名/市值并破坏虚拟行宽度。
  const TRACKER_TABLE_HEADER = '[data-testid="follow-tracking-table-header"]';
  const TRACKER_TOKEN_RELATION_SELECTOR = '.gdh-token-relation';
  function isTrackerTableMode() {
    if (document.querySelector(`${TRACKER_TABLE_HEADER}, ${TRACKER_TABLE_ITEM_SELECTOR}`)) return true;
    // 某些 A/B 布局同时去掉表头 testid 和 sentry 标记；固定行高 44px 仍是
    // 表格的布局事实，卡片布局实测为 64.5px。
    const first = trackerCards()[0];
    const fixed = first ? fomoFeedFixedRow(first) : null;
    return !!(fixed && fixed.h > 0 && fixed.h <= 50);
  }

  /**
   * 找出页面上的追踪推送卡。
   * 只认 data-sentry-component 是不够的：那是构建工具打的标记，GMGN 在某些布局/构建下
   * 并不带它（实测有用户页面上一个都没有，于是高亮/☆/🚫 整块失效）。这里同时用 GMGN
   * 自己写的 testid 反查——币名行和钱包行都在同一张卡里，往上找到同时包含这两者的
   * 那一层，就是卡片本身。
   */
  function trackerCards() {
    if (trackerCardsScanCacheActive && trackerCardsScanCache) return trackerCardsScanCache;
    const found = new Set();
    document.querySelectorAll(TRACKER_ITEM_SELECTOR).forEach((el) => found.add(el));
    // page-bridge 已读到 Fiber 的行是最稳的锚点，不再依赖任何 GMGN 类名/testid。
    document.querySelectorAll(TRACKER_DATA_SELECTOR).forEach((el) => found.add(el));
    document.querySelectorAll(TRACKER_SYMBOL_CELL).forEach((cell) => {
      const tagged = cell.closest(TRACKER_ITEM_SELECTOR);
      if (tagged) return void found.add(tagged);
      let el = cell.parentElement;
      for (let level = 0; level < 6 && el instanceof HTMLElement; level += 1) {
        if (el.querySelector(TRACKER_MAKER_CELL)) return void found.add(el);
        el = el.parentElement;
      }
    });
    const cards = [...found];
    if (trackerCardsScanCacheActive) trackerCardsScanCache = cards;
    return cards;
  }

  function trackerPersonNameText(value) {
    return String(value || '').normalize('NFKC').trim().replace(/\s+/g, ' ');
  }

  /**
   * GMGN 追踪卡有两种布局：新版表格有 maker testid，卡片版通常
   * 保留 /address/ 链接。A/B 包同时去掉两者时，只用 page-bridge 已提取的
   * nick 做严格整串匹配；不做子串匹配，避免把币名或整行误判成人名。
   */
  function isTrackerPersonNavigationTarget(target) {
    if (!target || typeof target.closest !== 'function') return false;
    if (target.closest(TRACKER_PERSON_CONTROL_SELECTOR)) return false;
    if (target.closest(TRACKER_MAKER_CELL)) return true;

    const card = target.closest(`${TRACKER_ITEM_SELECTOR}, ${TRACKER_DATA_SELECTOR}`);
    if (!card) return false;
    const walletLink = target.closest('a[href*="/address/"]');
    if (walletLink && card.contains(walletLink)) return true;

    const nick = trackerPersonNameText(card.dataset?.gdhTrackNick);
    if (!nick) return false;
    let node = target;
    while (node && node !== card) {
      if (trackerPersonNameText(node.textContent) === nick) return true;
      node = node.parentElement;
    }
    return false;
  }

  function preventTrackerPersonNavigation(event) {
    if (location.hostname !== 'gmgn.ai'
      || settings.disableTrackerPersonNavigation !== true
      || !isTrackerPersonNavigationTarget(event.target)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  function trackerTokenSymbol(raw) {
    return String(raw || '').normalize('NFKC').trim().replace(/\s+/g, ' ').toUpperCase();
  }

  function trackerTokenPageContext() {
    const route = currentTokenRoute();
    if (!route) return null;
    const routeAddress = trackingFeedNormalizedAddress(route.address);
    const headerAddress = trackingFeedNormalizedAddress(
      document.querySelector('#token-base-address[data-addr]')?.dataset?.addr,
    );
    // SPA 切币时 URL 会先变化、表头稍后才替换。两者冲突的短窗口内不打标，
    // 避免拿新路由去判断仍在旧页面 DOM 中的追踪行。
    if (headerAddress && headerAddress !== routeAddress) return null;
    const symbolEl = document.querySelector(
      '#token-base-symbol[data-symbol], [data-testid="token-detail-symbol"]',
    );
    return {
      chain: String(route.chain || '').trim().toLowerCase(),
      address: routeAddress,
      symbol: trackerTokenSymbol(symbolEl?.dataset?.symbol || symbolEl?.textContent),
    };
  }

  function trackerTokenRelation(address, symbol, chain, context) {
    if (!context?.address) return '';
    const rowAddress = trackingFeedNormalizedAddress(address);
    const rowChain = String(chain || '').trim().toLowerCase();
    const rowSymbol = trackerTokenSymbol(symbol);
    const symbolConsistent = !rowSymbol || !context.symbol || rowSymbol === context.symbol;
    if (rowAddress && rowChain && rowAddress === context.address && rowChain === context.chain
      && symbolConsistent) {
      return 'current';
    }
    if (rowSymbol && context.symbol && rowSymbol === context.symbol
      && (rowAddress !== context.address || rowChain !== context.chain)) {
      return 'same-name';
    }
    return '';
  }

  function trackerCardTimeRow(card) {
    for (const row of card.children) {
      let last = row.lastElementChild;
      if (last?.classList.contains('gdh-pair-trigger')) last = last.previousElementSibling;
      if (!(last instanceof HTMLElement)) continue;
      const text = String(last.textContent || '').trim();
      if (/^(?:\d+\s*(?:s|m|h|d|秒|分|小时|天)|刚刚)/i.test(text)) return row;
    }
    return null;
  }

  function applyTrackerTokenRelation(
    card,
    address,
    symbol,
    chain,
    tableMode = isTrackerTableMode(),
    context = trackerTokenPageContext(),
  ) {
    const relation = trackerTokenRelation(address, symbol, chain, context);
    let badge = card.querySelector(TRACKER_TOKEN_RELATION_SELECTOR);
    if (!relation) {
      badge?.remove();
      delete card.dataset.gdhTokenRelation;
      return;
    }

    const ownFeed = card.classList.contains('gdh-fomofeed');
    const host = tableMode
      ? card.querySelector(ownFeed ? '.gdh-fomofeed__tsym' : TRACKER_SYMBOL_CELL)
      : (ownFeed ? card.querySelector('.gdh-fomofeed__r1') : trackerCardTimeRow(card));
    if (!(host instanceof HTMLElement)) {
      badge?.remove();
      delete card.dataset.gdhTokenRelation;
      return;
    }
    if (!badge) {
      badge = document.createElement('span');
      badge.className = 'gdh-token-relation';
    }
    const relationLabel = relation === 'current' ? '当前币' : '同名币';
    const text = tableMode ? (relation === 'current' ? '●' : '◆') : relationLabel;
    if (badge.textContent !== text) badge.textContent = text;
    badge.title = relationLabel;
    badge.setAttribute('aria-label', relationLabel);
    badge.classList.toggle('is-current', relation === 'current');
    badge.classList.toggle('is-same-name', relation === 'same-name');
    badge.classList.toggle('is-table', tableMode);
    card.dataset.gdhTokenRelation = relation;

    if (tableMode) {
      if (host.firstElementChild !== badge) host.prepend(badge);
      return;
    }
    let time = ownFeed ? host.querySelector('.gdh-fomofeed__time') : host.lastElementChild;
    if (time?.classList.contains('gdh-pair-trigger')) time = time.previousElementSibling;
    if (time instanceof HTMLElement && time !== badge && time.previousElementSibling !== badge) {
      host.insertBefore(badge, time);
    }
  }

  function scanTrackerTokenRelations() {
    const context = trackerTokenPageContext();
    if (!context) {
      document.querySelectorAll(TRACKER_TOKEN_RELATION_SELECTOR).forEach((badge) => badge.remove());
      document.querySelectorAll('[data-gdh-token-relation]').forEach((card) => {
        delete card.dataset.gdhTokenRelation;
      });
      return;
    }
    const tableMode = isTrackerTableMode();
    trackerCards().forEach((card) => {
      applyTrackerTokenRelation(
        card,
        card.dataset.gdhTrackAddr,
        card.dataset.gdhTrackSymbol,
        card.dataset.gdhTrackChain,
        tableMode,
        context,
      );
    });
  }

  // ---- 追踪列表：买入整行绿、卖出整行红 ----
  // 方向词与 debot-content.js 里那份判定保持一致（转入算买、清仓/减仓算卖），
  // 免得同一条成交在两个站被涂成两种颜色。
  const TRACK_BUY_RE = /^(买入|建仓|加仓|转入|buy|add|open)/i;
  const TRACK_SELL_RE = /^(卖出|清仓|减仓|转出|sell|reduce|close)/i;

  /** 行里那个动作词。先信 page-bridge 从 Fiber 读到的 side，读不到才翻 DOM。 */
  function trackerRowSide(card) {
    const known = String(card.dataset?.gdhTrackSide || '').trim().toLowerCase();
    if (known === 'buy' || known === 'sell') return known;
    if (card.classList.contains('gdh-fomofeed')) {
      if (card.classList.contains('is-buy') || card.classList.contains('is-transfer')) return 'buy';
      if (card.classList.contains('is-sell')) return 'sell';
      return '';
    }
    // 只认叶子节点：整行的 textContent 里可能混进叫「加仓」之类名字的币。
    const word = [...card.querySelectorAll('span,div')]
      .map((el) => (el.children.length === 0 ? chipText(el) : ''))
      .find((text) => text && (TRACK_BUY_RE.test(text) || TRACK_SELL_RE.test(text)));
    if (!word) return '';
    return TRACK_BUY_RE.test(word) ? 'buy' : 'sell';
  }

  /** 着色靠一个属性 + 一条 CSS 规则；关掉开关时属性清空，页面立刻恢复原样。 */
  /**
   * 颜色不一定写在文字所在的那个节点上——市值就是例子：数字那一格自己没有颜色，
   * 灰色来自上面一层。只标记最内层会被外层的 color:inherit 带走，所以向上走到
   * 「文本仍然只有它自己」的最外层为止，整块一起保留。
   */
  function outermostSameText(el, root) {
    const text = chipText(el);
    let node = el;
    while (node.parentElement && node.parentElement !== root
      && chipText(node.parentElement) === text) node = node.parentElement;
    return node;
  }

  /**
   * 币名、底池名、市值保持原色：这三样是扫行时的识别锚点，跟着方向变色反而难认。
   * 币龄和其余文字照常着色。GMGN 自己给了 testid，不靠类名猜。
   */
  function keepColorNodes(card) {
    const keep = new Set();
    const cell = card.querySelector('[data-testid="follow-tracking-row-symbol"]');
    if (cell) {
      // 币名是这一格里第一个有文字的叶子；后面依次是币龄、发射台徽章、底池标签。
      const symbol = [...cell.querySelectorAll('span,div')]
        .find((el) => !el.children.length && chipText(el));
      if (symbol) keep.add(outermostSameText(symbol, cell));
    }
    card.querySelectorAll('[data-testid="quote-token-tag"]')
      .forEach((tag) => keep.add(outermostSameText(tag, card)));
    // 市值：取最内层那个写着 MC: 的节点，再往上并到自带颜色的那一层。
    const mc = [...card.querySelectorAll('span,div')].find((el) => (
      /^MC\s*[:：]/.test(chipText(el))
      && ![...el.children].some((kid) => /^MC\s*[:：]/.test(chipText(kid)))
    ));
    if (mc) keep.add(outermostSameText(mc, card));
    // 插件自己的卡片没有 testid，直接按类名收；子节点由 CSS 的子树规则覆盖。
    card.querySelectorAll('.gdh-fomofeed__sym, .gdh-fomofeed__symtext, .gdh-fomofeed__mc, .gdh-fomofeed__tmc')
      .forEach((el) => keep.add(el));
    return keep;
  }

  /** 标记保持幂等：稳定扫描一轮不产生任何 DOM 变更，免得和 MutationObserver 互相触发。 */
  function markKeepColorNodes(card) {
    const keep = keepColorNodes(card);
    card.querySelectorAll('[data-gdh-keep-color]').forEach((el) => {
      if (!keep.has(el)) delete el.dataset.gdhKeepColor;
    });
    keep.forEach((el) => { if (el.dataset.gdhKeepColor !== '1') el.dataset.gdhKeepColor = '1'; });
  }

  function clearKeepColorNodes(card) {
    card.querySelectorAll('[data-gdh-keep-color]').forEach((el) => { delete el.dataset.gdhKeepColor; });
  }

  function applyTrackerSideColor(card, side) {
    if (!side) {
      if (card.dataset.gdhSide !== undefined) {
        delete card.dataset.gdhSide;
        clearKeepColorNodes(card);
      }
      return;
    }
    if (card.dataset.gdhSide !== side) card.dataset.gdhSide = side;
    markKeepColorNodes(card);
  }

  function scanTrackerSideColors() {
    if (settings.enableTrackerSideColor === false) {
      document.querySelectorAll('[data-gdh-side]').forEach((card) => { delete card.dataset.gdhSide; });
      document.querySelectorAll('[data-gdh-keep-color]').forEach((el) => { delete el.dataset.gdhKeepColor; });
      return;
    }
    trackerCards().forEach((card) => applyTrackerSideColor(card, trackerRowSide(card)));
  }

  // ---- 追踪列表：当前币的同名 / 九成相似币浮窗 ----
  // 代币完整名称、当前价格和主池均取 GMGN 页面自己使用的同源批量接口；只在用户
  // 主动打开开关时请求，不经过 985monitor，也不为每条追踪成交单独发请求。
  const SIMILAR_TOKEN_META_TTL = 60 * 1000;
  const SIMILAR_TOKEN_ERROR_TTL = 15 * 1000;
  const SIMILAR_TOKEN_BATCH_MAX = 50;
  const SIMILAR_TOKEN_CACHE_MAX = 400;
  const SIMILAR_TOKEN_REQUEST_TIMEOUT = 12000;
  const SIMILAR_TOKEN_MAX_REQUESTS = 2;
  // Match GMGN's own SPA routes, independently of FOMO's holdings network IDs.
  function similarTokenRoute(href = location.pathname) {
    if (!href) return null;
    let path = href;
    if (!path.startsWith('/') || path.startsWith('//')) {
      let url;
      try { url = new URL(path, location.href); } catch { return null; }
      if (url.origin !== location.origin) return null;
      path = url.pathname;
    }
    const m = path.match(/^\/(sol|bsc|eth|base|tron|blast|monad|megaeth|hyperevm|xlayer|robinhood|arc|stable|arbitrum)\/token\/([a-zA-Z0-9]{20,64})(?:[/?#]|$)/i);
    return m ? { chain: m[1].toLowerCase(), address: trackingFeedNormalizedAddress(m[2]) } : null;
  }
  const similarTokenMetaCache = new Map();
  const similarTokenMetaPending = new Set();
  const similarTokenRetained = new Map();
  const similarTokenTrackQuotes = new Map();
  let similarTokenActiveRequests = 0;
  let similarTokenPanelEl = null;
  let similarTokenPanelKey = '';
  let similarTokenPress = null;
  let similarTokenTrackerAnchor = null;
  let similarTokenScanRaf = 0;
  let similarTokenPositionRaf = 0;
  let similarTokenXWatches = [];
  let similarTokenXResize = null;
  let similarTokenXMutation = null;
  let similarTokenUserPosition = null;
  let similarTokenDrag = null;
  let similarTokenDismissedRoute = '';

  // 「📌 固定位置」：钉住后停在用户放的位置，不再贴追踪列表、不再避让 X 预览；位置存本机，刷新和切币都保留。
  function similarTokenPinnedPosition() {
    const pin = settings.similarTokenPanelPin;
    return pin && Number.isFinite(pin.x) && Number.isFinite(pin.y) ? pin : null;
  }

  function saveSimilarTokenPin(pin) {
    settings.similarTokenPanelPin = pin;
    try {
      chrome.storage.local.set({ similarTokenPanelPin: pin });
    } catch {
      // 扩展重载后旧上下文失效；本页仍按新状态显示
    }
  }

  // 只在状态变化时写 DOM：定位每帧都会调用这里
  function syncSimilarTokenPinButton() {
    const button = similarTokenPanelEl?.querySelector('.gdh-similar-token__pin');
    if (!button) return;
    const pinned = Boolean(similarTokenPinnedPosition());
    if (similarTokenPanelEl.classList.contains('is-pinned') !== pinned) similarTokenPanelEl.classList.toggle('is-pinned', pinned);
    if (button.getAttribute('aria-pressed') === String(pinned)) return;
    button.setAttribute('aria-pressed', String(pinned));
    button.setAttribute('aria-label', pinned ? '取消固定浮窗位置' : '固定浮窗位置');
    button.title = pinned
      ? '已固定：点一下取消，恢复贴着追踪列表'
      : '固定位置：停在当前位置，不再跟随追踪列表、不避让 X 预览；拖动标题栏可调整，刷新后保留';
  }

  function bindSimilarTokenPanelControls(header, close, pin) {
    pin.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (similarTokenPinnedPosition()) {
        saveSimilarTokenPin(null);
        similarTokenUserPosition = null;
      } else {
        const rect = similarTokenPanelEl.getBoundingClientRect();
        saveSimilarTokenPin({ x: Math.round(rect.left), y: Math.round(rect.top) });
      }
      syncSimilarTokenPinButton();
      scheduleSimilarTokenPosition();
    });
    close.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      const route = similarTokenRoute();
      if (route) similarTokenDismissedRoute = similarTokenMetaKey(route.chain, route.address);
      clearSimilarTokenPanel();
    });
    header.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || event.isPrimary === false || event.target.closest('button, a')) return;
      const rect = similarTokenPanelEl.getBoundingClientRect();
      similarTokenDrag = { id: event.pointerId, x: event.clientX, y: event.clientY, left: rect.left, top: rect.top };
      header.setPointerCapture(event.pointerId);
      header.classList.add('is-dragging');
      event.preventDefault();
    });
    header.addEventListener('pointermove', (event) => {
      const drag = similarTokenDrag;
      if (!drag || drag.id !== event.pointerId) return;
      const dx = event.clientX - drag.x;
      const dy = event.clientY - drag.y;
      if (!drag.moved && Math.abs(dx) + Math.abs(dy) < 3) return;
      drag.moved = true;
      similarTokenUserPosition = { left: drag.left + dx, top: drag.top + dy };
      scheduleSimilarTokenPosition();
    });
    const stop = (event) => {
      if (!similarTokenDrag || similarTokenDrag.id !== event.pointerId) return;
      const moved = similarTokenDrag.moved;
      similarTokenDrag = null;
      header.classList.remove('is-dragging');
      if (header.hasPointerCapture(event.pointerId)) header.releasePointerCapture(event.pointerId);
      // 固定状态下拖完就记住新位置；越界的坐标在定位时收回可见范围
      if (moved && similarTokenUserPosition && similarTokenPinnedPosition()) {
        saveSimilarTokenPin({ x: Math.round(similarTokenUserPosition.left), y: Math.round(similarTokenUserPosition.top) });
      }
    };
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((type) => header.addEventListener(type, stop));
  }

  function scheduleSimilarTokenPosition() {
    if (similarTokenPositionRaf || !similarTokenPanelEl?.isConnected) return;
    similarTokenPositionRaf = requestAnimationFrame(() => {
      similarTokenPositionRaf = 0;
      positionSimilarTokenPanel(similarTokenTrackerAnchor);
    });
  }

  window.addEventListener('resize', scheduleSimilarTokenPosition, { passive: true });

  function similarTokenXPreviewRects() {
    // Observed GMGN X account/post previews: TweetContent inside pi-tooltip.
    const previews = [...document.querySelectorAll('[role="tooltip"], .pi-tooltip-container')]
      .filter((node) => node.querySelector('[data-sentry-component="TweetContent"], [data-sentry-component="XAccountLink"]'));
    const watches = [...new Set(previews.flatMap((node) => [node, node.parentElement]).filter(Boolean))];
    if (watches.length !== similarTokenXWatches.length || watches.some((node, i) => node !== similarTokenXWatches[i])) {
      similarTokenXResize?.disconnect();
      similarTokenXMutation?.disconnect();
      similarTokenXWatches = watches;
      if (watches.length) {
        similarTokenXResize ||= new ResizeObserver(scheduleSimilarTokenPosition);
        similarTokenXMutation ||= new MutationObserver(scheduleSimilarTokenPosition);
        for (const node of watches) {
          similarTokenXResize.observe(node);
          similarTokenXMutation.observe(node, { attributes: true, attributeFilter: ['style', 'class', 'hidden', 'data-state'] });
        }
      }
    }
    return previews.filter((node) => {
      const style = getComputedStyle(node);
      return style.visibility !== 'hidden' && style.display !== 'none' && Number(style.opacity) !== 0
        && !node.closest('[hidden], [data-state="closed"]');
    }).map((node) => node.getBoundingClientRect()).filter((rect) => rect.width > 0 && rect.height > 0);
  }


  function scheduleSimilarTokenScan() {
    if (similarTokenScanRaf || settings.enabled === false || settings.enableSimilarTokenPanel !== true
      || document.visibilityState === 'hidden') return;
    similarTokenScanRaf = window.requestAnimationFrame(() => {
      similarTokenScanRaf = 0;
      scanSimilarTokenPanel();
    });
  }

  function similarTokenNormalizedName(value) {
    return String(value || '')
      .normalize('NFKC')
      .toLocaleLowerCase()
      .replace(/[\p{P}\p{S}\s_]+/gu, '');
  }

  function similarTokenSimilarity(left, right) {
    const a = similarTokenNormalizedName(left);
    const b = similarTokenNormalizedName(right);
    if (!a || !b) return 0;
    if (a === b) return 1;
    const previous = Array.from({ length: b.length + 1 }, (_, index) => index);
    for (let i = 1; i <= a.length; i += 1) {
      let diagonal = previous[0];
      previous[0] = i;
      for (let j = 1; j <= b.length; j += 1) {
        const above = previous[j];
        previous[j] = Math.min(
          previous[j] + 1,
          previous[j - 1] + 1,
          diagonal + (a[i - 1] === b[j - 1] ? 0 : 1),
        );
        diagonal = above;
      }
    }
    return 1 - (previous[b.length] / Math.max(a.length, b.length));
  }

  function similarTokenRows(current, rows) {
    if (!current?.chain || !current?.address) return [];
    const currentKey = `${current.chain}|${trackingFeedNormalizedAddress(current.address)}`;
    const unique = new Map();
    for (const item of rows || []) {
      // 追踪列表显示 ticker，全名不同但 ticker 相同也属于用户看到的同名币。
      const score = Math.max(similarTokenSimilarity(current.name, item?.name),
        similarTokenSimilarity(current.symbol, item?.symbol));
      if (score + Number.EPSILON < 0.9) continue;
      const chain = String(item?.chain || '').trim().toLowerCase();
      const address = trackingFeedNormalizedAddress(item?.address);
      if (!chain || !address) continue;
      const key = `${chain}|${address}`;
      if (key === currentKey) continue;
      const normalized = { ...item, chain, address, similarity: score };
      const previous = unique.get(key);
      if (!previous || Number(normalized.marketCap) > Number(previous.marketCap)) {
        unique.set(key, normalized);
      }
    }
    if (!unique.size) return [];
    // 当前币不一定在追踪流里，出现匹配币时也必须一起比较。
    unique.set(currentKey, { ...current, address: trackingFeedNormalizedAddress(current.address), similarity: 1 });
    return [...unique.values()].sort((a, b) => (
      (Number(b.marketCap) || 0) - (Number(a.marketCap) || 0)
      || String(a.symbol || '').localeCompare(String(b.symbol || ''))
    ));
  }

  function similarTokenMetaKey(chain, address) {
    return `${String(chain || '').trim().toLowerCase()}|${trackingFeedNormalizedAddress(address)}`;
  }

  function similarTokenMetaFromApi(item, chain) {
    const address = trackingFeedNormalizedAddress(item?.address);
    if (!address) return null;
    const price = Number(item?.price?.price ?? item?.price);
    const supply = Number(item?.total_supply ?? item?.circulating_supply);
    const marketCap = Number.isFinite(price) && price > 0 && Number.isFinite(supply) && supply > 0
      ? price * supply : 0;
    return {
      chain: String(chain || '').trim().toLowerCase(),
      address,
      name: String(item?.name || item?.symbol || '').trim().slice(0, 80),
      symbol: String(item?.symbol || '').trim().slice(0, 32),
      logo: String(item?.logo || '').trim().slice(0, 500),
      marketCap,
      poolSymbol: String(item?.pool?.quote_symbol || '').trim().slice(0, 24),
      poolExchange: String(item?.pool?.exchange || '').trim().replace(/_/g, ' ').slice(0, 32),
    };
  }

  function similarTokenCachedMeta(chain, address) {
    const key = similarTokenMetaKey(chain, address);
    const data = similarTokenMetaCache.get(key)?.data || similarTokenRetained.get(key)?.data;
    if (!data) return null;
    const quote = similarTokenTrackQuotes.get(key);
    return quote ? { ...data, marketCap: quote.marketCap, marketCapSource: 'track' } : data;
  }

  function rememberSimilarTokenTrackQuote(chain, address, marketCap, ts, now = Date.now()) {
    const value = Number(marketCap);
    const timestamp = Number(ts);
    if (!chain || !address || !Number.isFinite(value) || value <= 0
      || !Number.isFinite(timestamp) || timestamp <= 0) return;
    const key = similarTokenMetaKey(chain, address);
    const previous = similarTokenTrackQuotes.get(key);
    // 同币多笔交易不能按市值大小选，也不能让较旧成交把最新值倒灌回来。
    if (previous && previous.ts > timestamp) return;
    if (previous?.ts === timestamp && previous.marketCap === value) return;
    setBoundedMap(similarTokenTrackQuotes, key, { marketCap: value, ts: timestamp, at: now }, SIMILAR_TOKEN_CACHE_MAX);
  }

  function similarTokenRetentionMs() {
    const minutes = Number(settings.similarTokenCacheMinutes);
    return ([1, 5, 10, 30].includes(minutes) ? minutes : 5) * 60000;
  }

  function retainedSimilarTokenRows(current, visibleRows, now = Date.now()) {
    const ttl = similarTokenRetentionMs();
    for (const [key, entry] of similarTokenRetained) {
      if (now - entry.seenAt >= ttl || isTokenBlocked(entry.data.address, entry.data.chain)) {
        similarTokenRetained.delete(key);
      }
    }
    // 仅真实追踪行重新出现时续期，不能由缓存显示或行情刷新给自己续命。
    for (const item of similarTokenRows(current, visibleRows)) {
      setBoundedMap(similarTokenRetained, similarTokenMetaKey(item.chain, item.address),
        { seenAt: now, data: item }, SIMILAR_TOKEN_CACHE_MAX);
    }
    const visibleKeys = new Set(visibleRows.map((item) => similarTokenMetaKey(item.chain, item.address)));
    const currentKey = similarTokenMetaKey(current.chain, current.address);
    const rows = similarTokenRows(current, [...similarTokenRetained.values()].map(({ data }) =>
      similarTokenCachedMeta(data.chain, data.address) || data));
    return rows.map((item) => ({ ...item, isCached: similarTokenMetaKey(item.chain, item.address) !== currentKey
      && !visibleKeys.has(similarTokenMetaKey(item.chain, item.address)) }));
  }

  function requestSimilarTokenMeta(entries) {
    const apiQuery = gmgnApiQuery();
    if (!apiQuery) return;
    const now = Date.now();
    const groups = new Map();
    const seen = new Set();
    for (const entry of entries) {
      const chain = String(entry?.chain || '').trim().toLowerCase();
      const address = trackingFeedNormalizedAddress(entry?.address);
      if (!chain || !address) continue;
      const key = similarTokenMetaKey(chain, address);
      if (seen.has(key)) continue;
      seen.add(key);
      const hit = similarTokenMetaCache.get(key);
      const ttl = hit?.failed ? SIMILAR_TOKEN_ERROR_TTL : SIMILAR_TOKEN_META_TTL;
      if ((hit && now - hit.at < ttl) || similarTokenMetaPending.has(key)) continue;
      if (!groups.has(chain)) groups.set(chain, []);
      groups.get(chain).push({ key, address });
    }

    for (const [chain, pending] of groups) {
      if (similarTokenActiveRequests >= SIMILAR_TOKEN_MAX_REQUESTS) break;
      const batch = pending.slice(0, SIMILAR_TOKEN_BATCH_MAX);
      if (!batch.length) continue;
      batch.forEach(({ key }) => similarTokenMetaPending.add(key));
      similarTokenActiveRequests += 1;
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), SIMILAR_TOKEN_REQUEST_TIMEOUT);
      const rememberFailure = (key) => {
        const previous = similarTokenMetaCache.get(key);
        setBoundedMap(similarTokenMetaCache, key, { ...previous, at: Date.now(), failed: true }, SIMILAR_TOKEN_CACHE_MAX);
      };
      fetch(`https://gmgn.ai/api/v1/mutil_window_token_info?${apiQuery}`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chain, addresses: batch.map(({ address }) => address) }),
        signal: controller.signal,
      }).then((res) => res.json().then((body) => ({ ok: res.ok, body })))
        .then(({ ok, body }) => {
          const items = ok && body?.code === 0 && Array.isArray(body?.data) ? body.data : [];
          const received = new Set();
          for (const item of items) {
            const data = similarTokenMetaFromApi(item, chain);
            if (!data) continue;
            const key = similarTokenMetaKey(chain, data.address);
            received.add(key);
            setBoundedMap(similarTokenMetaCache, key, { at: Date.now(), data }, SIMILAR_TOKEN_CACHE_MAX);
          }
          for (const { key } of batch) {
            if (!received.has(key)) {
              rememberFailure(key);
            }
          }
        })
        .catch(() => {
          for (const { key } of batch) {
            rememberFailure(key);
          }
        })
        .finally(() => {
          window.clearTimeout(timeout);
          similarTokenActiveRequests -= 1;
          batch.forEach(({ key }) => similarTokenMetaPending.delete(key));
          scheduleScan();
        });
    }
  }

  function similarTokenTrackerPanel() {
    const visible = (el) => {
      if (!(el instanceof HTMLElement)) return false;
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    };
    for (const body of document.querySelectorAll('[data-sentry-component="TrackingBody"]')) {
      if (!visible(body)) continue;
      const marked = body.closest('[data-sentry-component="WalletTrack"]');
      if (visible(marked)) return marked;
    }
    // 部分构建没有 sentry 标记，沿实际追踪行找带原生追踪标签的容器。
    for (const card of trackerCards()) {
      if (!visible(card)) continue;
      let node = card.parentElement;
      for (let level = 0; level < 12 && node instanceof HTMLElement && node !== document.body; level += 1) {
        if (node.querySelector(TRACK_TAB_CELL) && visible(node)) return node;
        node = node.parentElement;
      }
    }
    // 空列表/虚拟行卸载时沿用上次确认的容器，不再因没有行可向上查找而消失。
    if (similarTokenTrackerAnchor?.isConnected && visible(similarTokenTrackerAnchor)
      && similarTokenTrackerAnchor.querySelector(TRACK_TAB_CELL)) return similarTokenTrackerAnchor;
    return null;
  }

  function clearSimilarTokenPanel() {
    similarTokenPress?.cancel();
    similarTokenDrag = null;
    if (similarTokenPositionRaf) cancelAnimationFrame(similarTokenPositionRaf);
    similarTokenPositionRaf = 0;
    similarTokenXResize?.disconnect();
    similarTokenXMutation?.disconnect();
    similarTokenXWatches = [];
    globalThis.GDHPanelTransparency?.detach(similarTokenPanelEl);
    similarTokenPanelEl?.remove();
    similarTokenPanelEl = null;
    similarTokenPanelKey = '';
  }

  function similarTokenMoney(value) {
    const number = Number(value) || 0;
    if (number >= 1e9) return `$${(number / 1e9).toFixed(2).replace(/\.00$/, '')}B`;
    if (number >= 1e6) return `$${(number / 1e6).toFixed(2).replace(/\.00$/, '')}M`;
    if (number >= 1e3) return `$${(number / 1e3).toFixed(1).replace(/\.0$/, '')}K`;
    return `$${Math.round(number)}`;
  }

  function positionSimilarTokenPanel(trackerPanel) {
    if (!similarTokenPanelEl?.isConnected || !(trackerPanel instanceof HTMLElement)) return;
    const trackingBody = trackerPanel.querySelector('[data-sentry-component="TrackingBody"]');
    const panelRect = trackerPanel.getBoundingClientRect();
    const bodyRect = (trackingBody || trackerPanel).getBoundingClientRect();
    if (panelRect.width < 100 || panelRect.height < 100) return void clearSimilarTokenPanel();
    const gap = 8;
    const edge = 8;
    const width = similarTokenPanelEl.offsetWidth || 292;
    const leftSpace = panelRect.left - gap - edge;
    const rightSpace = window.innerWidth - panelRect.right - gap - edge;
    let left;
    if (leftSpace >= width || leftSpace >= rightSpace) left = panelRect.left - width - gap;
    else left = panelRect.right + gap;
    // 固定时以钉住的位置为准（拖动中跟手），不再避让 X 预览；未固定时和原来一样
    const pinned = similarTokenPinnedPosition();
    const base = pinned ? (similarTokenDrag?.moved ? similarTokenUserPosition : { left: pinned.x, top: pinned.y }) : similarTokenUserPosition;
    if (base) left = base.left;
    left = Math.max(edge, Math.min(left, window.innerWidth - width - edge));
    let top = Math.max(edge, Math.min(base?.top ?? bodyRect.top, window.innerHeight - 168));
    let avoidingX = false;
    for (const preview of pinned ? [] : similarTokenXPreviewRects()) {
      if (preview.right <= left || preview.left >= left + width || preview.bottom <= 0 || preview.top >= window.innerHeight) continue;
      top = Math.max(top, Math.ceil(preview.bottom) + gap);
      avoidingX = true;
    }
    syncSimilarTokenPinButton();
    const available = Math.max(0, Math.floor(window.innerHeight - top - edge));
    const placement = { left: `${Math.round(left)}px`, top: `${Math.round(top)}px`,
      maxHeight: `${avoidingX ? available : Math.max(160, available)}px`,
      visibility: avoidingX && available < 100 ? 'hidden' : '' };

    for (const [property, value] of Object.entries(placement)) {
      if (similarTokenPanelEl.style[property] !== value) similarTokenPanelEl.style[property] = value;
    }
  }

  function renderSimilarTokenPanel(trackerPanel, current, rows) {
    const key = `${current.chain}|${current.address}|${rows.map((item) => [
      item.chain, item.address, item.name, item.symbol, Math.round(Number(item.marketCap) || 0),
      item.poolSymbol, item.poolExchange, item.logo, item.isCached, item.marketCapSource,
    ].join(':')).join('|')}`;
    if (!similarTokenPanelEl?.isConnected) {
      similarTokenPanelEl = document.createElement('aside');
      similarTokenPanelEl.className = 'gdh-similar-token-panel';
      similarTokenPanelEl.setAttribute('aria-label', '追踪列表同名与相似币');
      const header = document.createElement('div');
      header.className = 'gdh-similar-token__header';
      const heading = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = '同名 / 相似币';
      const subtitle = document.createElement('span');
      heading.append(title, subtitle);
      const close = document.createElement('button');
      close.type = 'button';
      close.className = 'gdh-similar-token__close';
      close.textContent = '×';
      close.setAttribute('aria-label', '关闭同名币浮窗');
      close.title = '关闭当前币浮窗；切换代币或重新开启功能后恢复';
      const pin = document.createElement('button');
      pin.type = 'button';
      pin.className = 'gdh-similar-token__pin';
      pin.textContent = '📌';
      header.title = '拖动标题栏移动浮窗';
      header.append(heading, pin, close);
      bindSimilarTokenPanelControls(header, close, pin);
      similarTokenPanelEl.appendChild(header);
      globalThis.GDHPanelTransparency?.attach(similarTokenPanelEl, header, 'similar', pin);
      document.body.appendChild(similarTokenPanelEl);
      similarTokenPanelKey = '';
    }
    if (similarTokenPanelKey !== key) {
      similarTokenPanelKey = key;
      const subtitle = similarTokenPanelEl.querySelector('.gdh-similar-token__header span');
      const subtitleText = `${rows.length} 个 · 币名 / ticker 相似度 ≥90%`;
      if (subtitle.textContent !== subtitleText) subtitle.textContent = subtitleText;

      const list = document.createElement('div');
      list.className = 'gdh-similar-token__list';
      for (const item of rows) {
        const row = document.createElement('button');
        row.type = 'button';
        row.className = 'gdh-similar-token__row';
        const isCurrent = item.chain === current.chain && item.address === current.address;
        row.classList.toggle('is-current', isCurrent);
        if (isCurrent) row.setAttribute('aria-current', 'true');
        row.title = `${item.name} (${item.symbol}) · 点击无刷新打开，长按一秒屏蔽`;
        bindSimilarTokenRowActions(row, item);

        const icon = document.createElement('span');
        icon.className = 'gdh-similar-token__icon';
        if (item.logo) {
          const image = document.createElement('img');
          image.src = item.logo;
          image.alt = '';
          image.loading = 'lazy';
          icon.appendChild(image);
        } else icon.textContent = String(item.symbol || item.name || '?').slice(0, 1).toUpperCase();

        const identity = document.createElement('span');
        identity.className = 'gdh-similar-token__identity';
        const name = document.createElement('strong');
        name.textContent = item.name || item.symbol || '未命名';
        const meta = document.createElement('span');
        const ticker = document.createElement('span');
        ticker.textContent = item.symbol ? `$${item.symbol}` : '--';
        const chain = document.createElement('span');
        chain.className = 'gdh-similar-token__chain';
        chain.textContent = item.chain.toUpperCase();
        meta.append(ticker, chain);
        if (isCurrent) {
          const currentBadge = document.createElement('span');
          currentBadge.className = 'gdh-similar-token__current';
          currentBadge.textContent = '当前币';
          meta.appendChild(currentBadge);
        } else if (item.isCached) {
          const cachedBadge = document.createElement('span');
          cachedBadge.className = 'gdh-similar-token__cached';
          cachedBadge.textContent = '缓存';
          cachedBadge.title = '追踪记录已移出列表，暂时保留缓存结果；市值可能滞后';
          meta.appendChild(cachedBadge);
        }
        identity.append(name, meta);

        const stats = document.createElement('span');
        stats.className = 'gdh-similar-token__stats';
        const marketCap = document.createElement('strong');
        marketCap.textContent = similarTokenMoney(item.marketCap);
        marketCap.title = item.marketCapSource === 'track'
          ? '追踪面板最新市值；有新数据时自动更新，无新数据时保留最后值'
          : item.isCached ? '缓存市值，可能滞后' : '最近读取市值';
        stats.appendChild(marketCap);
        const poolText = item.poolSymbol || item.poolExchange;
        if (poolText) {
          const pool = document.createElement('span');
          pool.className = 'gdh-similar-token__pool';
          pool.textContent = `🪙${poolText}`;
          pool.title = item.poolSymbol
            ? `主池底池资产：${item.poolSymbol}${item.poolExchange ? ` · ${item.poolExchange}` : ''}`
            : `主池：${item.poolExchange}`;
          stats.appendChild(pool);
        }
        row.append(icon, identity, stats);
        list.appendChild(row);
      }
      const previousList = similarTokenPanelEl.querySelector('.gdh-similar-token__list');
      if (previousList) {
        const scrollTop = previousList.scrollTop;
        previousList.replaceWith(list);
        list.scrollTop = scrollTop;
      } else similarTokenPanelEl.appendChild(list);
    }
    positionSimilarTokenPanel(trackerPanel);
  }

  function scanSimilarTokenPanel() {
    if (location.hostname !== 'gmgn.ai' || settings.enabled === false || settings.enableSimilarTokenPanel !== true) {
      similarTokenDismissedRoute = '';
      similarTokenRetained.clear();
      similarTokenTrackQuotes.clear();
      similarTokenTrackerAnchor = null;
      return void clearSimilarTokenPanel();
    }
    const route = similarTokenRoute();
    const routeKey = route ? similarTokenMetaKey(route.chain, route.address) : '';
    if (routeKey && routeKey === similarTokenDismissedRoute) return void clearSimilarTokenPanel();
    if (routeKey) similarTokenDismissedRoute = '';
    // 行情变动会重排并替换按钮。按下到 click 之间保留原目标，松手再合并补扫。
    if (similarTokenPress) {
      if (similarTokenPress.path === location.pathname && similarTokenPress.row.isConnected) {
        similarTokenPress.rescan = true;
        return;
      }
      similarTokenPress.cancel();
    }
    const trackerPanel = similarTokenTrackerPanel();
    if (!route || !trackerPanel) return void clearSimilarTokenPanel();
    similarTokenTrackerAnchor = trackerPanel;
    const candidates = [];
    const seen = new Set();
    const quotes = new Map();
    const local = new Map();
    const feeds = trackerPanel.querySelectorAll('.gdh-fomofeed');
    for (const card of [...trackerCards(), ...feeds]) {
      if (!trackerPanel.contains(card) || card.closest('.gdh-pin-strip, .gdh-priority-push')) continue;
      const ev = card.gdhRenderedEvent;
      const d = card.dataset;
      const rowChain = String(ev?.chain || d.gdhTrackChain || '').trim().toLowerCase();
      const rowAddress = trackingFeedNormalizedAddress(ev?.addr || d.gdhTrackAddr);
      const href = !ev && (card.getAttribute('href') || card.querySelector('a[href*="/token/"]')?.getAttribute('href'));
      const token = similarTokenRoute(href || '/' + rowChain + '/token/' + rowAddress);
      if (!token) continue;
      const { chain, address } = token;
      const key = similarTokenMetaKey(chain, address);
      if (chain === rowChain && address === rowAddress) {
        const ts = Number(ev?.ts ?? d.gdhTrackTs);
        const marketCap = Number(ev?.mc ?? d.gdhTrackMc);
        if (marketCap > 0 && ts > 0 && (!quotes.has(key) || quotes.get(key).ts < ts)) {
          quotes.set(key, { chain, address, marketCap, ts });
        }
        const symbol = String(ev?.symbol || d.gdhTrackSymbol || '').trim().slice(0, 32);
        if (symbol && !local.has(key)) local.set(key, { chain, address, symbol });
      }
      if (seen.has(key) || isTokenBlocked(address, chain)) continue;
      seen.add(key);
      candidates.push(token);
    }
    for (const quote of quotes.values()) {
      rememberSimilarTokenTrackQuote(quote.chain, quote.address, quote.marketCap, quote.ts);
    }
    // 保留历史结果不额外刷新行情；仍在追踪列表中的代币继续沿用原有请求节奏。
    if (candidates.length) requestSimilarTokenMeta([{ chain: route.chain, address: route.address }, ...candidates]);
    // Only use a page ticker when the header still belongs to this contract after a SPA switch.
    const resolve = ({ chain, address }) => {
      const data = similarTokenCachedMeta(chain, address);
      if (data?.name || data?.symbol) return data;
      const key = similarTokenMetaKey(chain, address);
      const hint = local.get(key);
      return hint ? { ...hint, marketCap: similarTokenTrackQuotes.get(key)?.marketCap || data?.marketCap || 0 } : null;
    };
    if (!local.has(routeKey) && trackingFeedNormalizedAddress(document.querySelector('#token-base-address[data-addr]')?.dataset.addr) === route.address) {
      const el = document.querySelector('#token-base-symbol[data-symbol], [data-testid="token-detail-symbol"]');
      const symbol = String(el?.dataset.symbol || el?.textContent || '').trim().slice(0, 32);
      if (symbol) local.set(routeKey, { ...route, symbol });
    }
    const current = resolve(route);
    if (!current) return void clearSimilarTokenPanel();
    const rows = retainedSimilarTokenRows(current, candidates.map(resolve).filter(Boolean));
    if (!rows.length) return void clearSimilarTokenPanel();
    renderSimilarTokenPanel(trackerPanel, current, rows);
  }

  function bindSimilarTokenRowActions(row, item) {
    let suppressClick = false;
    row.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || event.isPrimary === false) return;
      similarTokenPress?.cancel();
      suppressClick = false;
      const path = location.pathname;
      const controller = new AbortController();
      const options = { signal: controller.signal };
      const finish = (end) => {
        if (end?.pointerId != null && end.pointerId !== event.pointerId) return;
        if (end?.type !== 'pointerup' || location.pathname !== path) suppressClick = true;
        window.clearTimeout(timer);
        controller.abort();
        row.classList.remove('is-holding');
        const { rescan } = similarTokenPress;
        similarTokenPress = null;
        if (rescan) scheduleSimilarTokenScan();
      };
      similarTokenPress = { row, path, cancel: finish, rescan: false };
      window.addEventListener('blur', finish, options);
      document.addEventListener('visibilitychange', finish, options);
      for (const type of ['pointerup', 'pointerleave', 'pointercancel']) row.addEventListener(type, finish, options);
      row.classList.add('is-holding');
      const timer = window.setTimeout(() => {
        if (!row.isConnected || location.pathname !== path) return finish();
        suppressClick = true;
        row.classList.remove('is-holding');
        void toggleBlockedToken(item.address, item.symbol, item.chain);
      }, 1000);
    });
    row.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (suppressClick && event.detail !== 0) return;
      gdhSpaNavigate(`/${item.chain}/token/${item.address}`, true);
    });
  }

  function requestStonkfunRwaCatalog() {
    if (stonkfunRwaCatalogReady || stonkfunRwaCatalogLoading
      || Date.now() < stonkfunRwaCatalogRetryAt) return;
    stonkfunRwaCatalogLoading = true;
    chrome.runtime.sendMessage({ type: 'stonkfun-rwa-catalog' }, (response) => {
      stonkfunRwaCatalogLoading = false;
      if (chrome.runtime.lastError || !response?.ok || !Array.isArray(response.assets)) {
        stonkfunRwaCatalogRetryAt = Date.now() + 30000;
        return;
      }
      stonkfunRwaCatalog = new Map(response.assets
        .filter((item) => /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(String(item?.address || '')))
        .map((item) => [String(item.address), item]));
      stonkfunRwaCatalogReady = stonkfunRwaCatalog.size > 0;
      scheduleScan();
    });
  }

  function stonkfunPoolMeta(tokenInfo) {
    const pool = tokenInfo?.pool || {};
    const numeric = (value) => value !== null && value !== undefined && value !== ''
      && Number.isFinite(Number(value)) ? Number(value) : null;
    const baseAddress = String(pool.base_address || tokenInfo?.address || '').trim();
    const quoteAddress = String(pool.quote_address || '').trim();
    const creationTimestamp = numeric(pool.creation_timestamp);
    return {
      ok: /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(baseAddress)
        && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(quoteAddress),
      complete: Boolean((pool.base_symbol || tokenInfo?.symbol) && pool.quote_symbol),
      baseAddress,
      baseSymbol: String(pool.base_symbol || tokenInfo?.symbol || '').replace(/[\r\n\t]/g, '').slice(0, 24),
      quoteAddress,
      quoteSymbol: String(pool.quote_symbol || '').replace(/[\r\n\t]/g, '').slice(0, 24),
      poolAddress: String(pool.pool_address || '').trim(),
      exchange: String(pool.exchange || '').replace(/[\r\n\t]/g, ' ').slice(0, 32),
      liquidityUsd: numeric(pool.liquidity),
      baseReserve: numeric(pool.base_reserve),
      quoteReserve: numeric(pool.quote_reserve),
      initialBaseReserve: numeric(pool.initial_base_reserve),
      initialQuoteReserve: numeric(pool.initial_quote_reserve),
      baseReserveValueUsd: numeric(pool.base_reserve_value),
      quoteReserveValueUsd: numeric(pool.quote_reserve_value),
      createdAtMs: creationTimestamp === null ? null : creationTimestamp * 1000,
    };
  }

  async function fetchStonkfunPoolInfo(token) {
    const apiQuery = gmgnApiQuery();
    if (!apiQuery) return { ok: false, reason: 'api-query' };
    try {
      const res = await fetch(`https://gmgn.ai/api/v1/mutil_window_token_info?${apiQuery}`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chain: 'sol', addresses: [token] }),
      });
      const body = await res.json().catch(() => null);
      const items = res.ok && body?.code === 0 && Array.isArray(body?.data) ? body.data : [];
      const tokenInfo = items.find((item) => String(item?.address || '') === token) || null;
      const meta = stonkfunPoolMeta(tokenInfo);
      return { ...meta, reason: meta.ok ? '' : 'no-data' };
    } catch {
      return { ok: false, reason: 'request' };
    }
  }

  function stonkfunCachedPoolInfo(token) {
    const hit = stonkfunPoolCache.get(token);
    if (!hit) return null;
    const ttl = hit.data?.complete ? STONKFUN_POOL_TTL : STONKFUN_POOL_ERROR_RETRY;
    return Date.now() - hit.at < ttl ? hit.data : null;
  }

  function requestStonkfunPoolInfo(token) {
    const hit = stonkfunPoolCache.get(token);
    if (hit) {
      const ttl = hit.data?.complete ? STONKFUN_POOL_TTL : STONKFUN_POOL_ERROR_RETRY;
      if (Date.now() - hit.at < ttl) return;
    }
    if (stonkfunPoolPending.has(token) || stonkfunPoolPending.size >= 2) return;
    stonkfunPoolPending.add(token);
    fetchStonkfunPoolInfo(token).then((data) => {
      if (data.reason !== 'api-query') {
        setBoundedMap(stonkfunPoolCache, token, { at: Date.now(), data }, STONKFUN_POOL_CACHE_MAX);
      }
    }).finally(() => {
      stonkfunPoolPending.delete(token);
      scheduleScan();
    });
  }
  const WALLET_TABLE_SELECTOR = '[data-sentry-component="WalletTable"]';
  const TRACK_TAB_CELL = '[data-testid="follow-tracking-wallet-tab"], [data-testid="follow-tracking-tab"]';

  /**
   * 钱包列表所在的容器。和追踪卡同理：不能只认 data-sentry-component，
   * 实测有用户页面上这类构建期标记一个都没有。用 GMGN 自己的标签栏 testid 作锚，
   * 往上找到同时含有钱包地址链接的那一层作为扫描范围——既不依赖标记，也不会
   * 扩散到代币页的持有者表等别处的地址链接。
   */
  function walletTableScopes() {
    const scopes = new Set();
    document.querySelectorAll(WALLET_TABLE_SELECTOR).forEach((el) => scopes.add(el));
    document.querySelectorAll(TRACK_TAB_CELL).forEach((tab) => {
      let el = tab.parentElement;
      for (let level = 0; level < 8 && el instanceof HTMLElement; level += 1) {
        if (el.querySelector('a[href*="/address/"]')) return void scopes.add(el);
        el = el.parentElement;
      }
    });
    return [...scopes];
  }

  function rowWalletLink(scope) {
    // A row can also contain a developer or counterparty link outside the maker cell.
    const maker = scope.querySelector(TRACKER_MAKER_CELL) || scope;
    const selector = 'a[href*="/address/"]';
    return maker.matches(selector) ? maker : maker.querySelector(selector);
  }

  function extractRowWalletAddress(scope) {
    const link = rowWalletLink(scope);
    const fromHref = walletAddressFromHref(link?.getAttribute('href'));
    if (fromHref) return fromHref;
    // GMGN 改版后追踪卡里的钱包名不一定还是 /address/ 链接了；page-bridge 从卡片数据
    // 里读到的 maker 就是这条推送的钱包地址，拿它兜底，否则高亮/☆/🚫 会一起失效。
    return normalizeWalletAddress(scope.dataset?.gdhTrackMaker || '');
  }

  function extractRowWalletLabel(scope) {
    const link = rowWalletLink(scope);
    const text = String(link?.textContent || '').trim();
    return (text || scope.dataset?.gdhTrackNick || '').slice(0, 32);
  }

  function isSpecialWallet(address) {
    return Boolean(address && specialWalletMap.has(address));
  }

  function specialWalletColor(address) {
    return specialWalletMap.get(address)?.color || SPECIAL_COLOR_PALETTE[0];
  }

  function hexToRgba(hex, alpha) {
    const m = String(hex).match(/^#([0-9a-fA-F]{6})$/);
    if (!m) return `rgba(245, 184, 61, ${alpha})`;
    const n = parseInt(m[1], 16);
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
  }

  function persistSpecialWallets(next, done) {
    const previous = Array.isArray(settings.specialWallets) ? settings.specialWallets : [];
    const apply = wallets => {
      settings.specialWallets = wallets;
      rebuildSpecialWalletSet();
      scanSpecialWallets();
      document.querySelectorAll('.gdh-fomofeed[data-gdh-star-host]').forEach(syncFeedStar);
    };
    apply(next);
    chrome.storage.local.set({ specialWallets: next }, () => {
      const error = chrome.runtime?.lastError;
      if (error) apply(previous);
      done?.(!error);
    });
  }

  function toggleSpecialWallet(address, label) {
    if (!address) return;
    if (address.startsWith('fomo:')) {
      const handle = address.slice(5);
      if (!/^[a-z0-9_.-]{1,64}$/.test(handle)) return;
      const accounts = Array.isArray(settings.specialFomoAccounts) ? settings.specialFomoAccounts : [];
      const next = accounts.some(a => a?.handle === handle)
        ? accounts.filter(a => a?.handle !== handle)
        : [...accounts, { handle, label: String(label || handle).slice(0, 48) }];
      chrome.storage.local.set({ specialFomoAccounts: next }, () => {
        if (chrome.runtime.lastError) { showTrackToast('FOMO 关注未保存，请重试'); return; }
        settings.specialFomoAccounts = next;
        rebuildSpecialWalletSet();
        document.querySelectorAll('.gdh-fomofeed[data-gdh-star-host]').forEach(syncFeedStar);
        scheduleScan();
      });
      return;
    }
    const current = Array.isArray(settings.specialWallets) ? settings.specialWallets : [];
    const exists = current.some((item) => normalizeWalletAddress(item?.address) === address);
    const next = exists
      ? current.filter((item) => normalizeWalletAddress(item?.address) !== address)
      : [...current, { address, label: label || '', color: SPECIAL_COLOR_PALETTE[0] }];
    persistSpecialWallets(next);
  }

  function setSpecialWalletColor(address, color) {
    if (!address || !specialWalletMap.has(address)) return;
    if (color !== 'rainbow' && !/^#[0-9a-fA-F]{6}$/.test(String(color || ''))) return;
    const next = (Array.isArray(settings.specialWallets) ? settings.specialWallets : [])
      .map((item) => (
        normalizeWalletAddress(item?.address) === address
          ? { ...item, color: normalizeSpecialColor(color) }
          : item
      ));
    persistSpecialWallets(next);
  }

  function setSpecialWalletPin(address, pin) {
    if (!address || !specialWalletMap.has(address)) return;
    const next = (Array.isArray(settings.specialWallets) ? settings.specialWallets : [])
      .map((item) => (
        normalizeWalletAddress(item?.address) === address ? { ...item, pin: pin === true } : item
      ));
    persistSpecialWallets(next);
  }

  function setSpecialWalletPriority(address, enabled) {
    if (!address || !specialWalletMap.has(address)) return;
    persistSpecialWallets((Array.isArray(settings.specialWallets) ? settings.specialWallets : [])
      .map((item) => normalizeWalletAddress(item?.address) === address
        ? { ...item, persistentPin: enabled === true } : item));
  }

  function addSpecialWallet(address, label, color, pin) {
    const normalized = normalizeWalletAddress(address);
    if (!normalized || specialWalletMap.has(normalized)) return false;
    const current = Array.isArray(settings.specialWallets) ? settings.specialWallets : [];
    persistSpecialWallets([
      ...current,
      {
        address: normalized,
        label: String(label || '').trim().slice(0, 32),
        color: normalizeSpecialColor(color),
        pin: pin === true,
      },
    ]);
    return true;
  }

  // ---- 预设色选择浮层（点色块展开全部颜色，点选即换）----
  let colorPaletteEl = null;

  function closeColorPalette() {
    colorPaletteEl?.remove();
    colorPaletteEl = null;
  }

  function openWalletFollowSettings(rawAddress, anchorRect, suggestedLabel = '') {
    const address = normalizeWalletAddress(rawAddress);
    if (!address) return;
    closeColorPalette();
    const old = (Array.isArray(settings.specialWallets) ? settings.specialWallets : []).find(p => normalizeWalletAddress(p.address) === address);
    const panel = document.createElement('div'); panel.className = 'gdh-color-palette gdh-wallet-settings';
    panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-label', 'Special attention / 特别关注');
    let language = 'en', chosen = false, saving = false;
    const bindings = [];
    const label = (el, en, zh, attr) => {
      const text = attr ? null : document.createTextNode(''); if (text) el.append(text);
      bindings.push(() => { const value = language === 'zh' ? zh : en; if (attr) el.setAttribute(attr, value); else text.textContent = value; }); return el;
    };
    const header = document.createElement('div'); header.className = 'gdh-wallet-settings-header';
    const title = label(document.createElement('strong'), 'Special attention', '特别关注');
    const fresh = document.createElement('em'); fresh.className = 'gdh-manager-new'; fresh.textContent = 'NEW'; title.append(fresh);
    const lang = document.createElement('select'); lang.setAttribute('aria-label', 'Language / 语言'); lang.append(new Option('English','en'), new Option('中文','zh'));
    const close = document.createElement('button'); close.type = 'button'; close.textContent = '×'; label(close, 'Close', '关闭', 'aria-label'); close.addEventListener('click', closeColorPalette);
    header.append(title, lang, close); panel.append(header);
    const identity = document.createElement('code'); identity.className = 'gdh-wallet-settings-address'; identity.textContent = address; panel.append(identity);
    const filters = label(document.createElement('button'), 'Wallet filters ↗', '个人过滤规则 ↗');
    filters.type = 'button'; filters.className = 'gdh-wallet-settings-rules';
    filters.addEventListener('click', event => openWalletRules(address, event));
    panel.append(filters);
    const fields = {};
    const check = (key, en, zh, value) => {
      const row = document.createElement('label'); row.className = 'gdh-color-palette__pin';
      const input = document.createElement('input'); input.type = 'checkbox'; input.checked = value; input.dataset.special = key; fields[key] = input;
      row.append(input); label(row, en, zh); panel.append(row);
    };
    check('enabled', 'Special attention', '特别关注', !!old);
    const nameLabel = label(document.createElement('label'), 'Note', '备注'); nameLabel.className = 'gdh-wallet-settings-field';
    const name = document.createElement('input'); name.type = 'text'; name.maxLength = 32; name.value = old?.label || suggestedLabel; name.dataset.special = 'label'; nameLabel.append(name); panel.append(nameLabel);
    const colorLabel = label(document.createElement('label'), 'Highlight color', '高亮颜色'); colorLabel.className = 'gdh-wallet-settings-field';
    const color = document.createElement('input'); color.type = 'color'; color.value = old?.color === 'rainbow' ? SPECIAL_COLOR_PALETTE[0] : normalizeSpecialColor(old?.color); color.dataset.special = 'color'; colorLabel.append(color); panel.append(colorLabel);
    check('rainbow', 'Rainbow highlight', '炫彩高亮', old?.color === 'rainbow');
    check('pin', 'Pin new pushes for 10 seconds', '新推送置顶 10 秒', old?.pin === true);
    check('persistentPin', 'Priority alert: pin until dismissed', '重点提醒：手动关闭前持续置顶', old?.persistentPin === true);
    const hint = label(document.createElement('p'), 'Local plugin settings only. Does not change GMGN tracking or place trades.', '仅保存插件本地设置，不改变 GMGN 原生追踪，不执行交易。'); panel.append(hint);
    const status = document.createElement('div'); status.setAttribute('role', 'status'); status.className = 'gdh-wallet-settings-status';
    const save = label(document.createElement('button'), 'Save settings', '保存设置'); save.type = 'button'; save.className = 'gdh-wallet-settings-save';
    save.addEventListener('click', () => {
      if (saving) return;
      saving = true; save.disabled = true;
      const current = Array.isArray(settings.specialWallets) ? settings.specialWallets : [];
      const index = current.findIndex(p => normalizeWalletAddress(p.address) === address);
      let next = [...current];
      if (fields.enabled.checked) {
        const entry = { ...(current[index] || {}), address, label: name.value.trim().slice(0,32), color: fields.rainbow.checked ? 'rainbow' : normalizeSpecialColor(color.value), pin: fields.pin.checked, persistentPin: fields.persistentPin.checked };
        if (index < 0) next.push(entry); else next[index] = entry;
      } else next = next.filter(p => normalizeWalletAddress(p.address) !== address);
      persistSpecialWallets(next, ok => {
        saving = false; save.disabled = false;
        if (ok) { if (colorPaletteEl === panel) closeColorPalette(); }
        else status.textContent = language === 'zh' ? '保存失败，输入已保留，请重试。' : 'Save failed. Your input is preserved; please retry.';
      });
    });
    panel.append(save, status);
    const translate = value => { language = value === 'zh' ? 'zh' : 'en'; lang.value = language; bindings.forEach(paint => paint()); };
    lang.addEventListener('change', () => { chosen = true; translate(lang.value); chrome.storage.local.set({ priorityStrategyLanguageV1: language }); });
    translate('en');
    Promise.resolve().then(() => chrome.storage.local.get({ priorityStrategyLanguageV1: 'en' })).then(s => { if (!chosen) translate(s.priorityStrategyLanguageV1); }).catch(() => {});
    for (const type of ['pointerdown','mousedown','click','keydown']) panel.addEventListener(type, e => { e.stopPropagation(); if (type === 'keydown' && e.key === 'Escape') closeColorPalette(); });
    document.body.append(panel); colorPaletteEl = panel;
    const rect = panel.getBoundingClientRect();
    panel.style.left = `${Math.max(8, Math.min(innerWidth - rect.width - 8, anchorRect.left))}px`;
    panel.style.top = `${Math.max(8, Math.min(innerHeight - rect.height - 8, anchorRect.bottom + 6))}px`;
    fields.enabled.focus();
  }

  const walletFollowButtons = new Map();
  function scanWalletFollowSettings() {
    for (const [follow, button] of walletFollowButtons) {
      if (!follow.isConnected || !follow.hasAttribute('data-gdh-follow-address') || settings.enableSpecialWallet === false) { button.remove(); walletFollowButtons.delete(follow); }
    }
    if (settings.enableSpecialWallet === false) return;
    for (const follow of document.querySelectorAll('[data-gdh-follow-address]')) {
      if (!normalizeWalletAddress(follow.dataset.gdhFollowAddress)) continue;
      let button = walletFollowButtons.get(follow);
      if (!button || !button.isConnected) {
        button = document.createElement('button'); button.type = 'button'; button.className = 'gdh-wallet-follow-settings';
        for (const type of ['pointerdown','mousedown']) button.addEventListener(type, e => e.stopPropagation());
        button.addEventListener('click', e => {
          e.preventDefault(); e.stopPropagation();
          document.dispatchEvent(new Event('gdh-refresh-follow-wallets'));
          const address = normalizeWalletAddress(follow.dataset.gdhFollowAddress);
          if (!address || !follow.isConnected) return;
          const link = [...(follow.parentElement?.querySelectorAll('a[href*="/address/"]') || [])].find(a => walletAddressFromHref(a.getAttribute('href')) === address);
          openWalletFollowSettings(address, button.getBoundingClientRect(), String(link?.textContent || '').trim().slice(0,32));
        });
        // Place the star outside the native click target. In the holder drawer, the
        // marked element is the wallet group immediately before the tracking control.
        const anchor = follow.parentElement?.matches('[data-sentry-component="DrawerMakerHeader"]')
          ? follow : follow.closest('[data-sentry-component="UserFollow"]') || follow.closest('button,[role="button"]') || follow.parentElement;
        anchor.insertAdjacentElement('afterend', button); walletFollowButtons.set(follow, button);
      }
      const address = normalizeWalletAddress(follow.dataset.gdhFollowAddress), on = isSpecialWallet(address), text = on ? '★' : '☆';
      if (button.textContent !== text) button.textContent = text;
      if (button.dataset.address !== address) button.dataset.address = address;
      const title = 'Special attention settings / 特别关注设置';
      if (button.title !== title) { button.title = title; button.setAttribute('aria-label', title); }
      if (button.classList.contains('is-starred') !== on) button.classList.toggle('is-starred', on);
    }
  }

  function openColorPalette(address, anchorRect) {
    closeColorPalette();
    const palette = document.createElement('div');
    palette.className = 'gdh-color-palette';
    palette.addEventListener('pointerdown', (event) => event.stopPropagation());
    const current = specialWalletColor(address);

    const colorsRow = document.createElement('div');
    colorsRow.className = 'gdh-color-palette__row';
    for (const color of SPECIAL_COLOR_PALETTE) {
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.className = 'gdh-color-palette__dot';
      dot.style.background = color;
      dot.classList.toggle('is-current', color === current);
      dot.title = color;
      dot.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        setSpecialWalletColor(address, color);
        closeColorPalette();
      });
      colorsRow.appendChild(dot);
    }
    // 炫彩
    const rainbow = document.createElement('button');
    rainbow.type = 'button';
    rainbow.className = 'gdh-color-palette__dot gdh-color-palette__dot--rainbow';
    rainbow.classList.toggle('is-current', current === 'rainbow');
    rainbow.title = '炫彩高亮';
    rainbow.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      setSpecialWalletColor(address, 'rainbow');
      closeColorPalette();
    });
    colorsRow.appendChild(rainbow);
    // 自定义取色
    const custom = document.createElement('input');
    custom.type = 'color';
    custom.className = 'gdh-color-palette__custom';
    custom.value = current === 'rainbow' ? SPECIAL_COLOR_PALETTE[0] : current;
    custom.title = '自定义颜色';
    custom.addEventListener('change', () => {
      setSpecialWalletColor(address, custom.value);
      closeColorPalette();
    });
    colorsRow.appendChild(custom);
    palette.appendChild(colorsRow);

    // 置顶推送开关
    const pinRow = document.createElement('label');
    pinRow.className = 'gdh-color-palette__pin';
    const pinBox = document.createElement('input');
    pinBox.type = 'checkbox';
    pinBox.checked = specialWalletMap.get(address)?.pin === true;
    pinBox.addEventListener('change', () => {
      setSpecialWalletPin(address, pinBox.checked);
    });
    const pinText = document.createElement('span');
    pinText.textContent = '📌 新推送置顶 10 秒';
    pinRow.append(pinBox, pinText);
    palette.appendChild(pinRow);
    const priorityRow = document.createElement('label');
    priorityRow.className = 'gdh-color-palette__pin';
    const priorityBox = document.createElement('input');
    priorityBox.type = 'checkbox';
    priorityBox.checked = specialWalletMap.get(address)?.persistentPin === true;
    priorityBox.addEventListener('change', () => setSpecialWalletPriority(address, priorityBox.checked));
    priorityRow.append(priorityBox, document.createTextNode('重点提醒 · 手动关闭前持续置顶 NEW'));
    palette.appendChild(priorityRow);

    document.body.appendChild(palette);
    const width = palette.offsetWidth || 220;
    const left = Math.max(8, Math.min(window.innerWidth - width - 8, anchorRect.left - width / 2));
    let top = anchorRect.bottom + 6;
    const height = palette.offsetHeight || 60;
    if (top + height + 8 > window.innerHeight) top = anchorRect.top - height - 6;
    palette.style.left = `${Math.round(left)}px`;
    palette.style.top = `${Math.round(top)}px`;
    colorPaletteEl = palette;
  }

  document.addEventListener('pointerdown', (event) => {
    if (!colorPaletteEl) return;
    if (event.target instanceof Node && colorPaletteEl.contains(event.target)) return;
    closeColorPalette();
  }, true);
  document.addEventListener('scroll', () => closeColorPalette(), true);

  /** 追踪卡里"建仓/加仓/减仓/清仓"文案所在的 flex 容器（0.12.1 起 ⭐ 挂这里）。 */
  function findCardActionContainer(card) {
    const span = [...card.querySelectorAll('span')].find((el) => (
      el.children.length <= 1
      && /^(建仓|加仓|减仓|清仓)/.test((el.textContent || '').trim())
    ));
    return span?.parentElement instanceof HTMLElement ? span.parentElement : null;
  }

  function ensureStarButton(host, address, label, anchor, insertMode) {
    let button = host.querySelector('.gdh-star-button');
    if (!button) {
      button = document.createElement('button');
      button.type = 'button';
      button.className = 'gdh-star-button';
      button.addEventListener('contextmenu', event => openWalletRules(button.dataset.gdhStarAddr, event));
      button.addEventListener('pointerdown', (event) => event.stopPropagation());
      button.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        toggleSpecialWallet(
          button.dataset.gdhStarAddr || '',
          button.dataset.gdhStarLabel || '',
        );
      });
    }
    // A recycled row may receive its wallet link after the first scan, or replace it.
    const inline = anchor instanceof HTMLElement && host.contains(anchor);
    button.classList.toggle('gdh-star-button--inline', inline);
    if (inline && insertMode === 'after') {
      if (anchor.nextElementSibling !== button) anchor.after(button);
    } else {
      const parent = inline ? anchor : host;
      if (button.parentElement !== parent) parent.appendChild(button);
    }
    if (button.dataset.gdhStarAddr !== address) button.dataset.gdhStarAddr = address;
    if (button.dataset.gdhStarLabel !== label) button.dataset.gdhStarLabel = label;
    const starred = isSpecialWallet(address);
    const starColor = starred ? specialWalletColor(address) : '';
    const text = starred ? '★' : '☆';
    if (button.textContent !== text) button.textContent = text;
    button.classList.toggle('is-starred', starred);
    button.classList.toggle('gdh-rainbow-text', starColor === 'rainbow');
    button.style.color = starred && starColor !== 'rainbow' ? starColor : '';
    const title = (starred ? '取消特别关注' : '特别关注')
      + (normalizeWalletAddress(address) ? ' · 右键过滤 / Right-click for filters' : '');
    if (button.title !== title) button.title = title;
    if (button.getAttribute('aria-pressed') !== String(starred)) button.setAttribute('aria-pressed', String(starred));
    const accessible = label ? title + ' · ' + label : title;
    if (button.getAttribute('aria-label') !== accessible) button.setAttribute('aria-label', accessible);

    // 已关注且按钮是行内挂载时，旁边给一个当前色小色块，点开预设色浮层选色。
    let swatch = host.querySelector('.gdh-color-button');
    if (starred && !address.startsWith('fomo:') && button.classList.contains('gdh-star-button--inline')) {
      if (!swatch) {
        swatch = document.createElement('button');
        swatch.type = 'button';
        swatch.className = 'gdh-color-button';
        swatch.addEventListener('pointerdown', (event) => event.stopPropagation());
        swatch.addEventListener('click', (event) => {
          event.preventDefault();
          event.stopPropagation();
          openColorPalette(
            swatch.dataset.gdhStarAddr || '',
            swatch.getBoundingClientRect(),
          );
        });
      }
      if (button.nextElementSibling !== swatch) button.after(swatch);
      if (swatch.dataset.gdhStarAddr !== address) swatch.dataset.gdhStarAddr = address;
      applySwatchColor(swatch, specialWalletColor(address));
      if (!swatch.title) swatch.title = '选择高亮颜色 / 置顶';
    } else {
      swatch?.remove();
    }
    return button;
  }

  function applySwatchColor(el, color) {
    if (color === 'rainbow') {
      el.style.background = 'conic-gradient(#ef5350, #f5b83d, #43c07a, #4c9ffe, #b48ae0, #ed6ba4, #ef5350)';
    } else {
      el.style.background = color;
    }
  }

  function applySpecialState(host, address, ruleColor) {
    if (ruleColor || isSpecialWallet(address)) {
      const color = ruleColor || specialWalletColor(address);
      if (host.dataset.gdhSpecial !== '1') host.dataset.gdhSpecial = '1';
      if (color === 'rainbow') {
        if (host.dataset.gdhSpRainbow !== '1') host.dataset.gdhSpRainbow = '1';
        host.style.removeProperty('--gdh-sp-bg');
        host.style.removeProperty('--gdh-sp-border');
      } else {
        delete host.dataset.gdhSpRainbow;
        host.style.setProperty('--gdh-sp-bg', hexToRgba(color, 0.1));
        host.style.setProperty('--gdh-sp-border', color);
      }
    } else {
      delete host.dataset.gdhSpecial;
      delete host.dataset.gdhSpRainbow;
      host.style.removeProperty('--gdh-sp-bg');
      host.style.removeProperty('--gdh-sp-border');
    }
  }

  function findWalletTableRow(link) {
    let row = link;
    for (let depth = 0; depth < 8 && row.parentElement; depth += 1) {
      row = row.parentElement;
      if (row.matches?.(WALLET_TABLE_SELECTOR)) return null;
      const cls = String(row.className || '');
      if (cls.includes('h-[44px]') || cls.includes('h-[64')) return row;
      const rect = row.getBoundingClientRect();
      if (rect.width > 200 && rect.height >= 36 && rect.height <= 130) return row;
    }
    return null;
  }

  function syncTrackerStar(card, address, label) {
    if (!address) {
      if (card.dataset.gdhStarHost !== '1') return;
      card.querySelectorAll('.gdh-star-button,.gdh-color-button').forEach(button => button.remove());
      delete card.dataset.gdhStarHost;
      applySpecialState(card, '');
      return;
    }
    if (card.dataset.gdhStarHost !== '1') card.dataset.gdhStarHost = '1';
    const color = card.classList.contains('gdh-fomofeed') ? null : activeWalletRules.get(address)?.color;
    applySpecialState(card, address, color);
    const link = card.classList.contains('gdh-fomofeed') ? card.querySelector('.gdh-fomofeed__name') : rowWalletLink(card);
    const anchor = link || card.querySelector(TRACKER_MAKER_CELL) || findCardActionContainer(card);
    const after = !!link || anchor?.matches('a,button');
    ensureStarButton(card, address, label, anchor, after ? 'after' : 'append');
  }

  function syncFeedStar(card) {
    const wallet = normalizeWalletAddress(card.dataset.gdhStrategyWallet);
    const ev = card.gdhRenderedEvent;
    const handle = ev?.source === 'fomo' ? String(ev.handle || '').trim().replace(/^@/, '').toLowerCase() : '';
    const identity = wallet || (/^[a-z0-9_.-]{1,64}$/.test(handle) ? 'fomo:' + handle : '');
    syncTrackerStar(card, settings.enableSpecialWallet === false ? '' : identity, card.dataset.gdhStrategyNick || handle);
  }

  function trackerTokenBlocked(card) {
    const d = card.dataset;
    if (!isTokenBlocked(d.gdhTrackAddr,d.gdhTrackChain)) return false;
    return settings.enableSpecialWallet !== false || getBlockedTokens().some(item => item.allWallets
      && item.chain === d.gdhTrackChain && item.address === trackingFeedNormalizedAddress(d.gdhTrackAddr));
  }

  function scanSpecialWallets() {
    scanWalletFollowSettings();
    trackerCards().forEach(card => {
      syncWalletTokenMenu(card);
      if (!card.closest('[data-gdh-native-recycler="1"]')) {
        const blocked = trackerTokenBlocked(card);
        markBlockedHosts(card, blocked || mutedTrackerCard(card));
      }
    });
    if (settings.enableSpecialWallet === false) {
      scanPinnedPush();
      closeColorPalette();
      if (getBlockedTokens().some(item => item.allWallets)) ensureSpecialManageUI();
      else {
        specialManageOpen = false;
        document.querySelectorAll('.gdh-sp-manage-button, .gdh-sp-manage-modal').forEach(node => node.remove());
      }
      document
        .querySelectorAll('.gdh-star-button, .gdh-color-button, .gdh-pin-strip, .gdh-addw-row')
        .forEach((node) => node.remove());
      document.querySelectorAll('[data-gdh-special="1"]').forEach((node) => {
        delete node.dataset.gdhSpecial;
        delete node.dataset.gdhSpRainbow;
        node.style.removeProperty('--gdh-sp-bg');
        node.style.removeProperty('--gdh-sp-border');
      });
      document.querySelectorAll('[data-gdh-star-host="1"]').forEach((node) => {
        delete node.dataset.gdhStarHost;
      });
      return;
    }

    // 追踪事件卡：卡片即 <a>，钱包地址取内部 /address/ 链接。
    trackerCards().forEach((card) => {
      const address = extractRowWalletAddress(card);
      syncTrackerStar(card, address, extractRowWalletLabel(card));
      if (!address) return;
      const tokenAddr = card.dataset.gdhTrackAddr || '';
      if (tokenAddr) {
        ensureTokenBlockButton(card, tokenAddr, card.dataset.gdhTrackSymbol || '');
        if (card.dataset.gdhTokenBlocked && card.closest('[data-gdh-native-recycler="1"]')) markBlockedHosts(card, false);
      }
    });

    // 钱包列表行：从地址链接爬到行容器。
    walletTableScopes().forEach((table) => {
      table.querySelectorAll('a[href*="/address/"]').forEach((link) => {
        if (link.closest('[data-gdh-track-maker], [data-sentry-component="TrackingBody"], .gdh-fomofeed')) return;
        const row = findWalletTableRow(link);
        if (!(row instanceof HTMLElement)) return;
        const address = extractRowWalletAddress(row);
        if (!address) return;
        if (row.dataset.gdhStarHost !== '1') row.dataset.gdhStarHost = '1';
        applySpecialState(row, address);
        ensureStarButton(row, address, extractRowWalletLabel(row), link, 'after');
      });
    });

    ensureAddressPageStar();
    ensureAddWalletStarRow();
    ensureSpecialManageUI();
    scanPinnedPush();
  }

  // ---- 地址页（添加/关注钱包处）同步打星 ----
  function ensureAddressPageStar() {
    const pageAddress = walletAddressFromHref(location.pathname);
    const follow = document.querySelector('[data-sentry-component="UserFollow"]');
    const existing = document.querySelector('.gdh-star-button--address');
    if (!pageAddress || !(follow instanceof HTMLElement) || !follow.parentElement || follow.dataset.gdhFollowAddress) {
      existing?.remove();
      document.querySelector('.gdh-color-button--address')?.remove();
      return;
    }
    const address = pageAddress;
    const host = follow.parentElement;
    if (host.dataset.gdhStarHost !== '1') host.dataset.gdhStarHost = '1';
    const label = String(document.title || '').split(' ')[0].trim().slice(0, 32);
    const button = ensureStarButton(host, address, label, follow, 'after');
    if (button) {
      button.classList.add('gdh-star-button--address');
      const swatch = host.querySelector('.gdh-color-button');
      swatch?.classList.add('gdh-color-button--address');
    }
  }

  // ---- GMGN「添加钱包」弹窗内联特别关注设置 ----
  // 用 placeholder / 按钮文案定位，不依赖 GMGN 的类名与组件标记（改版更抗造）。
  const ADDR_PLACEHOLDER_RE = /钱包地址|wallet\s*address/i;
  const NAME_PLACEHOLDER_RE = /钱包名称|wallet\s*name|备注/i;
  const ADD_SUBMIT_RE = /^(添加钱包|add\s*wallet)$/i;

  function findAddWalletDialog() {
    const addrInput = [...document.querySelectorAll('input')].find((el) => (
      ADDR_PLACEHOLDER_RE.test(el.getAttribute('placeholder') || '')
      && el.getClientRects().length > 0
    ));
    if (!addrInput) return null;
    let node = addrInput.parentElement;
    for (let depth = 0; node && depth < 10; depth += 1) {
      const submit = [...node.querySelectorAll('button, div[role="button"]')].find((el) => (
        ADD_SUBMIT_RE.test((el.textContent || '').trim())
      ));
      if (submit) {
        const nameInput = [...node.querySelectorAll('input')].find((el) => (
          el !== addrInput && NAME_PLACEHOLDER_RE.test(el.getAttribute('placeholder') || '')
        ));
        return { dialog: node, addrInput, nameInput: nameInput || null, submit };
      }
      node = node.parentElement;
    }
    return null;
  }

  function readAddWalletPref() {
    const p = settings.addWalletStarPref;
    return {
      on: p?.on === true,
      color: normalizeSpecialColor(p?.color),
      pin: p?.pin === true,
    };
  }

  function saveAddWalletPref(pref) {
    settings.addWalletStarPref = pref;
    try {
      chrome.storage.local.set({ addWalletStarPref: pref });
    } catch {
      // context invalidated
    }
  }

  /**
   * 跨链关注钱包：直接打 GMGN 自己的 follow 接口（它带 chain 字段，
   * 本来就支持给别的链加），省掉"先切链再粘地址"。
   * 参数与登录态对齐页面自身请求，否则被 Cloudflare 挡。
   */
  async function followWalletOnChain(chain, address, name) {
    const apiQuery = gmgnApiQuery();
    if (!apiQuery) return { ok: false, reason: '页面参数未就绪，稍后再试' };
    // 这个接口只认 Bearer 令牌，光带 cookie 会 401（code 40101611 empty token）。
    // 令牌就是 GMGN 自己放在本站 localStorage 里的那一份，只在本机、只发回 gmgn.ai。
    const token = gmgnAccessToken();
    if (!token) return { ok: false, reason: '未登录 GMGN，请先登录' };
    try {
      const res = await fetch(`https://gmgn.ai/api/v1/follow/follow_wallet?${apiQuery}`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        // 字段名取自 GMGN 自己的分包：wallet_addresses 是数组，
        // remark_addresses 是 [地址, 备注, emoji] 三元组数组。
        // 之前发的 {chain,address,name} 全是猜的，服务端直接回
        // 「FollowWalletsRequest.WalletAddresses required」。
        body: JSON.stringify({
          chain,
          wallet_addresses: [address],
          remark_addresses: name ? [[address, String(name).slice(0, 32), '']] : [],
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) return { ok: false, reason: `HTTP ${res.status}` };
      if (body && body.code !== undefined && body.code !== 0) {
        return { ok: false, reason: String(body.msg || body.message || `code ${body.code}`).slice(0, 40) };
      }
      return { ok: true };
    } catch (error) {
      return { ok: false, reason: String(error?.message || '网络错误').slice(0, 40) };
    }
  }

  /** 按地址格式判断它属于哪条链：EVM(0x40hex) / Solana(base58 32~44)。认不出返回空。 */
  function detectAddressChain(value) {
    const v = String(value || '').trim();
    if (/^0x[a-fA-F0-9]{40}$/.test(v)) return 'evm';
    if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(v)) return 'sol';
    return '';
  }

  function ensureAddWalletStarRow() {
    const ctx = findAddWalletDialog();
    if (!ctx) return;
    if (settings.enableSpecialWallet === false) {
      ctx.dialog.querySelector(':scope .gdh-addw-row')?.remove();
      return;
    }
    let row = ctx.dialog.querySelector(':scope .gdh-addw-row');
    if (row) return;

    const pref = readAddWalletPref();
    row = document.createElement('div');
    row.className = 'gdh-addw-row';
    row.addEventListener('pointerdown', (event) => event.stopPropagation());

    const toggle = document.createElement('label');
    toggle.className = 'gdh-addw-toggle';
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = pref.on;
    const star = document.createElement('span');
    star.className = 'gdh-addw-star';
    star.textContent = '★';
    const text = document.createElement('span');
    text.textContent = '同时特别关注';
    toggle.append(box, star, text);
    row.appendChild(toggle);

    const opts = document.createElement('div');
    opts.className = 'gdh-addw-opts';
    const dots = document.createElement('div');
    dots.className = 'gdh-addw-dots';
    let chosen = pref.color;
    const renderDots = () => {
      [...dots.querySelectorAll('.gdh-addw-dot')].forEach((d) => {
        d.classList.toggle('is-current', d.dataset.color === chosen);
      });
      star.style.color = chosen === 'rainbow' ? '' : chosen;
      star.classList.toggle('gdh-rainbow-text', chosen === 'rainbow');
    };
    [...SPECIAL_COLOR_PALETTE, 'rainbow'].forEach((color) => {
      const dot = document.createElement('button');
      dot.type = 'button';
      dot.className = 'gdh-addw-dot';
      dot.dataset.color = color;
      applySwatchColor(dot, color);
      dot.title = color === 'rainbow' ? '炫彩' : color;
      dot.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        chosen = color;
        renderDots();
      });
      dots.appendChild(dot);
    });
    const custom = document.createElement('input');
    custom.type = 'color';
    custom.className = 'gdh-addw-custom';
    custom.value = chosen === 'rainbow' ? SPECIAL_COLOR_PALETTE[0] : chosen;
    custom.title = '自定义颜色';
    custom.addEventListener('input', () => {
      chosen = custom.value;
      renderDots();
    });
    dots.appendChild(custom);
    opts.appendChild(dots);

    const pinLabel = document.createElement('label');
    pinLabel.className = 'gdh-addw-pin';
    const pinBox = document.createElement('input');
    pinBox.type = 'checkbox';
    pinBox.checked = pref.pin;
    const pinText = document.createElement('span');
    pinText.textContent = '📌 推送置顶';
    pinLabel.append(pinBox, pinText);
    opts.appendChild(pinLabel);
    row.appendChild(opts);

    const syncEnabled = () => {
      row.classList.toggle('is-on', box.checked);
      opts.querySelectorAll('button, input').forEach((el) => { el.disabled = !box.checked; });
    };
    box.addEventListener('change', syncEnabled);
    syncEnabled();
    renderDots();

    // 跨链添加：GMGN 的添加钱包只往当前链加，粘 Solana 地址到 EVM 页面会失败。
    // 这里按地址格式认出目标链，不匹配就给一条提示 + 一键切到那条链的钱包页。
    const hint = document.createElement('div');
    hint.className = 'gdh-addw-cross';
    row.appendChild(hint);

    const syncCrossChain = () => {
      const value = String(ctx.addrInput.value || '').trim();
      const target = detectAddressChain(value);
      const current = currentChain() || currentChainSlug();
      // 只有 EVM ↔ Solana 这种真正不兼容的组合才提示。
      // EVM 地址在任意 EVM 链页面(bsc/eth/base/robinhood…)都通用，不该报。
      const currentIsSol = current === 'sol';
      const mismatch = target === 'sol' ? !currentIsSol : currentIsSol;
      if (!value || !target || !current || !mismatch) {
        hint.replaceChildren();
        hint.classList.remove('is-on');
        return;
      }
      hint.classList.add('is-on');
      const targetChain = target === 'sol' ? 'sol' : 'bsc';
      const label = target === 'sol' ? 'Solana' : 'EVM';
      const tip = document.createElement('span');
      tip.textContent = `${label} 地址（当前 ${current.toUpperCase()} 页）`;
      const go = document.createElement('button');
      go.type = 'button';
      go.className = 'gdh-addw-cross__go';
      go.textContent = `直接加到 ${targetChain.toUpperCase()}`;
      go.addEventListener('click', async (event) => {
        event.preventDefault();
        event.stopPropagation();
        go.disabled = true;
        go.textContent = '添加中…';
        const name = String(ctx.nameInput?.value || '').trim();
        const res = await followWalletOnChain(targetChain, value, name);
        if (res.ok) {
          go.textContent = '已添加 ✓';
          // 顺带按弹窗里的设置登记特别关注，和同链添加行为一致
          if (box.checked) addSpecialWallet(value, name, chosen, pinBox.checked);
          window.setTimeout(() => { syncCrossChain(); }, 1500);
        } else {
          go.disabled = false;
          go.textContent = '重试';
          tip.textContent = `添加失败：${res.reason || '未知错误'}`;
        }
      });
      hint.replaceChildren(tip, go);
    };
    ctx.addrInput.addEventListener('input', syncCrossChain);
    ctx.addrInput.addEventListener('paste', () => setTimeout(syncCrossChain, 0));
    syncCrossChain();

    // 提交时把地址+备注登记为特别关注（捕获阶段先于 GMGN 关闭弹窗）。
    ctx.submit.addEventListener('click', () => {
      if (!box.checked) {
        saveAddWalletPref({ on: false, color: chosen, pin: pinBox.checked });
        return;
      }
      const address = String(ctx.addrInput.value || '').trim();
      const label = String(ctx.nameInput?.value || '').trim();
      saveAddWalletPref({ on: true, color: chosen, pin: pinBox.checked });
      if (!addSpecialWallet(address, label, chosen, pinBox.checked)) {
        // 已在名单里就只更新颜色/置顶
        const normalized = normalizeAddress(address);
        if (specialWalletMap.has(normalized)) {
          setSpecialWalletColor(normalized, chosen);
          setSpecialWalletPin(normalized, pinBox.checked);
        }
      }
    }, true);

    ctx.submit.parentElement?.insertBefore(row, ctx.submit);
  }

  // ---- 特别关注管理面板（钱包追踪面板头部入口）----
  let specialManageOpen = false;

  function specialEntries() {
    return [...specialWalletMap.entries()].map(([address, meta]) => ({ address, ...meta }));
  }

  function ensureSpecialManageUI() {
    const panel = document.querySelector('[data-sentry-component="WalletTrack"]');
    const header = panel?.querySelector('[data-sentry-component="TrackingHeader"]');
    if (!(header instanceof HTMLElement) || !(panel instanceof HTMLElement)) {
      if (specialManageOpen) specialManageOpen = false;
      document.querySelector('.gdh-sp-manage-modal')?.remove();
      return;
    }
    let button = header.querySelector(':scope .gdh-sp-manage-button');
    if (!button) {
      button = document.createElement('button');
      button.type = 'button';
      button.className = 'gdh-sp-manage-button';
      button.title = '特别关注 / 策略追踪';
      button.addEventListener('pointerdown', (event) => event.stopPropagation());
      button.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        specialManageOpen = !specialManageOpen;
        scheduleScan();
      });
      header.appendChild(button);
    }
    const onlyBlocks = settings.enableSpecialWallet === false;
    const text = onlyBlocks ? '🚫' : `★${specialWalletMap.size}`;
    button.title = onlyBlocks ? '追踪里屏蔽的币' : '特别关注 / 策略追踪';
    if (button.textContent !== text) button.textContent = text;
    button.classList.toggle('is-active', specialManageOpen);
    ensureSpecialManageModal(panel);
  }

  function ensureSpecialManageModal(panel) {
    let modal = panel.querySelector(':scope > .gdh-sp-manage-modal');
    if (!specialManageOpen) {
      modal?.remove();
      return;
    }
    panel.classList.add('gdh-callout-panel-host');
    const onlyBlocks = settings.enableSpecialWallet === false;
    if (modal && modal.classList.contains('gdh-blocks-only') !== onlyBlocks) { modal.remove(); modal = null; }
    if (!modal) {
      modal = document.createElement('section');
      modal.className = 'gdh-sp-manage-modal';
      modal.classList.toggle('gdh-blocks-only',onlyBlocks);
      modal.addEventListener('pointerdown', (event) => event.stopPropagation());

      const head = document.createElement('div');
      head.className = 'gdh-sp-manage__head';
      const title = document.createElement('strong');
      title.className = 'gdh-sp-manage__title';
      title.textContent = '特别关注 / 屏蔽的币';
      const close = document.createElement('button');
      close.type = 'button';
      close.className = 'gdh-sp-manage__close';
      close.textContent = '×';
      close.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        specialManageOpen = false;
        modal.remove();
        scheduleScan();
      });
      head.append(title, close);

      const addRow = document.createElement('div');
      addRow.className = 'gdh-sp-manage__add';
      const addrInput = document.createElement('input');
      addrInput.className = 'gdh-sp-manage__input gdh-sp-manage__input--addr';
      addrInput.placeholder = '0x 钱包地址';
      addrInput.spellcheck = false;
      const labelInput = document.createElement('input');
      labelInput.className = 'gdh-sp-manage__input gdh-sp-manage__input--label';
      labelInput.placeholder = '备注(可选)';
      const addButton = document.createElement('button');
      addButton.type = 'button';
      addButton.className = 'gdh-sp-manage__addbtn';
      addButton.textContent = '添加';
      addButton.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (addSpecialWallet(addrInput.value, labelInput.value)) {
          addrInput.value = '';
          labelInput.value = '';
        } else {
          addrInput.classList.add('is-error');
          window.setTimeout(() => addrInput.classList.remove('is-error'), 900);
        }
      });
      addRow.append(addrInput, labelInput, addButton);

      const list = document.createElement('div');
      list.className = 'gdh-sp-manage__list';
      const blocked = document.createElement('div');
      blocked.className = 'gdh-sp-manage__blocked';
      if (onlyBlocks) { title.textContent = '追踪里屏蔽的币'; modal.append(head,blocked); }
      else modal.append(head, addRow, list, blocked);
      panel.appendChild(modal);
    }

    // 挂在面板头部下方
    try {
      const headerRect = panel
        .querySelector('[data-sentry-component="TrackingHeader"]')
        .getBoundingClientRect();
      const panelRect = panel.getBoundingClientRect();
      modal.style.top = `${Math.max(30, Math.round(headerRect.bottom - panelRect.top) + 4)}px`;
    } catch {
      modal.style.top = '34px';
    }
    if (onlyBlocks) return renderBlockedTokenList(modal);
    globalThis.GdhBuyStrategies?.mountManager(modal, settings.priorityBuyStrategies, settings.specialWallets);
    renderSpecialManageList(modal);
    renderBlockedTokenList(modal);
  }

  /** 管理面板里的「屏蔽的币」一栏：看得到、点一下就能恢复。 */
  function renderBlockedTokenList(modal) {
    const box = modal.querySelector('.gdh-sp-manage__blocked');
    if (!box) return;
    // 没变就别重建：扫描每秒至少跑一次，无条件重建会把「恢复」按钮反复销毁重建，
    // 真实鼠标点击要求 mousedown 与 mouseup 落在同一元素上，中间一重建 click 就不会产生。
    const key = JSON.stringify(getBlockedTokens().map((x) => `${x.chain || x.nativeChain || ''}|${x.address}|${x.symbol || ''}`));
    if (box.dataset.gdhBlockedKey === key) return;
    box.dataset.gdhBlockedKey = key;
    box.replaceChildren();

    const head = document.createElement('div');
    head.className = 'gdh-sp-manage__subhead';
    const list = getBlockedTokens();
    head.textContent = `追踪里屏蔽的币（${list.length}）`;
    box.appendChild(head);

    if (!list.length) {
      const empty = document.createElement('div');
      empty.className = 'gdh-sp-manage__empty';
      empty.textContent = '还没有屏蔽任何币。可用追踪卡「⋯ → 全局屏蔽这个币」或长按 🚫。';
      box.appendChild(empty);
      return;
    }

    for (const item of list) {
      const row = document.createElement('div');
      row.className = 'gdh-sp-manage__brow';
      const name = document.createElement('span');
      name.className = 'gdh-sp-manage__bname';
      name.textContent = item.symbol || '(未知币名)';
      const addr = document.createElement('span');
      addr.className = 'gdh-sp-manage__baddr';
      addr.textContent = `${item.address.slice(0, 6)}…${item.address.slice(-4)}`;
      addr.title = `${item.chain || item.nativeChain || '旧版记录'} · ${item.address}`;
      const undo = document.createElement('button');
      undo.type = 'button';
      undo.className = 'gdh-sp-manage__undo';
      undo.textContent = '恢复';
      undo.addEventListener('click', async (event) => {
        event.preventDefault();
        event.stopPropagation();
        undo.disabled = true;
        undo.textContent = '处理中…';
        try {
          await toggleBlockedToken(item.address, item.symbol, item.chain || item.nativeChain || '');
        } finally {
          delete box.dataset.gdhBlockedKey;
          renderBlockedTokenList(modal);
        }
      });
      row.append(name, addr, undo);
      box.appendChild(row);
    }
  }

  function renderSpecialManageList(modal) {
    const entries = specialEntries();
    const key = JSON.stringify(entries);
    if (modal.dataset.gdhSpKey === key) return;
    modal.dataset.gdhSpKey = key;
    const title = modal.querySelector('.gdh-sp-manage__title');
    if (title) title.textContent = `特别关注管理 · ${entries.length}`;
    const list = modal.querySelector('.gdh-sp-manage__list');
    list.replaceChildren();
    if (!entries.length) {
      const empty = document.createElement('div');
      empty.className = 'gdh-sp-manage__empty';
      empty.textContent = '还没有特别关注的钱包';
      list.appendChild(empty);
      return;
    }
    for (const entry of entries) {
      const row = document.createElement('div');
      row.className = 'gdh-sp-manage__row';

      const swatch = document.createElement('button');
      swatch.type = 'button';
      swatch.className = 'gdh-sp-manage__swatch';
      applySwatchColor(swatch, entry.color);
      swatch.title = '选择高亮颜色 / 置顶';
      swatch.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        openColorPalette(entry.address, swatch.getBoundingClientRect());
      });

      const pin = document.createElement('button');
      pin.type = 'button';
      pin.className = 'gdh-sp-manage__pin';
      pin.textContent = '📌';
      pin.classList.toggle('is-on', entry.pin);
      pin.title = entry.pin ? '已置顶：新推送置顶 10 秒' : '未置顶';
      pin.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        setSpecialWalletPin(entry.address, !entry.pin);
      });

      const name = document.createElement('span');
      name.className = 'gdh-sp-manage__name';
      name.textContent = entry.label || '(无备注)';
      const addr = document.createElement('span');
      addr.className = 'gdh-sp-manage__addr';
      addr.textContent = `${entry.address.slice(0, 6)}…${entry.address.slice(-4)}`;

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'gdh-sp-manage__remove';
      remove.textContent = '移除';
      remove.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        toggleSpecialWallet(entry.address, entry.label);
      });

      if (entry.address.startsWith('fomo:')) {
        addr.textContent = 'FOMO @' + entry.address.slice(5);
        swatch.disabled = pin.disabled = true;
        swatch.title = pin.title = 'FOMO 账号仅支持特别关注高亮';
        pin.textContent = '';
      }
      row.append(swatch, pin, name, addr, remove);
      list.appendChild(row);
    }
  }

  // ---- 置顶推送：特别关注(置顶)钱包的新事件卡置顶显示 10 秒 ----
  const SPECIAL_PIN_MS = 10000;
  const SPECIAL_PIN_MAX = 3;
  const SPECIAL_PIN_SEEN_MAX = 400;
  const specialPinSeen = new Set();
  let specialPinBaselineDone = false;
  let specialPinStrip = null;
  const priorityPush = globalThis.GdhPriorityPush?.create((href) => gdhSpaNavigate(href), {
    view: () => ({ table: isTrackerTableMode(), columns: fomoFeedTableLayout }),
  });

  function hasPinnedWallets() {
    for (const meta of specialWalletMap.values()) if (meta.pin) return true;
    return false;
  }

  function trackerCardSignature(card, address) {
    // 动作文案里混有“43s/44s”相对时间，金额也可能异步补全；拿它们做签名会把
    // 同一笔成交反复识别成新推送。优先使用链上交易哈希；缺哈希时只组合 bridge
    // 从原始成交记录读取的绝对字段。稳定字段尚未就绪就等下一轮，不用动态 DOM 猜。
    const tx = String(card.dataset?.gdhTrackTx || '').trim().slice(0, 180);
    const token = String(card.dataset?.gdhTrackAddr || '').trim().slice(0, 64);
    const side = String(card.dataset?.gdhTrackSide || '').trim().toLowerCase().slice(0, 12);
    if (tx) {
      const base = `${address}|tx:${tx}`;
      const chain = String(card.dataset?.gdhTrackChain || '').trim().toLowerCase();
      const asset = /^0x/i.test(token) ? token.toLowerCase() : token;
      return asset && side ? `${base}|leg:${chain}:${asset}:${side}` : base;
    }
    const ts = Number(card.dataset?.gdhTrackTs);
    if (!token || (side !== 'buy' && side !== 'sell') || !Number.isFinite(ts) || ts <= 0) return '';
    return `${address}|${token}|${side}|${Math.round(ts)}`;
  }

  function rememberPinSeen(sig) {
    specialPinSeen.add(sig);
    if (specialPinSeen.size > SPECIAL_PIN_SEEN_MAX) {
      const iterator = specialPinSeen.values();
      for (let extra = specialPinSeen.size - SPECIAL_PIN_SEEN_MAX; extra > 0; extra -= 1) {
        specialPinSeen.delete(iterator.next().value);
      }
    }
  }

  function ensurePinStrip(panel) {
    if (specialPinStrip && specialPinStrip.isConnected) return specialPinStrip;
    specialPinStrip = document.createElement('div');
    specialPinStrip.className = 'gdh-pin-strip';
    panel.classList.add('gdh-callout-panel-host');
    panel.appendChild(specialPinStrip);
    return specialPinStrip;
  }

  function pinTrackerCard(card, panel) {
    const strip = ensurePinStrip(panel);
    try {
      const body = panel.querySelector('[data-sentry-component="TrackingBody"]');
      const panelRect = panel.getBoundingClientRect();
      const bodyRect = (body || panel).getBoundingClientRect();
      strip.style.top = `${Math.max(0, Math.round(bodyRect.top - panelRect.top))}px`;
    } catch {
      strip.style.top = '60px';
    }
    while (strip.children.length >= SPECIAL_PIN_MAX) strip.lastElementChild.remove();

    const item = document.createElement('div');
    item.className = 'gdh-pin-item';
    const clone = card.cloneNode(true);
    clone.removeAttribute('id');
    clone.querySelectorAll('.gdh-star-button, .gdh-color-button, .gdh-pair-trigger').forEach((n) => n.remove());
    const badge = document.createElement('span');
    badge.className = 'gdh-pin-item__badge';
    badge.textContent = '📌';
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'gdh-pin-item__close';
    close.textContent = '×';
    item.append(badge, clone, close);

    const href = card.getAttribute('href') || '';
    const dismiss = () => {
      item.remove();
      if (specialPinStrip && !specialPinStrip.children.length) {
        specialPinStrip.remove();
        specialPinStrip = null;
      }
    };
    close.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      dismiss();
    });
    item.addEventListener('click', () => {
      dismiss();
      if (card.isConnected) card.click();
      else if (href) gdhSpaNavigate(href);
    });
    strip.prepend(item);
    window.setTimeout(dismiss, SPECIAL_PIN_MS);
  }

  function scanPinnedPush() {
    const panel = document.querySelector('[data-sentry-component="WalletTrack"]');
    const body = panel?.querySelector('[data-sentry-component="TrackingBody"]');
    const pinWallets = settings.enableSpecialWallet === false ? new Map() : specialWalletMap;
    if (panel && ([...pinWallets.values()].some((meta) => meta.persistentPin) || globalThis.GdhBuyStrategies?.enabled(settings.priorityBuyStrategies))) panel.classList.add('gdh-callout-panel-host');
    priorityPush?.setContext(panel, panel ? (body || panel).getBoundingClientRect().top - panel.getBoundingClientRect().top : 0, pinWallets, settings.priorityBuyStrategies);
    if (!(panel instanceof HTMLElement)) return;
    const cards = trackerCards().filter((card) => panel.contains(card) && !card.closest('.gdh-pin-strip, .gdh-priority-push')
      && !mutedTrackerCard(card) && !trackerTokenBlocked(card));
    if (globalThis.GdhBuyStrategies?.enabled(settings.priorityBuyStrategies)) priorityPush?.scanBuys?.([...cards, ...panel.querySelectorAll('.gdh-fomofeed')]);
    if (settings.enableSpecialWallet === false) return;
    if (!cards.length) return;

    if (!specialPinBaselineDone) {
      cards.forEach((card) => {
        const address = extractRowWalletAddress(card);
        const sig = address ? trackerCardSignature(card, address) : '';
        if (sig) rememberPinSeen(sig);
      });
      specialPinBaselineDone = true;
      return;
    }

    const pinnedActive = hasPinnedWallets();
    cards.forEach((card) => {
      const address = extractRowWalletAddress(card);
      if (!address) return;
      const sig = trackerCardSignature(card, address);
      if (!sig) return;
      if (specialPinSeen.has(sig)) return;
      rememberPinSeen(sig);
      const meta = specialWalletMap.get(address);
      const at = Number(card.dataset.gdhTrackTs);
      const rule = at >= walletRulesSince && Math.abs(Date.now() - at) < 30000
        ? activeWalletRules.get(address) : null;
      if (rule?.sound) playFeedSound(rule.sound);
      if (meta?.persistentPin === true) {
        // 卡片显示的币名和去重签名都取自 data-gdh-track-*（bridge 从这笔成交记录读出的
        // 同一份快照），而 href 以前取自 DOM 上的链接。追踪流的行会被虚拟列表回收复用，
        // React 改 href 和 bridge 改 data-* 是两条独立的更新路径，中间那一瞬捕获下来就是
        // 「卡片显示 A 币、点进去却是 B 币」。所以链接也改成从同一份快照拼，缺字段才退回 DOM。
        const domHref = card.getAttribute('href') || card.querySelector('a[href*="/token/"]')?.getAttribute('href') || '';
        const trackChain = String(card.dataset.gdhTrackChain || '').trim();
        const trackAddr = String(card.dataset.gdhTrackAddr || '').trim();
        const href = trackChain && trackAddr ? `/${trackChain}/token/${trackAddr}` : domHref;
        const chain = trackChain || domHref.split('/')[1] || '';
        priorityPush?.capture(`${chain}|${sig}`, { wallet: address, href,
          name: meta.label || extractRowWalletLabel(card), detail: globalThis.GdhPriorityPush.snapshot(card), visual: globalThis.GdhPriorityPush.describe(card) });
      } else if ((pinnedActive && meta?.pin === true) || rule?.pin) {
        pinTrackerCard(card, panel);
      }
    });
  }

  // ---- 隐藏 frontrun 插件的"闪电交易"按钮 ----
  // 0.15.1：实测按钮宿主是插进 GMGN DOM 的 portal 元素
  // `[data-frontrun-portal="instant-trade"]`（含 tooltip 变体），不是 frontrun-csui。
  // 注意不能碰它的 "cta" portal（战壕行内快速买入按钮）。
  const FRONTRUN_LIGHTNING_SELECTOR =
    '[data-frontrun-portal="instant-trade"], [data-frontrun-portal="instant-trade-tooltip"]';
  // frontrun 在按钮 shadow 里放了 `:host{display:...!important}` 防隐藏加固
  // （shadow 内 important 压过外部 inline important，display:none 无效）；
  // 它没防 visibility 和尺寸——用这组属性把元素视觉+占位全部收干净。
  const FRONTRUN_HIDE_PROPS = [
    ['display', 'none'],
    ['visibility', 'hidden'],
    ['width', '0px'],
    ['height', '0px'],
    ['min-width', '0px'],
    ['min-height', '0px'],
    ['margin', '0px'],
    ['padding', '0px'],
    ['overflow', 'hidden'],
    ['pointer-events', 'none'],
  ];

  const frontrunHiddenState = new WeakMap();

  function hideFrontrunHost(host) {
    if (!frontrunHiddenState.has(host)) {
      const original = FRONTRUN_HIDE_PROPS.map(([prop]) => [prop, host.style.getPropertyValue(prop), host.style.getPropertyPriority(prop)]);
      const observer = new MutationObserver(() => {
        if (settings.hideLightningTrade === true && host.isConnected) hideFrontrunHost(host);
      });
      frontrunHiddenState.set(host, { original, observer });
      observer.observe(host, { attributes: true, attributeFilter: ['style'] });
    }
    if (host.dataset.gdhHiddenLightning !== '1') host.dataset.gdhHiddenLightning = '1';
    FRONTRUN_HIDE_PROPS.forEach(([prop, value]) => {
      if (host.style.getPropertyValue(prop) !== value || host.style.getPropertyPriority(prop) !== 'important') {
        host.style.setProperty(prop, value, 'important');
      }
    });
  }

  function restoreFrontrunHost(host) {
    const state = frontrunHiddenState.get(host);
    state?.observer.disconnect();
    if (state) state.original.forEach(([prop, value, priority]) => {
      if (value) host.style.setProperty(prop, value, priority); else host.style.removeProperty(prop);
    });
    else FRONTRUN_HIDE_PROPS.forEach(([prop]) => host.style.removeProperty(prop));
    frontrunHiddenState.delete(host);
    delete host.dataset.gdhHiddenLightning;
  }

  // ---- 价格/市值提醒醒目化 ----
  // GMGN 的提醒（价格/市值到价）触发时只弹一条很窄的小 toast（RemindToast.tsx），
  // 极易错过。这里把它接管成画面正中的大卡片，涨绿跌红、带辉光与脉冲。
  const REMIND_TOAST_SELECTOR = '[data-sentry-component="RemindToast"]';
  const REMIND_CARD_MS = 15000;
  const REMIND_CARD_MAX = 3;
  const NOTIFICATION_HISTORY_KEY = 'notificationHistoryV1';
  const NOTIFICATION_HISTORY_READ_AT_KEY = 'notificationHistoryReadAtV1';
  let remindContainer = null;
  let notificationHistory = [];
  let notificationHistoryReadAt = 0;
  let notificationPanelOpen = false;
  let notificationPanelEl = null;

  function recordNotificationHistory(info) {
    try {
      chrome.runtime.sendMessage({
        type: 'notification-history-add',
        payload: {
          tag: info.tagText || (info.dir === 'down' ? '跌破提醒' : '到价提醒'),
          symbol: info.symbol || '持仓代币',
          label: info.label || '',
          value: info.value || String(info.raw || '').slice(0, 40),
          bell: info.bell || '🔔',
          dir: info.dir || '',
          href: info.href || '',
        },
      }, () => void chrome.runtime.lastError);
    } catch {
      // 扩展上下文失效时，提醒卡片本身仍正常显示
    }
  }

  function ensureRemindContainer() {
    if (remindContainer && document.contains(remindContainer)) return remindContainer;
    remindContainer = document.createElement('div');
    remindContainer.className = 'gdh-remind-container';
    document.body.appendChild(remindContainer);
    return remindContainer;
  }

  function remindInfoFromToast(node) {
    const link = node.matches('a[href]')
      ? node
      : node.querySelector('a[href]') || node.closest('a[href]');
    let href = '';
    try {
      const url = new URL(link?.getAttribute('href') || '', location.origin);
      if (url.origin === location.origin && /^\/[a-z0-9]+\/token\/[a-zA-Z0-9]+\/?$/.test(url.pathname)) {
        href = url.pathname + url.search + url.hash;
      }
    } catch { /* A malformed target must not prevent the alert. */ }
    let dir = '';
    if (node.querySelector('.text-increase-100')) dir = 'up';
    else if (node.querySelector('.text-decrease-100')) dir = 'down';

    const texts = [...node.querySelectorAll('*')]
      .filter((el) => el.children.length === 0)
      .map((el) => (el.textContent || '').trim())
      .filter(Boolean);
    const labelIdx = texts.findIndex((t) => /价格|市值|\b(?:price|mc|market(?:\s+cap)?)\b/i.test(t) && t.length <= 20);
    const label = labelIdx >= 0 ? texts[labelIdx] : '';
    const value = labelIdx >= 0
      ? (texts.slice(labelIdx + 1).find((t) => /[\d$]/.test(t)) || '')
      : (texts.find((t) => /^[$≈]/.test(t)) || '');
    const symbol = texts.find((t) => t && t !== label && t !== value && t.length <= 24) || '';
    return { href, dir, label, value, symbol, raw: (node.textContent || '').replace(/\s+/g, ' ').trim() };
  }

  const remindToastState = new WeakMap();
  function restoreRemindToast(node) {
    const saved = remindToastState.get(node);
    if (saved?.display) node.style.setProperty('display', saved.display, saved.priority);
    else node.style.removeProperty('display');
    delete node.dataset.gdhRemindTaken;
    remindToastState.delete(node);
  }

  // Only graduation and holding alerts share the GMGN signal notification preferences.
  // Do not write site storage, generate synthetic trades, or replay the history list.
  const noticePositions = ['top-left', 'top-center', 'top-right', 'bottom-left', 'bottom-center', 'bottom-right'];
  const noticeSounds = new Set(['Bell','Boom','Cheer','Coins','C','H','Handgun','Kaching','Nice','Pop','Shotgun','Sonumi','Yes','Alipay','Wechat']);
  let noticeStack = null;
  let lastNoticeSound = 0;
  const noticeDisplay = {};
  const noticeDismiss = new WeakMap();
  function noticeSeconds(value) {
    return Number.isInteger(+value) && +value >= 2 && +value <= 180 ? +value : 15;
  }
  function readNoticeValue(key, size = 12000) {
    try {
      const text = localStorage.getItem(key);
      return text && text.length <= size ? JSON.parse(text) : null;
    } catch { return null; }
  }

  // Only augment the Display tab if the native heading, count and position rows
  // are present. Never write to GMGN's controls or submit its settings form.
  function syncNoticeDialog() {
    const dialogs = document.querySelectorAll('[role="dialog"],dialog[open],[data-sentry-component*="NotificationSetting"],[data-sentry-component*="ToastSetting"]');
    for (const dialog of dialogs) {
      if (!dialog.getClientRects().length) continue;
      const text = dialog.textContent;
      if (!/通知設置|通知设置|通知設定|notification settings/i.test(text) ||
          !/提示位置|通知位置|(?:toast|popup|notification) position/i.test(text)) continue;
      const fields = [...dialog.querySelectorAll('input:not(.gdh-native-duration input)')];
      let row, count;
      for (const input of fields) {
        if (!input.getClientRects().length || !['text','number','tel'].includes(input.type)) continue;
        let parent = input.parentElement;
        while (parent && parent !== dialog && parent.querySelectorAll('input').length === 1) {
          if (/显示弹窗数量|顯示彈窗數量|(?:number of|max) (?:pop.?ups|notifications|toasts)/i.test(parent.textContent)
              && parent.textContent.trim().length < 64) { row = parent; count = input; break; }
          parent = parent.parentElement;
        }
        if (row) break;
      }
      const existing = dialog.querySelector('.gdh-native-duration');
      if (!row) { existing?.remove(); continue; }
      const n = Number(count.value);
      if (Number.isInteger(n) && n > 0) noticeDisplay.count = Math.min(n, 50);
      for (const control of dialog.querySelectorAll('[role="switch"],input[type="checkbox"]')) {
        const wrap = control.closest('label') || control.parentElement;
        if (!/^(信号通知|信號通知|訊號通知|signal notifications?)$/i.test(wrap?.textContent.trim())) continue;
        const on = control.getAttribute('aria-checked') ?? control.checked;
        if (on != null) noticeDisplay.signal = String(on) === 'true';
      }
      for (const selected of dialog.querySelectorAll('[aria-pressed="true"],[aria-checked="true"],[data-state="checked"]')) {
        const pos = selected.dataset.position || selected.getAttribute('value');
        if (noticePositions.includes(pos)) noticeDisplay.position = pos;
      }
      if (existing && existing.previousElementSibling === row) {
        const field = existing.querySelector('input');
        if (field && document.activeElement !== field && !field.disabled) field.value = String(noticeSeconds(settings.alertDurationSec));
        return;
      }
      existing?.remove();
      const label = document.createElement('label');
      label.className = 'gdh-native-duration';
      const en = /notification settings/i.test(text);
      const caption = document.createElement('span');
      caption.textContent = en ? 'Alert duration' : '提醒卡片时长';
      const hint = document.createElement('small');
      hint.textContent = en ? 'Graduation & holding surge' : '毕业提醒 · 持仓暴涨';
      caption.append(hint);
      const box = document.createElement('span');
      const seconds = document.createElement('input');
      seconds.type = 'number';
      seconds.min = '2'; seconds.max = '180'; seconds.step = '1';
      seconds.value = String(noticeSeconds(settings.alertDurationSec));
      seconds.setAttribute('aria-label', en ? 'Duration in seconds' : '提醒卡片时长（秒）');
      box.append(seconds, en ? 's' : '秒');
      label.append(caption, box);
      for (const type of ['input','click','keydown']) label.addEventListener(type, e => {
        e.stopPropagation();
        if (e.key === 'Enter') { e.preventDefault(); seconds.blur(); }
      });
      seconds.addEventListener('change', async event => {
        event.stopPropagation();
        const value = seconds.valueAsNumber;
        if (noticeSeconds(value) !== value) {
          seconds.value = String(noticeSeconds(settings.alertDurationSec));
          hint.textContent = en ? 'Enter 2–180 seconds' : '请输入 2–180 秒的整数';
          return;
        }
        seconds.disabled = true;
        try {
          await chrome.storage.local.set({ alertDurationSec: value });
          settings.alertDurationSec = value;
          hint.textContent = en ? 'Saved · Graduation & holding surge' : '已保存 · 毕业提醒与持仓暴涨';
        } catch {
          seconds.value = String(noticeSeconds(settings.alertDurationSec));
          hint.textContent = en ? 'Not saved' : '未保存，请重试';
        } finally { seconds.disabled = false; }
      });
      row.after(label);
      return;
    }
  }

  function noticePrefs() {
    let config = {}, countSetting, signalSetting;
    // The name of KEY_TOAST_SETTING can be versioned. Identify it by the
    // native fields. Do not iterate over the values of unrelated storage keys.
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!/(toast|notification|notice|remind)/i.test(key) ||
            /history|token|secret|wallet|auth|login|session/i.test(key)) continue;
        const data = readNoticeValue(key);
        if (/(toast|notification).*(count|limit|max|num)/i.test(key) && Number.isInteger(data)) countSetting = data;
        if (!data || typeof data !== 'object' || Array.isArray(data)) continue;
        if (typeof data.signal === 'boolean' && ('skyEye' in data || 'follow' in data)) signalSetting = data.signal;
        if (!noticePositions.includes(data.position) && !['self','blank'].includes(data.openLinkType)) continue;
        if (!config.openLinkType || data.rightClickBehavior) config = data;
      }
    } catch { /* restricted storage: use visible settings or safe defaults */ }
    const count = Number(config.limit ?? config.maxCount ?? config.count ?? config.maxVisible ??
      config.toastCount ?? config.maxToastCount ?? config.maxNum ?? config.maxToasts ?? countSetting ?? noticeDisplay.count);
    return {
      position: noticePositions.includes(config.position) ? config.position : noticeDisplay.position || 'top-center',
      count: Number.isInteger(count) && count > 0 ? Math.min(50, count) : 5,
      blank: (config.openLinkType ?? noticeDisplay.openLinkType) === 'blank',
      rightBlank: (config.rightClickBehavior ?? noticeDisplay.rightClickBehavior) === 'blank',
      signal: (config.signal ?? config.signalVisible ?? config.showSignal ?? signalSetting ?? noticeDisplay.signal) !== false,
    };
  }

  function playNoticeSound(chain) {
    if (document.hidden || Date.now() - lastNoticeSound < 900) return;
    const sounds = readNoticeValue('soundConfig', 200000);
    const cfg = sounds?.[chain] || sounds;
    if (cfg?.signalState !== true || typeof cfg.signalType !== 'string') return;
    const volume = Number(cfg.notificationVolume ?? 50);
    if (!(volume > 0 && volume <= 100)) return;
    const type = cfg.signalType;
    let src;
    if (noticeSounds.has(type)) src = '/static/sounds/' + type + '.mp3';
    else if (type.startsWith('custom_')) {
      const items = readNoticeValue('custom_sounds', 256000);
      const url = Array.isArray(items) && items.find(item => item?.id === type)?.url;
      if (typeof url !== 'string' || url.length > 4096) return;
      try {
        const dest = new URL(url, location.origin);
        if (dest.protocol !== 'https:' || !/(^|\.)gmgn\.ai$/i.test(dest.hostname) || dest.username || dest.password) return;
        src = dest.href;
      } catch { return; }
    } else return;
    lastNoticeSound = Date.now();
    try {
      const audio = new Audio(src);
      audio.volume = volume / 100;
      audio.play().catch(() => {}); // respect autoplay, never replay on a later click
    } catch { /* muted or no audio device */ }
  }

  function goNotice(href, event) {
    if (!/^\/[a-z0-9]+\/token\/[a-zA-Z0-9]+$/.test(href)) return false;
    const right = event.type === 'contextmenu';
    const prefs = noticePrefs();
    if (right && !prefs.rightBlank) return false;
    if (right || prefs.blank || event.ctrlKey || event.metaKey || event.button === 1)
      window.open(href, '_blank', 'noopener,noreferrer');
    else gdhSpaNavigate(href);
    return true;
  }

  // The native stack belongs to the site's UI framework. Never append children
  // to it. Reserve space for visible native toasts only while we have cards.
  function layoutNotices(prefs = noticePrefs()) {
    const host = noticeStack;
    if (!host) return;
    if (!prefs.signal) {
      for (const card of [...host.children]) noticeDismiss.get(card)();
      return;
    }
    const bottom = prefs.position.startsWith('bottom');
    if (host.dataset.position !== prefs.position) host.dataset.position = prefs.position;
    const bounds = host.getBoundingClientRect();
    let offset = 0;
    for (const el of document.querySelectorAll('[data-toast-close],[data-sentry-component="ToastLinkWrapper"],[data-sentry-component="RemindToast"],[data-sonner-toast]')) {
      const rect = (el.closest('[role="status"],[role="alert"],[data-sonner-toast]') || el).getBoundingClientRect();
      if (!rect.width || rect.right <= bounds.left || rect.left >= bounds.right) continue;
      const edge = bottom ? innerHeight - rect.top : rect.bottom;
      if (edge > 0 && edge < innerHeight * 0.55) offset = Math.max(offset, Math.ceil(edge));
    }
    const gap = offset + 'px';
    if (host.style.getPropertyValue('--gdh-notice-offset') !== gap) host.style.setProperty('--gdh-notice-offset', gap);
    const available = innerHeight - Math.max(offset, 48) - 40;
    while (host.children.length > prefs.count || (host.children.length > 1 && host.offsetHeight > available)) {
      noticeDismiss.get(host.lastElementChild)();
    }
  }

  function showSignalNotice(info, prefs = noticePrefs()) {
    if (!prefs.signal) return;
    const chain = info.href?.split('/')[1];
    if (!chain || !/^\/[a-z0-9]+\/token\/[a-zA-Z0-9]+$/.test(info.href)) return;
    if (!noticeStack?.isConnected) {
      noticeStack = document.createElement('div');
      noticeStack.className = 'gdh-signal-notices';
      noticeStack.setAttribute('aria-live','polite');
      document.body.append(noticeStack);
    }
    const grad = info.tagText === '毕业提醒';
    const card = document.createElement('div');
    card.className = 'gdh-signal-notice';
    card.dataset[grad ? 'gdhGraduated' : 'gdhHoldingSurge'] = '1';
    const link = document.createElement('a');
    link.href = info.href;
    link.className = 'gdh-notice-link';
    const part = (el, cls, text) => {
      const node = document.createElement('span');
      node.className = 'gdh-notice-' + cls;
      if (text) node.textContent = text;
      el.append(node);
      return node;
    };
    const symbol = info.symbol || 'Token';
    const icon = part(link, 'icon', Array.from(symbol.replace(/^\$/, '')).slice(0, 2).join('').toUpperCase());
    icon.setAttribute('aria-hidden', 'true');
    const body = part(link, 'body');
    const head = part(body, 'head');
    const name = part(head, 'name', symbol);
    name.title = symbol;
    part(head, 'chain', chain.toUpperCase());
    part(head, 'tag', info.tagText);
    const detail = part(body, 'detail');
    if (grad) {
      part(detail, 'platform', (info.label || '').split(' · ')[0]);
      part(detail, 'change', info.value || '已开盘');
    } else {
      const pieces = (info.value || '').split(/\s*·\s*|\s{2,}/);
      for (const piece of pieces) {
        const m = piece.match(/^(.+?)\s+([+-][\d.]+%)$/);
        if (m) { part(detail, 'metric', m[1]); part(detail, 'change', m[2]); }
        else if (piece) part(detail, 'price', piece);
      }
    }
    detail.title = info.value || '';
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'gdh-remind-card__close gdh-notice-close';
    close.setAttribute('aria-label','关闭提醒');
    close.textContent = '×';
    card.append(link, close);
    noticeStack.prepend(card);
    const duration = noticeSeconds(settings.alertDurationSec) * 1000;
    card.style.setProperty('--gdh-life', duration + 'ms');
    let remaining = duration, start, timer = 0;
    function dismiss() {
      clearTimeout(timer);
      card.remove();
      if (noticeStack && !noticeStack.childElementCount) { noticeStack.remove(); noticeStack = null; }
    }
    function pause() {
      if (!timer) return;
      clearTimeout(timer);
      timer = 0;
      remaining -= performance.now() - start;
    }
    function arm() {
      if (timer || !card.isConnected || card.matches(':hover,:focus-within')) return;
      start = performance.now();
      timer = setTimeout(dismiss, Math.max(0, remaining));
    }
    noticeDismiss.set(card, dismiss);
    close.addEventListener('click', dismiss);
    card.addEventListener('mouseenter', pause);
    card.addEventListener('mouseleave', arm);
    card.addEventListener('focusin', pause);
    card.addEventListener('focusout', () => queueMicrotask(arm));
    for (const type of ['click','contextmenu','auxclick']) link.addEventListener(type, event => {
      event.stopPropagation();
      event.preventDefault();
      if (type === 'auxclick' && event.button !== 1) return;
      if (goNotice(info.href, event)) dismiss();
    });
    layoutNotices(prefs);
    arm();
    playNoticeSound(chain);
  }

  function showRemindCard(info) {
    if (info.tagText === '毕业提醒' || info.tagText === '持仓暴涨') return showSignalNotice(info);
    const container = ensureRemindContainer();
    while (container.children.length >= REMIND_CARD_MAX) container.firstElementChild.remove();

    const card = document.createElement('div');
    card.className = 'gdh-remind-card';
    if (info.dir) card.dataset.gdhDir = info.dir;

    const head = document.createElement('div');
    head.className = 'gdh-remind-card__head';
    const bell = document.createElement('span');
    bell.className = 'gdh-remind-card__bell';
    bell.textContent = info.bell || '🔔';
    const tag = document.createElement('span');
    tag.className = 'gdh-remind-card__tag';
    tag.textContent = info.tagText || (info.dir === 'down' ? '跌破提醒' : '到价提醒');
    head.append(bell, tag);
    if (info.dir) {
      const arrow = document.createElement('span');
      arrow.className = 'gdh-remind-card__arrow';
      arrow.textContent = info.dir === 'down' ? '↓' : '↑';
      head.appendChild(arrow);
    }
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'gdh-remind-card__close';
    close.textContent = '×';
    close.title = '关闭';
    head.appendChild(close);
    card.appendChild(head);

    const symbolEl = document.createElement('div');
    symbolEl.className = 'gdh-remind-card__symbol';
    symbolEl.textContent = info.symbol || '持仓代币';
    card.appendChild(symbolEl);

    const valueRow = document.createElement('div');
    valueRow.className = 'gdh-remind-card__value';
    if (info.label) {
      const labelEl = document.createElement('span');
      labelEl.className = 'gdh-remind-card__label';
      labelEl.textContent = info.label;
      valueRow.appendChild(labelEl);
    }
    const numEl = document.createElement('strong');
    numEl.className = 'gdh-remind-card__num';
    numEl.textContent = info.value || info.raw.slice(0, 40);
    valueRow.appendChild(numEl);
    card.appendChild(valueRow);

    const foot = document.createElement('div');
    foot.className = 'gdh-remind-card__foot';
    foot.textContent = '点击进入代币页 →';
    card.appendChild(foot);

    let timer = 0;
    const dismiss = () => {
      window.clearTimeout(timer);
      card.remove();
      if (remindContainer && !remindContainer.children.length) {
        remindContainer.remove();
        remindContainer = null;
      }
    };
    const arm = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(dismiss, REMIND_CARD_MS);
    };
    close.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      dismiss();
    });
    card.addEventListener('mouseenter', () => window.clearTimeout(timer));
    card.addEventListener('mouseleave', arm);
    card.addEventListener('click', () => {
      dismiss();
      // 站内无刷新跳转，和点追踪流里的 fomo 卡一致
      if (info.href) gdhSpaNavigate(info.href);
    });
    arm();
    container.appendChild(card);
    if (!info.inHistory) recordNotificationHistory(info);
  }

  // ---- Graduation alerts: one clock per opt-in, no replay on mount / reconnect ----
  const GRADUATION_KEYS = { four: 'graduateFour', flap: 'graduateFlap', pump: 'graduatePump' };
  const graduationSince = new Map();
  const graduationRecent = new Map();
  let graduationPollTimer = 0;
  let graduationRunning = false;
  let graduationFailures = 0;
  let graduationSnapshotAt = 0;
  let graduationLiveAt = 0;
  let graduationCoverage = '';

  // GMGN requires both filters, including the exact case of "Pump.fun".
  // An omitted quote_address_type returns code 0 with an empty token array.
  const GRADUATION_LAUNCHPADS = {
    four: ['fourmeme', 'fourmeme_agent', 'bn_fourmeme', 'four_xmode_agent'],
    flap: ['flap', 'flap_stocks', 'flap_aioracle', 'flap_pve'],
    pump: ['Pump.fun'],
  };
  const graduationQuoteTypes = {
    bsc: [6, 7, 1, 19, 16, 8, 3, 9, 10, 2, 17, 18, 27, 26, 0],
    sol: [4, 5, 3, 1, 13, 26, 0],
  };
  let graduationQuotesExpire = 0;
  async function graduationQueries(chains) {
    if (Date.now() >= graduationQuotesExpire) {
      graduationQuotesExpire = Date.now() + 3600000;
      try {
        const config = await fetch('/static/config/quotes-filter.json', {
          credentials: 'omit', signal: AbortSignal.timeout(3500),
        });
        const networks = config.ok && (await config.json())?.networks;
        for (const chain of ['bsc', 'sol']) {
          const types = networks?.[chain]?.flatMap(entry => entry.quoteAddressTypes);
          if (types?.length && types.length < 128 && types.every(t => Number.isSafeInteger(t) && t >= 0)) {
            graduationQuoteTypes[chain] = [...new Set(types)];
          }
        }
      } catch { /* Use the last known public quote list if the CDN is unavailable. */ }
    }
    return chains.map(chain => ({
      chain, completed: {
        limit: 30,
        launchpad_platform: [...graduationSince.keys()].filter(key => (key === 'pump' ? 'sol' : 'bsc') === chain)
          .flatMap(key => GRADUATION_LAUNCHPADS[key]),
        quote_address_type: graduationQuoteTypes[chain],
      },
    })).filter(param => param.completed.launchpad_platform.length);
  }

  function graduationPlatform(chain, token) {
    if (chain === 'sol') {
      // lp / launchpad is the family: GMGN also sends "Pump.fun" there for Mayhem.
      // Only the detailed platform distinguishes ordinary launches. Fail closed on conflicts.
      const types = [token?.launchpad_platform, token?.lpp].filter(Boolean);
      return types.length && types.every(t => String(t).trim().toLowerCase() === 'pump.fun') ? 'pump' : '';
    }
    if (chain === 'bsc') {
      const code = String(token?.launchpad_platform || token?.lpp || token?.launchpad || token?.lp || '').trim().toLowerCase();
      if (/^(?:four\.?meme|fourmeme_agent|bn_fourmeme|four_xmode_agent|four)$/.test(code)) return 'four';
      if (/^flap(?:_stocks|_aioracle|_ai_oracle|_pve)?$/.test(code)) return 'flap';
    }
    return '';
  }

  // GMGN compact and decoded feeds use fractional rates (0.40 = 40%).
  // Do not coerce an absent metric to zero: an incomplete push is not a pass.
  function graduationMetric(value) {
    if (typeof value !== 'number' && !(typeof value === 'string' && value.trim())) return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }

  function graduationTime(value) {
    const time = graduationMetric(value);
    if (!time || time < 0) return null;
    return Math.floor(time > 1e14 ? time / 1000 : time > 1e11 ? time : time * 1000);
  }

  function graduationRow(item, now, live) {
    const chain = String(item?.chain || '').toLowerCase();
    const platform = graduationPlatform(chain, item);
    const since = graduationSince.get(platform);
    if (!since) return null;
    const address = normalizeWalletAddress(item.address);
    if (chain === 'sol' ? !SOL_ADDR_RE.test(address) : !EVM_ADDR_RE.test(address)) return null;
    const opened = graduationTime(item.opened);
    // Never use creation time, a creator's graduation count, or a rounded 100% progress bar.
    if (!Number.isFinite(opened) || opened < now - 120000 || opened > now + 5000
        || opened < (live ? Math.floor(since / 1000) * 1000 : since)) return null;
    const row = { platform, chain, address, opened, symbol: String(item.symbol || '').slice(0, 32) };
    if (platform === 'pump') {
      row.created = graduationTime(item.ct);
      row.bundle = graduationMetric(item.bdrr);
      row.top10 = graduationMetric(item.t10);
      row.holders = graduationMetric(item.hd);
    }
    return row;
  }

  function submitGraduationRows(items, source) {
    if (!graduationSince.size || !Array.isArray(items)) return;
    const now = Date.now();
    const rows = [];
    const keys = [];
    for (const item of items.slice(0, 100)) {
      const row = graduationRow(item, now, source === 'ws');
      if (!row) continue;
      if (source !== 'snapshot') graduationLiveAt = now;
      const id = row.chain + ':' + row.address;
      if (graduationRecent.has(id)) continue;
      graduationRecent.set(id, now);
      keys.push(id);
      rows.push(row);
    }
    if (!rows.length) return;
    while (graduationRecent.size > 512) graduationRecent.delete(graduationRecent.keys().next().value);
    const retry = () => keys.forEach(key => graduationRecent.delete(key));
    try {
      chrome.runtime.sendMessage({ type: 'graduation-events', rows }, result => {
        if (chrome.runtime.lastError || !result?.ok) retry();
        else result.pending?.forEach(key => graduationRecent.delete(key));
      });
    } catch { retry(); }
  }

  document.addEventListener('gdh-graduation', () => {
    if (!graduationSince.size) return;
    const text = document.documentElement.getAttribute('data-gdh-graduation');
    if (!text || text.length > 65536) return;
    try {
      const data = JSON.parse(text);
      if (data.source === 'ws' || data.source === 'cards') submitGraduationRows(data.items, data.source);
    } catch {}
  });

  function graduationSnapshot(json, chains) {
    if (json?.code != null && Number(json.code) !== 0) return null;
    const groups = Array.isArray(json) ? json : json?.data;
    if (!Array.isArray(groups)) return null;
    const items = [], covered = [];
    for (const group of groups) {
      const chain = group?.chain;
      if (!chains.includes(chain)) continue;
      const list = group.completed?.tokens || group.completed;
      if (!Array.isArray(list)) continue;
      const start = items.length;
      for (const token of list.slice(0, 40)) {
        if (!token || (token.chain && token.chain !== chain) || (token.n && token.n !== chain)) continue;
        items.push({ chain, address: token.address || token.a || token.ba, symbol: token.symbol || token.s || token.nm,
          launchpad_platform: token.launchpad_platform, lpp: token.lpp, launchpad: token.launchpad || token.lp,
          opened: token.open_timestamp_us || token.open_timestamp || token.ot,
          ct: token.created_timestamp_us ?? token.created_timestamp ?? token.creation_timestamp ?? token.ct,
          bdrr: token.bundler_trader_amount_rate ?? token.bundler_rate ?? token.bdrr,
          t10: token.top_10_holder_rate ?? token.t10,
          hd: token.holder_count ?? token.hd,
        });
      }
      if (items.slice(start).some(t => t.address && Number(t.opened) > 0 && graduationPlatform(chain, t))) covered.push(chain);
    }
    return covered.length ? { items, covered } : null;
  }

  function graduationChains() {
    return [...new Set([...graduationSince.keys()].map(key => key === 'pump' ? 'sol' : 'bsc'))].sort();
  }

  function scheduleGraduationPoll(delay) {
    window.clearTimeout(graduationPollTimer);
    if (graduationSince.size && !document.hidden && !graduationRunning) {
      graduationPollTimer = window.setTimeout(pollGraduations, delay);
    }
  }

  async function pollGraduations() {
    if (!graduationSince.size || document.hidden || graduationRunning || !chrome.runtime?.id) return;
    graduationRunning = true;
    const chains = graduationChains();
    try {
      const lease = await chrome.runtime.sendMessage({ type: 'graduation-poll' });
      if (!lease?.ok || document.hidden || !graduationSince.size) return;
      // Only request the completed column, independent of the user's tab and trench filters.
      const query = new URLSearchParams(gmgnApiQuery() || DEV_ATH_QS);
      const params = new URLSearchParams();
      for (const k of ['device_id', 'client_id', 'from_app', 'app_ver', 'tz_name', 'tz_offset', 'app_lang', 'os']) {
        if (query.has(k)) params.set(k, query.get(k));
      }
      const queries = await graduationQueries(chains);
      if (!queries.length || document.hidden) return;
      const response = await fetch('/trs/api/v1/trenches_rank?' + params, {
        method: 'POST', credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(8500),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ params: queries }),
      });
      if (!response.ok) throw new Error('snapshot');
      const batch = graduationSnapshot(await response.json(), chains);
      if (!batch) throw new Error('schema');
      graduationCoverage = batch.covered.join(',');
      graduationSnapshotAt = Date.now();
      graduationFailures = 0;
      submitGraduationRows(batch.items, 'snapshot');
    } catch {
      graduationFailures = Math.min(2, graduationFailures + 1);
    } finally {
      graduationRunning = false;
      scheduleGraduationPoll(15000 * 2 ** graduationFailures);
    }
  }

  function configureGraduations() {
    for (const [platform, key] of Object.entries(GRADUATION_KEYS)) {
      if (settings[key] !== true) graduationSince.delete(platform);
      else if (!graduationSince.has(platform)) graduationSince.set(platform, Date.now());
    }
    const on = graduationSince.size > 0;
    if (on) document.documentElement.setAttribute('data-gdh-graduation-on', '1');
    else document.documentElement.removeAttribute('data-gdh-graduation-on');
    document.dispatchEvent(new Event('gdh-graduation-config'));
    graduationFailures = graduationSnapshotAt = graduationLiveAt = 0;
    scheduleGraduationPoll(300);
  }

  document.addEventListener('visibilitychange', () => {
    if (graduationSince.size) scheduleGraduationPoll(500);
  });
  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    if (msg?.type === 'graduation-show') {
      if (!sender.tab && graduationSince.size && Array.isArray(msg.items)) {
        const prefs = noticePrefs();
        for (const item of msg.items.slice(-prefs.count)) {
          if (item.tag === '毕业提醒' && /^\/(sol|bsc)\/token\/[A-Za-z0-9]+$/.test(item.href)) {
            showSignalNotice({ ...item, tagText: item.tag }, prefs);
          }
        }
      }
      reply({ ok: true });
    }
    if (msg?.type === 'graduation-health') {
      const live = Date.now() - graduationLiveAt < 120000;
      const covered = !graduationFailures && Date.now() - graduationSnapshotAt < 45000
        && graduationChains().every(chain => graduationCoverage.split(',').includes(chain));
      const hint = !graduationSince.size ? '毕业提醒已关闭'
        : covered ? '正在监控 ' + graduationChains().join(' / ').toUpperCase() + ' · 已连接开盘列表'
        : document.hidden ? '后台仅接收实时事件，回到 GMGN 后恢复补查'
        : graduationFailures || graduationSnapshotAt ? '开盘列表补查不完整，请保持对应战壕可见'
        : live ? '已收到战壕实时数据' : '等待战壕数据 · 请保持 GMGN 页面打开';
      reply({ ok: true, status: covered || live ? 'ready' : 'waiting', hint });
    }
  });

  // GMGN 代币路由与标注持仓使用的链映射。
  const FOMO_NETWORK_ID = { bsc: 56, eth: 1, base: 8453, sol: 1399811149, robinhood: 4663, monad: 143, arc: 5042 };

  function currentTokenRoute() {
    const m = location.pathname.match(/^\/([a-z0-9]+)\/token\/([A-Za-z0-9]+)/);
    if (!m) return null;
    const chain = m[1];
    if (!(chain in FOMO_NETWORK_ID)) return null;
    return { chain, address: m[2], networkId: FOMO_NETWORK_ID[chain] };
  }

  function normalizedNotificationHistory(value) {
    return (Array.isArray(value) ? value : [])
      .filter((item) => item && typeof item === 'object' && Number(item.at) > 0)
      .slice(0, 100);
  }

  function notificationUnreadCount() {
    return notificationHistory.filter((item) => Number(item.at) > notificationHistoryReadAt).length;
  }

  function notificationTime(value) {
    const date = new Date(Number(value));
    if (!Number.isFinite(date.getTime())) return '';
    return date.toLocaleString('zh-CN', {
      month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
      hour12: false,
    });
  }

  function renderNotificationPanel() {
    for (const panel of [notificationPanelEl, nativeAlertHost?.panel]) {
      if (panel) fillNotificationPanel(panel);
    }
  }

  function fillNotificationPanel(panel) {
    const count = panel.querySelector('.gdh-notification__count');
    if (count) count.textContent = `最近 ${notificationHistory.length}/100 条`;
    const list = panel.querySelector('.gdh-notification__list');
    if (!list) return;
    list.replaceChildren();
    if (!notificationHistory.length) {
      const empty = document.createElement('div');
      empty.className = 'gdh-notification__empty';
      empty.textContent = '暂无推送记录';
      list.appendChild(empty);
      return;
    }
    notificationHistory.forEach((item) => {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = `gdh-notification__item${item.dir === 'up' ? ' is-up' : item.dir === 'down' ? ' is-down' : ''}`;
      const head = document.createElement('span');
      head.className = 'gdh-notification__item-head';
      const title = document.createElement('strong');
      title.className = 'gdh-notification__item-title';
      const signal = item.tag === '毕业提醒' || item.tag === '持仓暴涨';
      title.textContent = `${item.tag || '提醒'} · ${item.symbol || '持仓代币'}`;
      const time = document.createElement('time');
      time.className = 'gdh-notification__item-time';
      time.textContent = notificationTime(item.at);
      head.append(title, time);
      const value = document.createElement('span');
      value.className = 'gdh-notification__item-value';
      value.textContent = [item.label, item.value].filter(Boolean).join('  ') || '—';
      row.append(head, value);
      if (item.href) {
        row.title = '进入代币页';
        if (signal) row.addEventListener('contextmenu', e => { e.preventDefault(); goNotice(item.href, e); });
        row.addEventListener('click', event => {
          if (nativeAlertHost?.panel === panel) {
            nativeAlertHost.close();
            nativeAlertHost.trigger.click();
          }
          notificationPanelOpen = false;
          notificationPanelEl?.remove();
          notificationPanelEl = null;
          if (signal) goNotice(item.href, event);
          else gdhSpaNavigate(item.href);
        });
      } else {
        row.disabled = true;
      }
      list.appendChild(row);
    });
  }

  function buildNotificationPanel(onClose) {
    const panel = document.createElement('section');
    panel.className = 'gdh-notification-panel';
    const head = document.createElement('div');
    head.className = 'gdh-notification__bar';
    const title = document.createElement('strong');
    title.className = 'gdh-notification__title';
    title.textContent = onClose ? '插件提醒' : '推送历史';
    const count = document.createElement('span');
    count.className = 'gdh-notification__count';
    count.textContent = `最近 ${notificationHistory.length}/100 条`;
    const clear = document.createElement('button');
    clear.type = 'button';
    clear.className = 'gdh-notification__clear';
    clear.textContent = '清空';
    clear.addEventListener('click', () => {
      if (!window.confirm('清空全部推送历史？')) return;
      try {
        chrome.runtime.sendMessage({ type: 'notification-history-clear' }, () => void chrome.runtime.lastError);
      } catch {
        // 扩展上下文失效
      }
    });
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'gdh-notification__close';
    close.textContent = '×';
    close.title = onClose ? '返回原生消息' : '关闭';
    if (onClose) close.textContent = '返回';
    close.addEventListener('click', () => {
      if (onClose) { onClose(); return; }
      notificationPanelOpen = false;
      panel.remove();
      notificationPanelEl = null;
      scheduleScan();
    });
    head.append(title, count, clear, close);
    const list = document.createElement('div');
    list.className = 'gdh-notification__list';
    panel.append(head, list);
    return panel;
  }

  function markNotificationHistoryRead() {
    try {
      chrome.runtime.sendMessage({ type: 'notification-history-read' }, () => void chrome.runtime.lastError);
    } catch {
      // 扩展上下文失效
    }
  }

  // The GMGN alert dialog is a portal. Keep native rows and native delete
  // controls untouched; our local-only history covers them only when selected.
  let nativeAlertHost = null;
  function syncNativeAlertHistory() {
    const trigger = document.querySelector('header button[aria-haspopup="dialog"][aria-expanded="true"] svg[data-icon="IconAlerton16pxRegular"]')?.closest('button');
    const dialog = trigger && document.getElementById(trigger.getAttribute('aria-controls'));
    const enabled = graduationSince.size || notificationHistory.some(item => item.tag === '毕业提醒' || item.tag === '持仓暴涨');
    if (nativeAlertHost && (!enabled || dialog !== nativeAlertHost.dialog || !nativeAlertHost.tab.isConnected
        || trigger !== nativeAlertHost.trigger || !dialog.matches('[role="dialog"][data-state="open"]'))) {
      nativeAlertHost.close();
      nativeAlertHost.tab.remove();
      nativeAlertHost = null;
    }
    if (!enabled || !dialog?.matches('[role="dialog"][data-state="open"]')) return;
    if (!nativeAlertHost) {
      const scroller = dialog.querySelector('[data-sentry-component="HistoryRemindItem"]')?.closest('.overflow-auto')
        || dialog.querySelector('.overflow-auto.no-scrollbar');
      // The current message center nests the price list inside tabs. Mount
      // outside the tabs so notices / announcements still work when selected.
      const header = dialog.querySelector('.flex.justify-between.items-center.border-b');
      const bar = header?.querySelector('button, svg') ? header : scroller?.previousElementSibling;
      const root = bar?.parentElement;
      if (!root || !bar.firstElementChild || (!bar.querySelector('svg[data-icon="IconClose16pxRegular"]')
          && !root.querySelector('.pi-tabs-tab, [role="tab"], [data-sentry-component="HistoryRemindItem"]'))) return;
      const tab = document.createElement('button');
      tab.type = 'button';
      tab.className = 'gdh-native-alert-tab';
      const host = nativeAlertHost = { trigger, dialog, tab, panel: null, close() {
        host.panel?.remove();
        host.panel = null;
        root.classList.remove('gdh-native-history-open');
      } };
      tab.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (host.panel || !root.isConnected) return;
        host.panel = buildNotificationPanel(host.close);
        host.panel.classList.add('gdh-native-history');
        root.classList.add('gdh-native-history-open');
        root.appendChild(host.panel);
        fillNotificationPanel(host.panel);
        markNotificationHistoryRead();
      });
      bar.firstElementChild.after(tab);
    }
    const unread = notificationUnreadCount();
    const label = '插件提醒' + (unread ? ' · ' + unread : '');
    if (nativeAlertHost.tab.textContent !== label) nativeAlertHost.tab.textContent = label;
  }

  let lastNoticeLayout = 0;
  function ensureNotificationLauncher() {
    if (Date.now() - lastNoticeLayout > 350) {
      lastNoticeLayout = Date.now();
      syncNoticeDialog();
      if (noticeStack) layoutNotices();
    }
    syncNativeAlertHistory();
    let btn = document.querySelector('.gdh-notification-launcher');
    if (!currentTokenRoute() && !graduationSince.size && !notificationHistory.some(item => item.tag === '毕业提醒' || item.tag === '持仓暴涨')) {
      btn?.remove();
      notificationPanelEl?.remove();
      notificationPanelEl = null;
      notificationPanelOpen = false;
      return;
    }
    if (!btn) {
      btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'gdh-notification-launcher';
      const bell = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      bell.setAttribute('viewBox', '0 0 24 24');
      bell.setAttribute('aria-hidden','true');
      const stroke = document.createElementNS(bell.namespaceURI, 'path');
      stroke.setAttribute('d','M5 10a7 7 0 0 1 14 0c0 4 1 5 2 7H3c1-2 2-3 2-7ZM10 20q2 2 4 0');
      bell.append(stroke);
      btn.append(bell);
      btn.title = '查看推送历史';
      btn.setAttribute('aria-label', '查看推送历史');
      const badge = document.createElement('span');
      badge.className = 'gdh-notification-launcher__badge';
      btn.appendChild(badge);
      btn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        notificationPanelOpen = !notificationPanelOpen;
        if (notificationPanelOpen) {
          markNotificationHistoryRead();
        }
        scheduleScan();
      });
      document.body.appendChild(btn);
    }
    btn.classList.toggle('is-active', notificationPanelOpen);
    const badge = btn.querySelector('.gdh-notification-launcher__badge');
    const unread = notificationUnreadCount();
    if (badge) {
      badge.textContent = unread > 99 ? '99+' : String(unread || '');
      badge.hidden = unread === 0;
    }
    if (!notificationPanelOpen) {
      notificationPanelEl?.remove();
      notificationPanelEl = null;
      return;
    }
    if (!notificationPanelEl || !document.contains(notificationPanelEl)) {
      notificationPanelEl = buildNotificationPanel();
      document.body.appendChild(notificationPanelEl);
      renderNotificationPanel();
    }
  }

  function fomoUsd(value) {
    const n = Number(value);
    if (!Number.isFinite(n) || n === 0) return '';
    const abs = Math.abs(n);
    const s = abs >= 1e6 ? `${(abs / 1e6).toFixed(1)}M`
      : abs >= 1e3 ? `${(abs / 1e3).toFixed(1)}K`
        : abs.toFixed(abs >= 10 ? 0 : 2);
    return `${n < 0 ? '-' : ''}$${s}`;
  }

  // 兼容 GMGN 持仓数据里的嵌套余额字段。
  function deepPick(obj, keyRe, kind, depth = 0, seen = new Set()) {
    if (!obj || typeof obj !== 'object' || depth > 3 || seen.has(obj)) return undefined;
    seen.add(obj);
    const ok = (v) => {
      if (kind === 'number') {
        const n = Number(v);
        return Number.isFinite(n) && v !== '' && v !== true && v !== false ? n : undefined;
      }
      if (kind === 'url') {
        return typeof v === 'string' && /^https?:\/\//.test(v) ? v : undefined;
      }
      const s = typeof v === 'string' ? v.trim() : '';
      return s && s.length <= 200 && !/^https?:\/\//.test(s) ? s : undefined;
    };
    // 先本层
    for (const [k, v] of Object.entries(obj)) {
      if (!keyRe.test(k)) continue;
      const val = ok(v);
      if (val !== undefined) return val;
    }
    // 再下钻
    for (const v of Object.values(obj)) {
      if (v && typeof v === 'object' && !Array.isArray(v)) {
        const hit = deepPick(v, keyRe, kind, depth + 1, seen);
        if (hit !== undefined) return hit;
      }
    }
    return undefined;
  }

  // ---- 观点翻译（Chrome 138+ 内置本地翻译，与 985monitor 同一套 API，全程在本机跑）----
  const fomoTrCache = new Map();
  const FOMO_TR_CACHE_MAX = 300;
  const fomoTranslators = new Map();
  let fomoDetector = null;
  let fomoTrQueue = [];
  let fomoTrRunning = false;
  const FOMO_TR_STUCK_MS = 15000;

  const fomoTrApi = () => { try { return globalThis.Translator || null; } catch { return null; } };
  const fomoDetApi = () => { try { return globalThis.LanguageDetector || null; } catch { return null; } };

  /**
   * 只把真正的纯中文当成无需翻译。旧逻辑按中文占比判断，导致“中文 + English”
   * 这类混排观点整段被跳过；这里抽出非汉字字母交给语言检测器。
   */
  function fomoForeignProbe(text) {
    return String(text || '')
      .replace(/https?:[/][/]\S+/gi, ' ')
      .replace(/\b0x[a-f\d]+\b/gi, ' ')
      .replace(/[一-鿿豈-﫿]+/g, ' ')
      .replace(/[^A-Za-zÀ-ɏ\u0370-\u052f\u0590-\u06ff\u0900-\u097f\u3040-\u30ff\uac00-\ud7af\s\u0027-]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function fomoLooksChinese(text) {
    return !fomoForeignProbe(text);
  }

  function fomoFallbackLang(text) {
    if (/[\u3040-\u30ff]/.test(text)) return 'ja';
    if (/[\uac00-\ud7af]/.test(text)) return 'ko';
    return /[A-Za-z]/.test(text) ? 'en' : '';
  }

  async function fomoDetectLang(text) {
    const probe = fomoForeignProbe(text);
    if (!probe) return 'zh';
    const fallback = fomoFallbackLang(probe);
    const api = fomoDetApi();
    if (!api) return fallback;
    try {
      if (!fomoDetector) fomoDetector = await api.create();
      const list = await fomoDetector.detect(probe);
      const candidates = Array.isArray(list) ? list : [];
      // 短口语、币圈缩写的置信度经常不到 0.5；只要检测器给出非中文候选就尝试翻译。
      const detected = candidates.find((item) => {
        const lang = String(item?.detectedLanguage || '').split('-')[0];
        return lang && lang !== 'zh' && Number(item?.confidence) > 0;
      });
      return String(detected?.detectedLanguage || '').split('-')[0] || fallback;
    } catch {
      return fallback;
    }
  }

  // 985 转发的观点仅使用浏览器已安装的本地翻译模型。没有语言包则保留原文。
  async function fomoTranslatorFor(lang) {
    if (fomoTranslators.has(lang)) return fomoTranslators.get(lang);
    const api = fomoTrApi();
    if (!api || typeof api.availability !== 'function') return null;
    const options = { sourceLanguage: lang, targetLanguage: 'zh' };
    try {
      if (await api.availability(options) !== 'available') return null;
      const translator = await Promise.race([
        api.create(options),
        new Promise(resolve => window.setTimeout(() => resolve(null), FOMO_TR_STUCK_MS)),
      ]);
      if (translator) fomoTranslators.set(lang, translator);
      return translator;
    } catch { return null; }
  }

  /** 原文不动，译文补一行挂在它下面。 */
  function paintTranslation(el, zh) {
    // 不能要求 el 已进文档：命中缓存时这一步发生在渲染途中，那会儿整行还没挂上去
    if (!zh || !el.parentNode) return;
    let zhEl = el.nextElementSibling;
    if (!zhEl || !zhEl.classList.contains('gdh-fomo__zh')) {
      zhEl = document.createElement('div');
      zhEl.className = 'gdh-fomo__zh';
      el.after(zhEl);
    }
    zhEl.textContent = zh;
  }

  async function runFomoTranslate() {
    if (fomoTrRunning) return;
    fomoTrRunning = true;
    while (fomoTrQueue.length) {
      const { el, text } = fomoTrQueue.shift();
      try {
        const cached = fomoTrCache.get(text);
        if (cached) { paintTranslation(el, cached); continue; }
        const lang = await fomoDetectLang(text);
        if (!lang || lang === 'zh') { setBoundedMap(fomoTrCache, text, '', FOMO_TR_CACHE_MAX); continue; }
        const translator = await fomoTranslatorFor(lang);
        if (!translator) continue;
        const zh = String(await translator.translate(text) || '').trim();
        if (!zh) continue;
        setBoundedMap(fomoTrCache, text, zh, FOMO_TR_CACHE_MAX);
        paintTranslation(el, zh);
      } catch {
        // 语言包缺失/下载失败：保留原文，不打断其余条目
      }
    }
    fomoTrRunning = false;
  }

  /** 把一段正文排进翻译队列（纯中文、翻译没开才跳过）。 */
  function queueFomoTranslate(el, text) {
    if (!settings.fomoTranslate || !fomoTrApi()) return;
    const raw = String(text || '').trim();
    if (!raw || fomoLooksChinese(raw)) return;
    const cached = fomoTrCache.get(raw);
    if (cached !== undefined) { if (cached) paintTranslation(el, cached); return; }
    fomoTrQueue.push({ el, text: raw });
    // 渲染时这一行还没挂进列表，等本轮 DOM 拼完再跑，否则整批都会被当成已移除丢掉
    if (!fomoTrRunning) setTimeout(runFomoTranslate, 0);
  }

  function tokenHeaderBlock() {
    const symbol = document.querySelector('#token-base-symbol[data-symbol], [data-testid="token-detail-symbol"]');
    const firstRow = symbol?.parentElement?.parentElement?.parentElement;
    const block = firstRow?.parentElement;
    return block instanceof HTMLElement && block.querySelector('#token-base-address[data-addr]') ? block : null;
  }

  function renderTokenMarkedBadge() {
    const route = currentTokenRoute();
    let row = tokenDetailBadgeRow(false);
    document.querySelectorAll('.gdh-token-header-badges > .gdh-marked').forEach(el => el.remove());
    if (settings.enableMarkedHolders !== false && route && markedMap.get(route.address.toLowerCase())?.length) {
      row ||= tokenDetailBadgeRow();
      if (row) {
        let host = row.querySelector('.gdh-token-marked-badges');
        if (!host) {
          host = document.createElement('span');
          host.className = 'gdh-token-marked-badges';
          row.appendChild(host);
        }
        ensureMarkedBadge(host, route.address);
      }
    } else row?.querySelector('.gdh-token-marked-badges')?.remove();
    if (row && !row.children.length) row.remove();
  }

  /**
   * GMGN 原生的底池徽章：地址（Copy 组件）后面那个 <a>，指向底池的计价代币，
   * 里面是代币图标 + 符号。它既没有 sentry 标记也没有 testid，所以按结构认：
   * 紧跟 Copy、标签是 A、链接指向本链「另一个」代币页（指向自己的就不是底池）。
   */
  function nativePoolBadge(row, route) {
    const copy = row.querySelector(':scope > [data-sentry-component="Copy"]');
    const el = copy?.nextElementSibling;
    if (!(el instanceof HTMLElement) || el.tagName !== 'A') return null;
    const target = (el.getAttribute('href') || '')
      .match(/\/token\/(0x[a-fA-F0-9]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})/)?.[1];
    if (!target || target.toLowerCase() === route.address.toLowerCase()) return null;
    return el;
  }

  function clearNativePoolBadge() {
    document.querySelectorAll('[data-gdh-native-pool-hidden]').forEach((el) => {
      el.style.removeProperty('display');
      delete el.dataset.gdhNativePoolHidden;
    });
    document.querySelectorAll('.gdh-native-pool').forEach((el) => el.remove());
  }

  /**
   * 把原生底池徽章挪到底池徽章那一行。不物理搬动原件——它归 React 管，搬走之后
   * React 下次渲染 removeChild 会直接抛错。改成：藏掉原件 + 在目标行放一份克隆
   * （克隆已脱离 React，随便摆），跳转仍走站内路由。
   */
  function renderNativePoolBadge(route) {
    if (settings.enableFlapTax === false || settings.enableNativePoolBadge === false) {
      return void clearNativePoolBadge();
    }
    const block = tokenHeaderBlock();
    const address = block?.querySelector('#token-base-address[data-addr]');
    const row = address?.parentElement?.parentElement;
    const native = row instanceof HTMLElement ? nativePoolBadge(row, route) : null;
    if (!native) return void clearNativePoolBadge();
    const detail = tokenDetailBadgeRow();
    if (!detail) return void clearNativePoolBadge();

    const href = native.getAttribute('href') || '';
    let clone = detail.querySelector(':scope > .gdh-native-pool');
    if (clone && clone.dataset.gdhNativePool !== href) { clone.remove(); clone = null; }
    if (!clone) {
      clone = native.cloneNode(true);
      // 原件可能已经被我们藏过（徽章行被重绘删掉后重建、React 复用同一个 <a> 换了链接）。
      // cloneNode 会把 display:none 和隐藏标记一起复制过来，新克隆就成了隐形的——
      // 「底池有时候显示有时候不显示」就是这么来的。
      clone.style.removeProperty('display');
      delete clone.dataset.gdhNativePoolHidden;
      clone.classList.add('gdh-native-pool');
      clone.dataset.gdhNativePool = href;
      clone.removeAttribute('id');
      clone.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
      clone.title = `底池计价资产：${(native.textContent || '').trim()}`;
      clone.addEventListener('click', (event) => {
        if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        event.stopPropagation();
        gdhSpaNavigate(href);
      });
      detail.appendChild(clone);
    }
    if (native.dataset.gdhNativePoolHidden !== '1') {
      native.dataset.gdhNativePoolHidden = '1';
      native.style.setProperty('display', 'none', 'important');
    }
  }

  function scanTokenHeaderBadges() {
    const route = currentTokenRoute();
    if (!route) {
      clearNativePoolBadge();
      tokenDetailBadgeRow(false);
      return;
    }
    renderTokenMarkedBadge();
    renderNativePoolBadge(route);
  }

  // BEGIN HOLDING PANEL VISIBILITY
  // Keep the original table mounted and measured. Hiding a docked layout or an
  // unrelated trading window would also hide controls the user still needs.
  const HOLDING_FLOAT = 'body > :is([data-sentry-component="CustomRndView"], .float-outline.cursor-move[role="button"]):has(> [data-sentry-component="PositionView"])';
  function syncHoldingPanelVisibility() {
    const hide = settings.enableHoldingSurge !== false && settings.holdingSurgeHidePanel === true;
    document.documentElement.toggleAttribute('data-gdh-hide-holdings', hide);
    if (!hide) {
      document.querySelectorAll('[data-gdh-holding-peek]').forEach(el => el.removeAttribute('data-gdh-holding-peek'));
    }
  }

  // An inactive button opens GMGN's own panel normally. Once mounted, toggle
  // visibility instead of asking GMGN to tear down its position subscriptions.
  document.addEventListener('click', event => {
    if (settings.holdingSurgeHidePanel !== true || settings.enableHoldingSurge === false ||
        event.defaultPrevented || event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const toggle = event.target?.closest?.('button[data-testid="holding-float-toggle"][aria-pressed="true"]:not(:disabled)');
    if (!toggle || !document.documentElement.hasAttribute('data-gdh-hide-holdings')) return;
    const panels = document.querySelectorAll(HOLDING_FLOAT);
    if (panels.length !== 1) return;
    const panel = panels[0];
    if (!panel.hasAttribute('data-gdh-holding-peek') && getComputedStyle(panel).visibility !== 'hidden') return;
    event.preventDefault();
    event.stopImmediatePropagation();
    panel.toggleAttribute('data-gdh-holding-peek');
  }, true);
  // END HOLDING PANEL VISIBILITY

  // ---- 持仓暴涨提醒 ----
  // 只复用网页自己收到的持仓、交易和行情，不在插件里轮询余额或补拉行情。
  // 钱包编号、原生快照和价格样本仅在当前页内存，跨页只对提醒进行去重。
  // 官方 App 的账户级通知配置：POST /api/v1/notification/user_config_list，
  // 每条链返回 push_switch_dict.holding_signal。这里只复用开关；移动端消息本身
  // 走 JPush/FCM 设备令牌，浏览器无法直接订阅，所以触发仍使用页面原生行情流。
  const GMGN_HOLDING_CONFIG_REQUEST_EVENT = 'gdh-holding-config-request';
  const GMGN_HOLDING_CONFIG_RESULT_EVENT = 'gdh-holding-config-result';
  const GMGN_HOLDING_CONFIG_RESULT_ATTRIBUTE = 'data-gdh-holding-config-result';
  const GMGN_HOLDING_SIGNAL_SYNC_MS = 5 * 60 * 1000;
  const GMGN_HOLDING_SIGNAL_RETRY_MS = 60 * 1000;
  /** 同一代币两次播报的最小间隔，单位分钟，可在配置页改（默认 1 小时）。 */
  function holdingCooldownMs() {
    const minutes = Number(settings.holdingSurgeCooldown);
    return (Number.isFinite(minutes) && minutes > 0 ? minutes : 60) * 60 * 1000;
  }
  const holdingAlertedAt = new Map();
  // 已播报到的持仓收益档位（pct / 阈值 取整）。首轮只建基准不弹。
  const holdingAlertLevel = new Map();
  const holdingAlertBasis = new Map();
  const holdingQuotes = new Map();
  const holdingWatchMap = new Map();
  let gmgnHoldingSignalConfig = { loaded: false, byChain: new Map(), at: 0 };
  let gmgnHoldingSignalAttemptAt = 0;
  let gmgnHoldingSignalInflight = null;

  function holdingSignalBoolean(value) {
    if (typeof value === 'boolean') return value;
    if (value === 1 || value === '1' || value === 'true' || value === 'on' || value === 'open') return true;
    if (value === 0 || value === '0' || value === 'false' || value === 'off' || value === 'close') return false;
    return null;
  }

  /**
   * App 的 Network 层会把 data 解包后交给业务代码；浏览器 fetch 拿到的则通常仍有
   * { code, data } 外壳。两种都只接受已验证的 push_chain/push_switch_dict 契约，
   * 不用模糊递归去“猜”某个布尔值。
   */
  function parseGmgnHoldingSignalConfig(payload) {
    const candidates = [payload, payload?.data, payload?.result];
    const rows = candidates.find((value) => Array.isArray(value));
    if (!rows) return null;
    const byChain = {};
    for (const row of rows) {
      const chain = String(row?.push_chain || '').trim().toLowerCase();
      const dict = row?.push_switch_dict;
      if (!chain || !dict || typeof dict !== 'object'
        || !Object.prototype.hasOwnProperty.call(dict, 'holding_signal')) continue;
      const enabled = holdingSignalBoolean(dict.holding_signal);
      if (enabled !== null) byChain[chain] = enabled;
    }
    return Object.keys(byChain).length ? byChain : null;
  }

  function holdingSignalAllowed(chain) {
    // App 目前只公开部分链。没有返回该链开关，不等同于用户关闭了该链。
    return settings.holdingSurgeFollowApp !== true || !gmgnHoldingSignalConfig.loaded
      || gmgnHoldingSignalConfig.byChain.get(String(chain || '').toLowerCase()) !== false;
  }

  async function saveGmgnHoldingSignalSyncState(state) {
    try {
      if (!chrome.runtime?.id) return;
      // A reload can invalidate the context between the check and the write.
      await chrome.storage.local.set({ gmgnHoldingSignalSyncState: state });
    } catch {
      // 扩展上下文失效不影响提醒主链路
    }
  }

  function requestGmgnHoldingSignalConfig() {
    return new Promise((resolve) => {
      if (!document.documentElement) return resolve({ ok: false, reason: 'unavailable', stage: 'document' });
      let settled = false;
      const finish = (result) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timeout);
        document.removeEventListener(GMGN_HOLDING_CONFIG_RESULT_EVENT, onResult);
        resolve(result);
      };
      const onResult = () => {
        try {
          const raw = document.documentElement.getAttribute(GMGN_HOLDING_CONFIG_RESULT_ATTRIBUTE);
          finish(raw ? JSON.parse(raw) : { ok: false, reason: 'unavailable', stage: 'missing-result' });
        } catch {
          finish({ ok: false, reason: 'unavailable', stage: 'invalid-result' });
        }
      };
      const timeout = window.setTimeout(
        () => finish({ ok: false, reason: 'unavailable', stage: 'timeout' }),
        16000,
      );
      document.addEventListener(GMGN_HOLDING_CONFIG_RESULT_EVENT, onResult);
      document.dispatchEvent(new Event(GMGN_HOLDING_CONFIG_REQUEST_EVENT));
    });
  }

  async function syncGmgnHoldingSignalConfig(force = false) {
    if (!chrome.runtime?.id) return null;
    if (gmgnHoldingSignalInflight) return gmgnHoldingSignalInflight;
    if (settings.enableHoldingSurge === false || settings.holdingSurgeFollowApp !== true || !isTabVisibleForHolding()) return null;
    const now = Date.now();
    const waitMs = gmgnHoldingSignalConfig.loaded
      ? GMGN_HOLDING_SIGNAL_SYNC_MS : GMGN_HOLDING_SIGNAL_RETRY_MS;
    if (!force && now - gmgnHoldingSignalAttemptAt < waitMs) return null;
    gmgnHoldingSignalAttemptAt = now;
    gmgnHoldingSignalInflight = (async () => {
      try {
        const result = await requestGmgnHoldingSignalConfig();
        if (!chrome.runtime?.id) return null;
        if (settings.holdingSurgeFollowApp !== true || settings.enableHoldingSurge === false) return null;
        const parsed = result?.ok ? parseGmgnHoldingSignalConfig(result.data) : null;
        if (!parsed) {
          saveGmgnHoldingSignalSyncState({
            synced: false,
            reason: result?.reason === 'login-required' ? 'login-required' : 'unavailable',
            detail: String(result?.stage || ''),
            status: Number(result?.status) || 0,
            attemptedAt: Date.now(),
            lastSyncedAt: gmgnHoldingSignalConfig.at || 0,
          });
          return null;
        }

        const previous = gmgnHoldingSignalConfig.byChain;
        const next = new Map(Object.entries(parsed));
        gmgnHoldingSignalConfig = { loaded: true, byChain: next, at: Date.now() };
        // 开关发生变化时重建该链的价格档位，避免刚打开提醒就沿用旧档位误报。
        for (const key of holdingAlertLevel.keys()) {
          const chain = key.split(':', 1)[0];
          if (previous.get(chain) !== next.get(chain)) holdingAlertLevel.delete(key);
        }
        saveGmgnHoldingSignalSyncState({
          synced: true,
          source: 'gmgn-app',
          enabledChains: [...next].filter(([, enabled]) => enabled).map(([chain]) => chain),
          disabledChains: [...next].filter(([, enabled]) => !enabled).map(([chain]) => chain),
          attemptedAt: gmgnHoldingSignalConfig.at,
          lastSyncedAt: gmgnHoldingSignalConfig.at,
        });
        return parsed;
      } catch (error) {
        saveGmgnHoldingSignalSyncState({
          synced: false,
          reason: 'unavailable',
          detail: String(error?.message || error?.name || 'exception').slice(0, 120),
          status: 0,
          attemptedAt: Date.now(),
          lastSyncedAt: gmgnHoldingSignalConfig.at || 0,
        });
        return null;
      }
    })().finally(() => { gmgnHoldingSignalInflight = null; });
    return gmgnHoldingSignalInflight;
  }

  function holdingKey(chain, address) {
    const normalizedChain = String(chain || '').trim().toLowerCase();
    const normalizedAddress = normalizeWalletAddress(String(address || ''));
    return normalizedChain && normalizedAddress ? `${normalizedChain}:${normalizedAddress}` : '';
  }

  // Page-local ledger. A complete response replaces ONLY its own wallet batch.
  // An incomplete response cannot prove a missing position was sold.
  const nativeHoldingChains = new Map();
  const nativeHoldingStreams = new Set();
  const holdingPriceSamples = new Map();
  const HOLDING_FRESH_MS = 90000;
  function configureHoldingSource(reset = false) {
    if (settings.enableHoldingSurge === false || reset) {
      nativeHoldingChains.clear();
      nativeHoldingStreams.clear();
      holdingWatchMap.clear();
      holdingQuotes.clear();
      holdingPriceSamples.clear();
      holdingAlertBasis.clear();
      holdingAlertLevel.clear();
      holdingAlertedAt.clear();
      gmgnHoldingSignalConfig = { loaded: false, byChain: new Map(), at: 0 };
      gmgnHoldingSignalAttemptAt = 0;
      if (reset) document.dispatchEvent(new CustomEvent('gdh-holding-watch', { detail: 'off' }));
    }
    document.dispatchEvent(new CustomEvent('gdh-holding-watch', {
      detail: settings.enableHoldingSurge === false ? 'off' : 'on',
    }));
  }

  window.addEventListener('storage', e => {
    if (e.key === null || (e.key === 'tgInfo' && !e.newValue)) configureHoldingSource(true);
  });

  function beginHoldingBatch(event) {
    const { request, hybrid, at } = event;
    if (!Number.isSafeInteger(request) || !Number.isFinite(at) || !Array.isArray(event.scopes)) return;
    for (const { chain, wallets } of event.scopes) {
      if (!/^[a-z0-9]{2,20}$/.test(chain) || !Array.isArray(wallets) || !wallets.length ||
          wallets.length > 250 || !wallets.every(w => Number.isSafeInteger(w) && w > 0)) continue;
      let state = nativeHoldingChains.get(chain);
      if (!state) {
        state = { wallets: new Map(), keys: new Set() };
        nativeHoldingChains.set(chain, state);
      }
      // CrossChainHoldingStore sends chunks of ten in the same synchronous burst.
      // A new selection (including a smaller one) must not inherit the previous set.
      const append = hybrid && state.hybrid && state.lastBatchSize === 10 &&
        at >= state.startedAt && at - state.startedAt < 1000 && wallets.every(w => !state.wallets.has(w));
      state.table = false;
      state.lastBatchSize = wallets.length;
      if (!append) {
        state.previous = state.wallets;
        state.wallets = new Map();
        state.startedAt = at;
        state.hybrid = hybrid;
      }
      for (const id of wallets) {
        const old = state.previous?.get(id);
        state.wallets.set(id, {
          rows: old?.rows || new Map(), request, pending: true, at: 0, failed: false, partial: false,
        });
      }
    }
  }

  // Compare complete selections, never just the first ten wallets of a refresh.
  // While any batch is pending, holdingSourceStatus() suspends alerts.
  function finishHoldingBatch(chain, state) {
    if ([...state.wallets.values()].some(w => w.pending)) return;
    const previous = state.previous;
    if (previous && (previous.size !== state.wallets.size || [...state.wallets.keys()].some(id => !previous.has(id)))) {
      for (const key of state.keys) resetHoldingKey(key);
    }
    rebuildHoldingWatch(chain);
  }

  function nativePosition(row, previous, request, update) {
    if (row.balance == null || row.balance === '' || !Number.isFinite(+row.balance) || +row.balance < 0) return null;
    const block = Number(row.block) || 0;
    const index = Number(row.index) || 0;
    // Keep tombstones for zero balances, including when an older HTTP result arrives last.
    if (previous) {
      if (block && block < previous.block) return previous;
      if (update && !block && previous.block && previous.balance === 0) return previous;
      if (!update && previous.updateDuring === request && (!block || block <= previous.block)) return previous;
      if (update && block && block === previous.block && index < previous.index) return previous;
    }
    const { balance, average } = holdingCostFromApi(row);
    return { balance, average, symbol: String(row.symbol || previous?.symbol || '').slice(0, 32),
      block, index, updateDuring: update ? request : 0 };
  }

  // This fallback covers the loaded part of PositionView only. An API batch
  // always takes precedence; table turnover must not undo a streamed sale.
  function applyPositionView(event) {
    if (!Array.isArray(event.chains) || !Number.isSafeInteger(event.request)) return;
    const seen = new Set();
    for (const { chain, rows } of event.chains) {
      if (!/^[a-z0-9]{2,20}$/.test(chain) || !Array.isArray(rows)) continue;
      const state = nativeHoldingChains.get(chain);
      if (state && !state.table) continue;
      const wallets = [...new Set(rows.map(r => r.wallet))];
      if (!wallets.length || wallets.length > 250 || !wallets.every(w => Number.isSafeInteger(w) && w > 0)) continue;
      seen.add(chain);
      const request = event.request;
      beginHoldingBatch({ request, at: event.at, scopes: [{ chain, wallets }] });
      const current = nativeHoldingChains.get(chain);
      current.table = true;
      applyHoldingSnapshot(current, { chain, request, rows });
    }
    for (const [chain, state] of nativeHoldingChains) {
      if (!state.table || seen.has(chain)) continue;
      for (const key of state.keys) { resetHoldingKey(key); holdingWatchMap.delete(key); }
      nativeHoldingChains.delete(chain);
    }
  }

  function applyHoldingSnapshot(state, event) {
    const batch = [...state.wallets].filter(([, w]) => w.request === event.request && w.pending);
    if (!batch.length) return; // late response from another selection
    const rows = new Map(batch.map(([id]) => [id, new Map()]));
    let partial = !!event.partial;
    if (!Array.isArray(event.rows) || event.failed) {
      for (const [, w] of batch) { w.pending = false; w.failed = true; }
      for (const key of state.keys) resetHoldingKey(key);
      return finishHoldingBatch(event.chain, state);
    }
    for (const row of event.rows) {
      const target = rows.get(row.wallet);
      const address = normalizeWalletAddress(row.address);
      if (!target || !address) { partial = true; continue; }
      const prev = target.get(address) || state.wallets.get(row.wallet).rows.get(address);
      // A rendered row has no per-wallet block. It cannot reverse a newer live update.
      const position = state.table && prev?.updateDuring ? prev : nativePosition(row, prev, event.request, false);
      if (position) target.set(address, position);
      else partial = true;
    }
    for (const [id, w] of batch) {
      const next = rows.get(id);
      for (const [address, prev] of w.rows) {
        if (next.has(address)) continue;
        if (prev.updateDuring === event.request) next.set(address, prev);
        else if (partial && prev.balance > 0) next.set(address, { ...prev, unverified: true });
      }
      Object.assign(w, { pending: false, partial, rows: next, at: Date.now(), disconnected: false });
    }
    finishHoldingBatch(event.chain, state);
  }

  function applyHoldingUpdate(state, event) {
    const w = state.wallets.get(event.wallet);
    if (!w || !Array.isArray(event.rows)) return;
    const changed = new Set();
    for (const row of event.rows) {
      const address = normalizeWalletAddress(row.address);
      if (!address || row.advance) continue; // projected balances are not confirmations
      const prev = w.rows.get(address);
      const position = nativePosition(row, prev, w.request, true);
      if (!position || position === prev) continue;
      w.rows.set(address, position);
      changed.add(address);
    }
    if (![...state.wallets.values()].some(w => w.pending)) {
      for (const address of changed) updateHoldingTotal(event.chain, state, address);
    }
  }

  function resetHoldingKey(key) {
    holdingAlertedAt.delete(key);
    holdingAlertLevel.delete(key);
    holdingAlertBasis.delete(key);
    holdingQuotes.delete(key);
    holdingPriceSamples.delete(key);
  }

  function updateHoldingTotal(chain, state, address) {
    const key = holdingKey(chain, address);
    const old = holdingWatchMap.get(key);
    let balance = 0, weighted = 0, missingCost = false, unverified = false, symbol = '';
    for (const w of state.wallets.values()) {
      const item = w.rows.get(address);
      if (!item?.balance) continue;
      balance += item.balance;
      if (item.unverified) unverified = true;
      if (!item.average) missingCost = true;
      else weighted += item.balance * item.average;
      if (!symbol && item.symbol) symbol = item.symbol;
    }
    if (!balance) {
      state.keys.delete(key);
      holdingWatchMap.delete(key);
      if (old) resetHoldingKey(key);
      return;
    }
    const cost = missingCost ? 0 : weighted / balance;
    if (!old || holdingCostMateriallyChanged(old.cost, cost) || (!!old.cost !== !!cost) ||
        old.unverified !== unverified) resetHoldingKey(key);
    state.keys.add(key);
    holdingWatchMap.set(key, { chain, address, balance, symbol, cost, unverified });
  }

  function rebuildHoldingWatch(chain) {
    const state = nativeHoldingChains.get(chain);
    const addresses = new Set([...state.keys].map(k => holdingWatchMap.get(k).address));
    for (const w of state.wallets.values()) for (const address of w.rows.keys()) addresses.add(address);
    for (const address of addresses) updateHoldingTotal(chain, state, address);
  }

  function holdingSourceStatus(chain, state, now) {
    let partial = false;
    for (const [id, w] of state.wallets) {
      if (w.failed || w.pending || w.disconnected ||
          (now - w.at > HOLDING_FRESH_MS && !nativeHoldingStreams.has(chain + ':' + id))) return 'stale';
      if (w.partial) partial = true;
    }
    return partial ? 'partial' : 'ok';
  }

  function confirmedHolding(chain, key) {
    const meta = holdingWatchMap.get(key);
    const state = nativeHoldingChains.get(chain);
    if (!meta || !state || !state.keys.has(key) || meta.unverified || !(meta.balance > 0)) return false;
    const status = holdingSourceStatus(chain, state, Date.now());
    return status === 'ok' || (status === 'partial' && state.wallets.size === 1);
  }

  document.addEventListener('gdh-native-positions', (event) => {
    if (settings.enableHoldingSurge === false || typeof event.detail !== 'string' || event.detail.length > 2097152) return;
    try {
      const data = JSON.parse(event.detail);
      if (data.type === 'table') return applyPositionView(data);
      if (data.type === 'start') return beginHoldingBatch(data);
      if (data.type === 'quotes') {
        for (const item of data.items) {
          const key = holdingKey(item.chain, item.address);
          if (data.at >= (holdingQuotes.get(key)?.at || 0) && Date.now() - data.at < HOLDING_FRESH_MS) {
            handleHoldingPriceUpdate(item);
          }
        }
        return;
      }
      const { chain, wallet } = data;
      const state = nativeHoldingChains.get(chain);
      if (data.type === 'stream') {
        const pair = chain + ':' + wallet;
        if (data.active) nativeHoldingStreams.add(pair);
        else {
          nativeHoldingStreams.delete(pair);
          const w = state?.wallets.get(wallet);
          if (w) {
            w.disconnected = true;
            for (const key of state.keys) resetHoldingKey(key);
          }
        }
      } else if (state && data.type === 'snapshot') applyHoldingSnapshot(state, data);
      else if (state && data.type === 'update') applyHoldingUpdate(state, data);
    } catch { /* Malformed page data is not evidence of a balance change. */ }
  });

  // The popup receives aggregate counts only. Do not send wallets, CAs or balances.
  function holdingSurgeHealth() {
    const ids = new Set(), chains = [];
    const now = Date.now();
    let watched = 0, priceReady = 0, missingCost = 0, stale = false, partial = false;
    for (const [chain, state] of nativeHoldingChains) {
      const status = holdingSourceStatus(chain, state, now);
      const row = { chain, wallets: state.wallets.size, watched: state.keys.size, priceReady: 0, missingCost: 0,
        muted: !holdingSignalAllowed(chain), stale: status === 'stale', partial: status === 'partial' };
      for (const id of state.wallets.keys()) ids.add(id);
      for (const key of state.keys) {
        const meta = holdingWatchMap.get(key), quote = holdingQuotes.get(key);
        if (!(meta.cost > 0)) row.missingCost++;
        if (!row.muted && !row.stale && !meta.unverified && !(row.partial && row.wallets > 1) &&
            quote && now - quote.at <= HOLDING_FRESH_MS && Number.isFinite(quote.pct5m) &&
            meta.cost > 0 && holdingAlertLevel.has(key)) row.priceReady++;
      }
      stale ||= row.stale;
      partial ||= row.partial;
      watched += row.watched;
      priceReady += row.priceReady;
      missingCost += row.missingCost;
      chains.push(row);
    }
    const fromTable = [...nativeHoldingChains.values()].some(s => s.table);
    const result = { ok: true, wallets: ids.size, watched, priceReady, partial: partial || stale || fromTable, chains };
    const report = (status, hint) => ({ ...result, status, hint });
    if (settings.enableHoldingSurge === false) return report('off', '持仓暴涨提醒已关闭');
    if (!ids.size) return report('missing-panel', '请打开 GMGN 持仓面板，选择要监控的钱包和链');
    if (stale) return report('partial', '部分持仓数据未更新，请保持持仓面板打开并检查连接');
    if (partial) return report('partial', '原生列表未返回完整持仓，未确认的仓位暂停提醒');
    if (!watched) return report('empty', '已加载的钱包暂无正余额持仓');
    if (chains.every(c => c.muted || !c.watched)) return report('muted', '这些链的提醒已在 GMGN App 关闭');
    if (fromTable) return report('partial', '仅统计原生面板已加载的持仓 · ' + priceReady + ' 个已就绪，未收到有效行情的不提醒');
    if (missingCost) return report('partial', missingCost + ' 个持仓缺少成本，暂不提醒');
    if (chains.some(c => c.muted && c.watched)) return report('partial', '部分链已在 GMGN App 静音');
    if (priceReady < watched) return report('waiting', '等待原生行情 · 建议在持仓面板按持仓价值排序');
    return report('ready', '已加载的持仓均可提醒');
  }

  chrome.runtime.onMessage.addListener((message, _sender, reply) => {
    if (message?.type === 'holding-surge-health') reply(holdingSurgeHealth());
    if (message?.type === 'holding-native-show' && !document.hidden && settings.enableHoldingSurge !== false
        && message.item?.tag === '持仓暴涨' && /^\/[a-z0-9]+\/token\/[A-Za-z0-9]+$/.test(message.item.href)) {
      showRemindCard({ ...message.item, tagText: message.item.tag, inHistory: true });
      reply({ shown: true });
    }
  });

  function holdingCostFromApi(hit) {
    const positive = (value) => {
      const n = Number(value);
      return Number.isFinite(n) && n > 0 ? n : 0;
    };
    const nonNegative = (value) => {
      const n = Number(value);
      return Number.isFinite(n) && n >= 0 ? n : 0;
    };
    const balance = positive(hit?.balance);
    const amount = positive(hit?.accu_amount);
    const cost = positive(hit?.accu_cost);
    const average = amount && cost ? (cost + nonNegative(hit?.accu_fee)) / amount : positive(hit?.avg_cost);
    return { balance, average: balance ? positive(average) : 0 };
  }

  function holdingCostChange(price, cost) {
    const now = Number(price);
    const base = Number(cost);
    return now > 0 && base > 0 ? ((now - base) / base) * 100 : NaN;
  }

  function holdingFiveMinuteChange(update, price) {
    const now = Number(price);
    const base = Number(update?.price5m ?? update?.p5m ?? update?.price_5m);
    if (now > 0 && base > 0) return ((now - base) / base) * 100;
    const fallback = Number(update?.pct5m ?? update?.pcp5m ?? update?.price_change_percent5m ?? update?.price_change_percent_5m ?? NaN);
    return Number.isFinite(fallback) ? fallback : NaN;
  }

  function holdingCostMateriallyChanged(previous, next) {
    const before = Number(previous);
    const after = Number(next);
    if (!(after > 0)) return false;
    if (!(before > 0)) return true;
    return Math.abs(after - before) / before >= 0.001;
  }

  function formatPriceShort(value) {
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) return '';
    if (n >= 1) return `$${n.toFixed(4).replace(/0+$/, '').replace(/\.$/, '')}`;
    return `$${n.toPrecision(4)}`;
  }

  function holdingSurgeDecision(previousLevel, pct, threshold, cooldownReady, fiveMinuteRising) {
    const level = Math.floor((Number(pct) + 1e-9) / Number(threshold));
    const previous = Number.isFinite(previousLevel) ? previousLevel : null;
    if (!Number.isFinite(level)) return { nextLevel: previous ?? 0, alert: false };
    if (previous === null) {
      return { nextLevel: fiveMinuteRising ? Math.max(level, 0) : 0, alert: false };
    }
    if (level <= 0) return { nextLevel: 0, alert: false };
    // 五分钟涨幅未达门槛时不消耗新档位。两项同时达标后再提醒。
    if (!fiveMinuteRising) return { nextLevel: previous, alert: false };
    if (level <= previous || !cooldownReady) return { nextLevel: previous, alert: false };
    return { nextLevel: level, alert: true };
  }

  // When GMGN sends price-only increments, build a rolling reference from actual
  // native ticks. Never synthesize a five-minute change from the first quote.
  function nativeFiveMinutePrice(key, now, price, provided, hasNativePercent) {
    let samples = holdingPriceSamples.get(key);
    if (!samples) holdingPriceSamples.set(key, samples = []);
    if (!samples.length || now - samples[samples.length - 1].at >= 5000) samples.push({ at: now, price });
    while (samples.length && samples[0].at < now - 330000) samples.shift();
    if (provided > 0 && Number.isFinite(provided)) return provided;
    // A real percentage (including zero) takes priority over a sampled price.
    if (hasNativePercent) return NaN;
    for (let i = samples.length - 1; i >= 0; i--) {
      if (samples[i].at <= now - 300000) return samples[i].price;
    }
    return NaN;
  }

  function handleHoldingPriceUpdate(update) {
    if (settings.enableHoldingSurge === false) return;
    if (settings.holdingSurgeFollowApp === true && !gmgnHoldingSignalConfig.loaded && gmgnHoldingSignalInflight) return;
    const chain = String(update?.chain || '').trim().toLowerCase();
    const address = normalizeWalletAddress(update?.address);
    const key = holdingKey(chain, address);
    if (!holdingSignalAllowed(chain) || !confirmedHolding(chain, key)) return;
    const meta = holdingWatchMap.get(key);
    const price = Number(update.price);
    if (!Number.isFinite(price) || price <= 0) return;
    const now = Date.now();
    const old = holdingQuotes.get(key);
    if (old && now - old.at > HOLDING_FRESH_MS) {
      holdingAlertLevel.delete(key);
      holdingPriceSamples.delete(key);
    }
    const price5m = nativeFiveMinutePrice(key, now, price, Number(update.price5m), Number.isFinite(update.pct5m));
    const pct5m = holdingFiveMinuteChange({ ...update, price5m }, price);
    const quote = { price, price5m, pct5m, at: now };
    holdingQuotes.set(key, quote);
    if (!(meta?.cost > 0) || !Number.isFinite(pct5m)) return;
    const pct = holdingCostChange(price, meta.cost);
    if (!Number.isFinite(pct)) return;
    const threshold = Math.max(5, Number(settings.holdingSurgeThreshold) || 20);
    const min5m = Math.max(1, Number(settings.holdingSurge5mThreshold) || 5);
    const levelKey = 'cost:' + threshold + ':' + min5m;
    if (holdingAlertBasis.get(key) !== levelKey) {
      holdingAlertLevel.delete(key);
      holdingAlertBasis.set(key, levelKey);
    }
    const decision = holdingSurgeDecision(holdingAlertLevel.get(key), pct, threshold,
      now - (holdingAlertedAt.get(key) || 0) >= holdingCooldownMs(), pct5m + 1e-9 >= min5m);
    holdingAlertLevel.set(key, decision.nextLevel);
    if (!decision.alert) return;
    holdingAlertedAt.set(key, now);
    const item = {
      href: '/' + chain + '/token/' + address, dir: 'up', bell: '🚀', tag: '持仓暴涨',
      symbol: meta.symbol || address.slice(0, 6) + '…' + address.slice(-4),
      label: chain.toUpperCase() + ' · 成本 / 5分钟',
      value: '成本 +' + pct.toFixed(1) + '% · '
        + '5m +' + pct5m.toFixed(1) + '%  ' + formatPriceShort(price),
    };
    // The worker serializes duplicate alerts across GMGN tabs. Even a background
    // tab can keep history when it receives real updates, without opening a tab.
    try {
      chrome.runtime.sendMessage({ type: 'holding-native-alert', item, pct, pct5m, hidden: document.hidden }, result => {
        if (chrome.runtime.lastError || !result?.accepted || result.forwarded || document.hidden || settings.enableHoldingSurge === false ||
            !holdingSignalAllowed(chain) || !confirmedHolding(chain, key) || holdingAlertedAt.get(key) !== now) return;
        showRemindCard({ ...item, tagText: item.tag, inHistory: true });
      });
    } catch { /* extension unloaded */ }
  }

  document.addEventListener('gdh-token-stat', () => {
    const raw = document.documentElement?.getAttribute('data-gdh-token-stat') || '';
    if (!raw || settings.enableHoldingSurge === false) return;
    try {
      const items = JSON.parse(raw);
      if (Array.isArray(items)) items.forEach(handleHoldingPriceUpdate);
    } catch { /* ignore invalid packets */ }
  });

  function isTabVisibleForHolding() {
    return document.visibilityState === 'visible';
  }

  function scanHoldingSurge() {
    // No polling: only the optional App mute-setting sync is allowed on demand.
    if (settings.enableHoldingSurge !== false && settings.holdingSurgeFollowApp === true &&
        !gmgnHoldingSignalAttemptAt && isTabVisibleForHolding()) {
      syncGmgnHoldingSignalConfig().catch(() => {});
    }
  }

  function scanRemindToasts() {
    if (settings.enableRemindAlert === false) {
      document.querySelectorAll('[data-gdh-remind-taken="1"]').forEach(restoreRemindToast);
      // 价位提醒与持仓暴涨共用容器，关闭前者不能把后者一起清掉。
      remindContainer?.querySelectorAll('.gdh-remind-card:not([data-gdh-holding-surge]):not([data-gdh-graduated])').forEach((card) => card.remove());
      if (!remindContainer?.children.length) {
        remindContainer?.remove();
        remindContainer = null;
      }
      return;
    }
    document.querySelectorAll(REMIND_TOAST_SELECTOR).forEach((node) => {
      const saved = remindToastState.get(node);
      try {
        const info = remindInfoFromToast(node);
        if (!info.raw || (info.label && !info.value)) {
          if (saved) restoreRemindToast(node);
          return;
        }
        const key = JSON.stringify([info.href, info.dir, info.symbol, info.label, info.value || info.raw]);
        if (saved?.key === key) return;
        showRemindCard(info);
        // 原生组件会复用同一节点，只在对应提醒成功显示后收起。
        remindToastState.set(node, { key, display: saved?.display ?? node.style.display,
          priority: saved?.priority ?? node.style.getPropertyPriority('display') });
        node.dataset.gdhRemindTaken = '1';
        node.style.setProperty('display', 'none', 'important');
      } catch {
        if (saved) restoreRemindToast(node);
      }
    });
  }

  function scanFrontrunLightning() {
    if (settings.hideLightningTrade !== true) {
      document
        .querySelectorAll('[data-gdh-hidden-lightning="1"]')
        .forEach(restoreFrontrunHost);
      return;
    }
    document.querySelectorAll(FRONTRUN_LIGHTNING_SELECTOR).forEach(hideFrontrunHost);
    // 兼容旧识别路径：frontrun-csui 容器内文案含"闪电交易"的一并隐藏。
    document.querySelectorAll('frontrun-csui').forEach((host) => {
      try {
        const shadow = host.shadowRoot;
        if (!shadow) return;
        const isLightning = (shadow.textContent || '').includes('闪电交易');
        if (isLightning) hideFrontrunHost(host);
        else if (host.dataset.gdhHiddenLightning === '1') restoreFrontrunHost(host);
      } catch {
        // 第三方结构变化时静默跳过
      }
    });
  }

  // ---- 新宣言弹窗提醒 ----
  const MANI_SEEN_MAX = 500;
  const MANI_SEEN_STORE_KEY = 'maniSeenKeys';
  const MANI_TOAST_MS = 12000;
  const MANI_TOAST_MAX = 3;
  const MANI_BASELINE_FAILSAFE_MS = 8000;
  const maniSeen = new Set();
  let maniSeenLoaded = false;
  let maniSeenSaveTimer = 0;
  let maniBaselineDone = false;
  let maniRailFirstSeenAt = 0;
  let maniContainer = null;

  function maniKeyFromChip(chip) {
    const ulid = chip.dataset.gdhManiUlid || '';
    if (ulid) return ulid;
    const href = chip.getAttribute('href') || '';
    const token = normalizeAddress(
      chip.dataset.gdhManiToken || (href.match(/\/token\/(0x[a-fA-F0-9]{40})/) || [])[1] || '',
    );
    if (!token) return '';
    return `${token}|${chip.dataset.gdhCallerHandle || ''}`;
  }

  function trimManiSeen() {
    if (maniSeen.size <= MANI_SEEN_MAX) return;
    const iterator = maniSeen.values();
    for (let extra = maniSeen.size - MANI_SEEN_MAX; extra > 0; extra -= 1) {
      maniSeen.delete(iterator.next().value);
    }
  }

  // 已见宣言持久化：新页面/新标签页不再把旧宣言当新宣言重复弹。
  function scheduleManiSeenSave() {
    if (maniSeenSaveTimer) return;
    maniSeenSaveTimer = window.setTimeout(() => {
      maniSeenSaveTimer = 0;
      try {
        chrome.storage.local.set({ [MANI_SEEN_STORE_KEY]: [...maniSeen] });
      } catch {
        // context invalidated — 忽略
      }
    }, 400);
  }

  // 合并其他标签页写入的已见集合；不回写，避免多标签互相触发循环。
  function mergeManiSeenKeys(keys) {
    if (!Array.isArray(keys)) return;
    keys.forEach((key) => {
      if (typeof key === 'string' && key) maniSeen.add(key);
    });
    trimManiSeen();
  }

  function rememberManiKey(key) {
    maniSeen.add(key);
    trimManiSeen();
    scheduleManiSeenSave();
  }

  function manifestoTokenHref(chip) {
    const href = chip.getAttribute('href') || '';
    if (/\/token\/0x[a-fA-F0-9]{40}/.test(href)) return href;
    const token = normalizeAddress(chip.dataset.gdhManiToken);
    return token ? `/bsc/token/${token}` : '';
  }

  function ensureManiContainer() {
    if (maniContainer && document.contains(maniContainer)) return maniContainer;
    maniContainer = document.createElement('div');
    maniContainer.className = 'gdh-mani-toast-container';
    document.body.appendChild(maniContainer);
    return maniContainer;
  }

  /**
   * 0.13.0：宣言卡片统一渲染（居中弹窗 + 宣言列表共用），样式对齐 GMGN
   * 官方宣言悬浮卡：头像 / 名字 / 认证√ / 倍数 / 时间 / 正文 / 代币行。
   */
  function buildManiCard(info) {
    const frag = document.createDocumentFragment();

    const head = document.createElement('div');
    head.className = 'gdh-mani-card__head';
    if (info.avatar) {
      const avatar = document.createElement('img');
      avatar.className = 'gdh-mani-card__avatar';
      avatar.src = info.avatar;
      avatar.alt = '';
      avatar.referrerPolicy = 'no-referrer';
      head.appendChild(avatar);
    }
    const main = document.createElement('div');
    main.className = 'gdh-mani-card__main';
    const nameRow = document.createElement('div');
    nameRow.className = 'gdh-mani-card__namerow';
    const nameEl = document.createElement('strong');
    nameEl.className = 'gdh-mani-card__name';
    nameEl.textContent = info.name || info.handle || '匿名';
    nameRow.appendChild(nameEl);
    if (info.verified) {
      const check = document.createElement('span');
      check.className = 'gdh-mani-card__verified';
      check.textContent = '✔';
      check.setAttribute('aria-label', '认证');
      nameRow.appendChild(check);
    }
    const mult = Number(info.multiplier);
    if (Number.isFinite(mult) && mult > 0) {
      const multEl = document.createElement('span');
      multEl.className = 'gdh-mani-card__mult';
      multEl.textContent = `${mult.toFixed(1).replace(/\.0$/, '')}x`;
      nameRow.appendChild(multEl);
    }
    main.appendChild(nameRow);
    if (info.handle) {
      const handleEl = document.createElement('div');
      handleEl.className = 'gdh-mani-card__handle';
      handleEl.textContent = `@${info.handle}`;
      main.appendChild(handleEl);
    }
    head.appendChild(main);
    const timeMs = Number(info.timeMs);
    if (Number.isFinite(timeMs) && timeMs > 0) {
      const timeEl = document.createElement('span');
      timeEl.className = 'gdh-mani-card__time';
      timeEl.textContent = formatRelTime(timeMs);
      head.appendChild(timeEl);
    }
    frag.appendChild(head);

    if (info.text) {
      const textEl = document.createElement('div');
      textEl.className = 'gdh-mani-card__text';
      textEl.textContent = info.text;
      frag.appendChild(textEl);
    }

    const foot = document.createElement('div');
    foot.className = 'gdh-mani-card__foot';
    const symbolEl = document.createElement('strong');
    symbolEl.className = 'gdh-mani-card__symbol';
    symbolEl.textContent = info.symbol || '代币';
    foot.appendChild(symbolEl);
    if (info.usd) {
      const usdEl = document.createElement('span');
      usdEl.className = 'gdh-mani-card__usd';
      usdEl.textContent = `$${info.usd}`;
      foot.appendChild(usdEl);
    }
    const hint = document.createElement('span');
    hint.className = 'gdh-mani-card__hint';
    hint.textContent = '点击进入代币页 →';
    foot.appendChild(hint);
    frag.appendChild(foot);

    return frag;
  }

  function maniInfoFromChip(chip) {
    return {
      avatar: chip.dataset.gdhManiAvatar || '',
      name: chip.dataset.gdhCallerName || '',
      handle: chip.dataset.gdhCallerHandle || '',
      verified: chip.dataset.gdhManiVerified === '1',
      multiplier: chip.dataset.gdhManiMult || '',
      timeMs: chip.dataset.gdhManiTime || '',
      text: chip.dataset.gdhManiText || '',
      symbol: chip.dataset.gdhManiSymbol || '',
      usd: chip.dataset.gdhManiUsd || '',
    };
  }

  function showManifestoToast(chip) {
    const href = manifestoTokenHref(chip);
    if (!href) return;

    const container = ensureManiContainer();
    while (container.children.length >= MANI_TOAST_MAX) {
      container.firstElementChild.remove();
    }

    const toast = document.createElement('div');
    toast.className = 'gdh-mani-toast';
    toast.appendChild(buildManiCard(maniInfoFromChip(chip)));

    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'gdh-mani-toast__close';
    close.textContent = '×';
    close.title = '关闭';
    toast.appendChild(close);

    let dismissTimer = 0;
    const dismiss = () => {
      window.clearTimeout(dismissTimer);
      toast.remove();
      if (maniContainer && !maniContainer.children.length) {
        maniContainer.remove();
        maniContainer = null;
      }
    };
    const arm = () => {
      window.clearTimeout(dismissTimer);
      dismissTimer = window.setTimeout(dismiss, MANI_TOAST_MS);
    };
    close.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      dismiss();
    });
    toast.addEventListener('mouseenter', () => window.clearTimeout(dismissTimer));
    toast.addEventListener('mouseleave', arm);
    toast.addEventListener('click', () => {
      dismiss();
      // 原 chip 还在就代理点击（走 GMGN 自己的 SPA 路由），否则整页跳转。
      if (chip.isConnected) chip.click();
      else gdhSpaNavigate(href);
    });
    arm();
    container.appendChild(toast);
  }

  // ---- 喊单窗"宣言"标签页：按时间倒序列出当前宣言 ----
  const MANI_LIST_REFRESH_MS = 30000;
  const MANI_LIST_STALE_MS = 15000;
  let maniListOpen = false;
  let maniListTimer = 0;
  let maniListLoading = false;
  let maniListCache = { at: 0, list: [] };

  function formatRelTime(ms) {
    const diff = Math.max(0, Date.now() - Number(ms));
    if (diff < 60e3) return `${Math.max(1, Math.floor(diff / 1e3))}秒前`;
    if (diff < 3600e3) return `${Math.floor(diff / 60e3)}分钟前`;
    if (diff < 86400e3) return `${Math.floor(diff / 3600e3)}小时前`;
    return `${Math.floor(diff / 86400e3)}天前`;
  }

  async function fetchManifestoSnapshot() {
    if (maniListLoading) return;
    maniListLoading = true;
    try {
      const res = await fetch(
        `https://gmgn.ai/api/v1/notification/callout/declaration/global_snapshot?${DEV_ATH_QS}&chains=bsc`,
        { credentials: 'include' },
      );
      const body = await res.json().catch(() => null);
      if (res.ok && body?.code === 0 && Array.isArray(body.data?.list)) {
        maniListCache = { at: Date.now(), list: body.data.list };
      }
    } catch {
      // 网络失败保留旧缓存
    }
    maniListLoading = false;
    if (maniListOpen) scheduleScan();
  }

  function stopManiListTimer() {
    if (maniListTimer) {
      window.clearInterval(maniListTimer);
      maniListTimer = 0;
    }
  }

  function manifestoItemBlocked(item) {
    return isCallerBlocked({
      wallet: normalizeAddress(item.call_wallet),
      handle: normalizeHandle(item.twitter_username),
    });
  }

  function renderManifestoListModal(modal) {
    const items = [...maniListCache.list]
      .filter((item) => !manifestoItemBlocked(item))
      .sort((a, b) => Number(b.create_time) - Number(a.create_time));
    const key = `${maniListCache.at}|${items.map((it) => it.ulid || it.id).join(',')}|${Math.floor(Date.now() / MANI_LIST_REFRESH_MS)}`;
    if (modal.dataset.gdhManiListKey === key) return;
    modal.dataset.gdhManiListKey = key;

    const list = modal.querySelector('.gdh-mani-list__items');
    list.replaceChildren();
    if (!items.length) {
      const empty = document.createElement('div');
      empty.className = 'gdh-mani-list__empty';
      empty.textContent = maniListCache.at ? '当前没有宣言' : '加载中…';
      list.appendChild(empty);
      return;
    }

    for (const item of items) {
      const token = normalizeAddress(item.call_token);
      if (!token) continue;
      const row = document.createElement('a');
      row.className = 'gdh-mani-list__item';
      row.href = `/bsc/token/${token}`;
      row.appendChild(buildManiCard({
        avatar: /^https:\/\//.test(String(item.wallet_avatar || '')) ? item.wallet_avatar : '',
        name: String(item.twitter_name || '').trim(),
        handle: String(item.twitter_username || '').trim(),
        verified: String(item.is_blue_verified) === 'true',
        multiplier: item.multiplier,
        timeMs: item.create_time,
        text: String(item.call_thesis?.source_content || '').trim(),
        symbol: String(item.token_symbol || '代币').slice(0, 24),
        usd: item.amount_usd || '',
      }));

      row.addEventListener('click', (event) => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.button === 1) return;
        event.preventDefault();
        event.stopPropagation();
        maniListOpen = false;
        scheduleScan();
        // 宣言栏里同 ulid 的 chip 还在就代理点击（SPA 路由），否则整页跳转。
        const chip = item.ulid
          ? document.querySelector(`${MANIFESTO_SELECTOR}[data-gdh-mani-ulid="${item.ulid}"]`)
          : null;
        if (chip instanceof HTMLElement && chip.isConnected) chip.click();
        else gdhSpaNavigate(`/bsc/token/${token}`);
      });
      list.appendChild(row);
    }
  }

  function ensureManifestoListModal(context) {
    let modal = context.panel.querySelector(':scope > .gdh-mani-list-modal');
    if (!maniListOpen) {
      modal?.remove();
      stopManiListTimer();
      return;
    }

    context.panel.classList.add('gdh-callout-panel-host');
    if (!modal) {
      modal = document.createElement('section');
      modal.className = 'gdh-mani-list-modal';
      modal.addEventListener('pointerdown', (event) => event.stopPropagation());

      const header = document.createElement('div');
      header.className = 'gdh-mani-list__header';
      const title = document.createElement('strong');
      title.textContent = '当前宣言 · 按时间';
      const close = document.createElement('button');
      close.type = 'button';
      close.className = 'gdh-mani-list__close';
      close.textContent = '×';
      close.title = '关闭宣言列表';
      close.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        maniListOpen = false;
        modal.remove();
        stopManiListTimer();
        scheduleScan();
      });
      header.append(title, close);

      const list = document.createElement('div');
      list.className = 'gdh-mani-list__items';
      modal.append(header, list);
      context.panel.appendChild(modal);
    }

    // 挂在 GMGN tab 行下方，保留 tab 行可点（点官方 tab 会关掉本列表）。
    try {
      const firstTab = context.panel.querySelector('button[data-sentry-component="renderTab"]');
      const rowRect = (firstTab?.parentElement || context.header).getBoundingClientRect();
      const panelRect = context.panel.getBoundingClientRect();
      const top = Math.max(40, Math.round(rowRect.bottom - panelRect.top) + 6);
      modal.style.top = `${top}px`;
    } catch {
      modal.style.top = '76px';
    }

    if (Date.now() - maniListCache.at > MANI_LIST_STALE_MS) fetchManifestoSnapshot();
    if (!maniListTimer) {
      maniListTimer = window.setInterval(fetchManifestoSnapshot, MANI_LIST_REFRESH_MS);
    }
    renderManifestoListModal(modal);
  }

  function ensureManifestoTab() {
    if (settings.enableManifestoTab === false) {
      document
        .querySelectorAll('.gdh-mani-tab-button, .gdh-mani-list-modal')
        .forEach((node) => node.remove());
      maniListOpen = false;
      stopManiListTimer();
      return;
    }
    const context = getCalloutPanelContext();
    if (!context) {
      if (maniListOpen) {
        maniListOpen = false;
        stopManiListTimer();
      }
      return;
    }
    const firstTab = context.panel.querySelector('button[data-sentry-component="renderTab"]');
    const tabsInner = firstTab?.parentElement;
    if (!(tabsInner instanceof HTMLElement)) return;

    let button = tabsInner.querySelector(':scope > .gdh-mani-tab-button');
    if (!button) {
      button = document.createElement('button');
      button.type = 'button';
      button.className = 'gdh-mani-tab-button';
      button.title = '按时间查看当前宣言';
      button.addEventListener('pointerdown', (event) => event.stopPropagation());
      button.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        maniListOpen = !maniListOpen;
        if (maniListOpen) blacklistModalOpen = false;
        scheduleScan();
      });
      tabsInner.appendChild(button);
      if (!tabsInner.dataset.gdhManiTabWatch) {
        tabsInner.dataset.gdhManiTabWatch = '1';
        tabsInner.addEventListener(
          'click',
          (event) => {
            if (!maniListOpen) return;
            if (event.target.closest?.('button[data-sentry-component="renderTab"]')) {
              maniListOpen = false;
              scheduleScan();
            }
          },
          true,
        );
      }
    }
    const visible = maniListCache.list.filter((item) => !manifestoItemBlocked(item)).length;
    const label = maniListCache.at && visible ? `宣言 ${visible}` : '宣言';
    if (button.textContent !== label) button.textContent = label;
    button.classList.toggle('is-active', maniListOpen);
    ensureManifestoListModal(context);
  }

  function scanManifestoToasts() {
    if (settings.enableManifestoToast === false) {
      maniContainer?.remove();
      maniContainer = null;
      return;
    }
    if (!maniSeenLoaded) return;
    const chips = [...document.querySelectorAll(MANIFESTO_SELECTOR)];
    const railExists = chips.length > 0
      || !!document.querySelector('[data-sentry-component="ManifestoRailInner"]');
    if (!railExists) return;

    if (!maniBaselineDone) {
      if (!maniRailFirstSeenAt) maniRailFirstSeenAt = Date.now();
      // 0.10.1: 空栏不算基线——GMGN 先挂空容器、快照晚到，过早提交会把
      // 旧宣言全判成新宣言（新开页面重复弹）。等到有完整可识别的宣言才提交；
      // 真·无宣言的页面走 8s 兜底。
      const failsafeElapsed =
        Date.now() - maniRailFirstSeenAt >= MANI_BASELINE_FAILSAFE_MS;
      const snapshotReady =
        chips.length > 0 && chips.every((chip) => maniKeyFromChip(chip));
      if (!snapshotReady && !failsafeElapsed) return;
      chips.forEach((chip) => {
        const key = maniKeyFromChip(chip);
        if (key) rememberManiKey(key);
      });
      maniBaselineDone = true;
      return;
    }

    chips.forEach((chip) => {
      const key = maniKeyFromChip(chip);
      if (!key || maniSeen.has(key)) return;
      rememberManiKey(key);
      if (isCallerBlocked(getCallerFromElement(chip))) return;
      showManifestoToast(chip);
    });
  }

  function scanCalloutBlacklist() {
    if (settings.enableCalloutBlacklist === false) {
      blacklistModalOpen = false;
      document.querySelectorAll('.gdh-callout-blacklist-button, .gdh-callout-block-button, .gdh-callout-blacklist-modal, .gdh-callout-toast')
        .forEach((element) => element.remove());
      document.querySelectorAll('[data-gdh-callout-host="1"]').forEach((host) => {
        delete host.dataset.gdhCalloutHost;
        delete host.dataset.gdhCallerBlocked;
      });
      document.querySelectorAll(`${MANIFESTO_SELECTOR}[data-gdh-caller-blocked="1"]`)
        .forEach((chip) => delete chip.dataset.gdhCallerBlocked);
      document.querySelectorAll('.gdh-callout-panel-host')
        .forEach((panel) => panel.classList.remove('gdh-callout-panel-host'));
      return;
    }

    document.querySelectorAll(CALLOUT_SELECTOR).forEach(applyCalloutCardState);
    document.querySelectorAll(MANIFESTO_SELECTOR).forEach(applyManifestoState);
    ensureCalloutControls();
  }

  function scanCards() {
    scanScheduled = false;
    scanRafId = 0;
    if (settings.showDevTooltip === false) {
      activeCard = null;
      tooltip?.classList.remove('gdh-tooltip--visible');
    }
    document.documentElement.style.setProperty(
      '--gdh-highlight',
      settings.highlightColor || DEFAULTS.highlightColor,
    );
    const badgeColors = settings.badgeColors && typeof settings.badgeColors === 'object'
      ? settings.badgeColors : {};
    for (const [key, cssVar] of [
      ['marked', '--gdh-marked-accent'],
    ]) {
      const color = String(badgeColors[key] || '');
      document.documentElement.style.setProperty(
        cssVar,
        /^#[0-9a-f]{6}$/i.test(color) ? color : DEFAULTS.badgeColors[key],
      );
    }
    scanVisibleCards();
    ensureDeveloperBookmarkButtons();
  }

  // ==== 985monitor fomo 推送：混排进追踪流 ====
  // 数据：后台轮询 985monitor 发布的 fomo 事件 JSON。过滤：沿用 985monitor 网页上的
  // 屏蔽名单/每人事件开关（monitorFomoConfig，由 985monitor 域的分支同步过来）。
  // 摆放：按时间插到相邻原生追踪记录之间；比第一条原生记录更新的事件直接插在它
  // 前面。固定行高布局用 transform 给插卡让位，流式布局插入相邻兄弟节点。
  const FOMO_FEED_POLL_MS = 18000;
  const FOMO_FEED_RENDER_CAP = 40;
  const FOMO_FEED_HEAD_CAP = 6;
  // GMGN Fusion 模式的链条色。默认表扒自 _app chunk（R={[lg.Sol]:"#7b44f2",...}）；
  // 用户在 GMGN 里自定义过的链色存 localStorage follow_toast_chain_color_v1，优先用它，
  // 和原生竖条完全一致。
  const FOMO_FEED_CHAIN_COLORS = {
    sol: '#7b44f2', bsc: '#eab204', base: '#3073ff', eth: '#4d84f7', robinhood: '#9fc700',
    stable: '#007b4f', arc: '#5c8de5', xlayer: '#4a4a4a', hyperevm: '#55c6ab',
    megaeth: '#2a2a2a', monad: '#6a52f1',
  };
  function fomoFeedChainColor(chain) {
    try {
      const raw = JSON.parse(window.localStorage.getItem('follow_toast_chain_color_v1') || '{}');
      const custom = raw?.[chain]?.color;
      if (typeof custom === 'string' && custom) return custom;
    } catch {
      // 键不存在/格式变了就用默认表
    }
    return FOMO_FEED_CHAIN_COLORS[chain] || '#8a93a6';
  }

  const FOMO_FEED_TAGS = {
    buy: { label: '买入', cls: 'is-buy' },
    sell: { label: '卖出', cls: 'is-sell' },
    swap: { label: '换仓', cls: 'is-swap' },
    thesis: { label: '观点', cls: 'is-thesis' },
    transferIn: { label: '转入', cls: 'is-transfer' },
    refund: { label: '退款/失败', cls: 'is-refund' },
  };
  const PUMP_FEED_DEFAULT_TOKEN_FILTERS = new Set([
    'SPCXB', 'SKHYB', 'SPYB', 'XAUT', 'QQQB', 'NVDAB', 'AAPLB', 'TSLAB',
    'MSFTB', 'GOOGLB', 'HOODB', 'BABAB', 'GMEB', 'NFLXB', 'MSTRB', 'DJTB',
  ]);
  let fomoFeedEvents = [];
  let pumpFeedEvents = [];
  const fomoFeedCards = new Map();
  const fomoFeedSeen = new Set();
  const FOMO_FEED_SEEN_MAX = 600;
  const feedRequest = { fomo: 0, pump: 0 };
  let fomoFeedLastPollAt = 0;
  let pumpFeedLastPollAt = 0;
  let pumpDefaultWallets = new Set();
  let monitor985ChannelPrefs = null;
  let monitorFomoCfg = {
    connected: false, muted: new Set(), prefs: {}, watch: new Set(), filters: {},
    tokenFilters: new Set(PUMP_FEED_DEFAULT_TOKEN_FILTERS), globalTradeMinUsd: 10,
    wallet: '', at: 0,
  };
  let monitorPumpCfg = {
    connected: false, muted: new Set(), prefs: {}, watch: new Set(), filters: {},
    tokenFilters: new Set(PUMP_FEED_DEFAULT_TOKEN_FILTERS), onlyMine: true,
    globalTradeMinUsd: 10, wallet: '', at: 0,
  };

  // New native panel consumes the existing local feed snapshots; no new request loop.
  function publishBuyAggregateFeeds(reset = false) {
    if (document.documentElement.getAttribute('data-gdh-buy-aggregate-active') !== '1') return;
    const packet = {
      reset,
      enabled: { fomo: settings.enableFomoFeed !== false, pump: settings.enablePumpFeed !== false },
      fomo: fomoFeedEvents.filter(fomoFeedEventAllowed),
      pump: pumpFeedEvents.filter(pumpFeedEventAllowed),
    };
    document.documentElement.setAttribute('data-gdh-buy-aggregate-feeds', JSON.stringify(packet));
    document.dispatchEvent(new Event('gdh-buy-aggregate-feeds'));
  }
  document.addEventListener('gdh-buy-aggregate-request', () => {
    publishBuyAggregateFeeds();
    if (document.documentElement.getAttribute('data-gdh-buy-aggregate-active') !== '1') return;
    if (Date.now() - fomoFeedLastPollAt > FOMO_FEED_POLL_MS) pollFomoFeed();
    if (Date.now() - pumpFeedLastPollAt > FOMO_FEED_POLL_MS) pollPumpFeed();
  });

  function buyAggregateConfigSignature(raw) {
    // The config cache also changes its fetch timestamp. That is not a filter change.
    return JSON.stringify(['connected', 'wallet', 'watch', 'muted', 'prefs', 'filters',
      'tokenFilters', 'globalTradeMinUsd', 'onlyMine'].map(key => raw?.[key]));
  }

  function loadMonitorFomoCfg(raw) {
    const muted = new Set(
      (Array.isArray(raw?.muted) ? raw.muted : []).map((h) => String(h || '').toLowerCase()).filter(Boolean),
    );
    const prefs = raw?.prefs && typeof raw.prefs === 'object' && !Array.isArray(raw.prefs) ? raw.prefs : {};
    const watch = new Set(
      (Array.isArray(raw?.watch) ? raw.watch : []).map((h) => String(h || '').toLowerCase()).filter(Boolean),
    );
    const filters = raw?.filters && typeof raw.filters === 'object' && !Array.isArray(raw.filters) ? raw.filters : {};
    const tokenValues = Array.isArray(raw?.tokenFilters)
      ? raw.tokenFilters : [...PUMP_FEED_DEFAULT_TOKEN_FILTERS];
    const tokenFilters = new Set(tokenValues.map(pumpFeedTokenKey).filter(Boolean));
    const globalTradeMinUsd = Number(raw?.globalTradeMinUsd);
    monitorFomoCfg = {
      connected: raw?.connected === true,
      muted,
      prefs,
      watch,
      filters,
      tokenFilters,
      globalTradeMinUsd: Number.isFinite(globalTradeMinUsd) && globalTradeMinUsd >= 0 ? globalTradeMinUsd : 10,
      wallet: String(raw?.wallet || ''),
      at: Number(raw?.at) || 0,
    };
  }

  function pumpFeedTokenKey(raw) {
    const value = String(raw || '').trim();
    if (/^0x[a-fA-F0-9]{40}$/.test(value)) return value.toLowerCase();
    if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value)) return value;
    const symbol = value.replace(/^\$+/, '').toUpperCase();
    return /^[A-Z0-9._-]{1,20}$/.test(symbol) ? symbol : '';
  }

  function loadMonitorPumpCfg(raw) {
    const muted = new Set(
      (Array.isArray(raw?.muted) ? raw.muted : []).map((item) => String(item || '')).filter(Boolean),
    );
    const prefs = raw?.prefs && typeof raw.prefs === 'object' && !Array.isArray(raw.prefs) ? raw.prefs : {};
    const watch = new Set(
      (Array.isArray(raw?.watch) ? raw.watch : []).map((item) => String(item || '')).filter(Boolean),
    );
    const filters = raw?.filters && typeof raw.filters === 'object' && !Array.isArray(raw.filters) ? raw.filters : {};
    // 985monitor 明确保存 [] 时表示“不屏蔽任何代币”；只有字段缺失/无效才套默认股票过滤。
    const tokenValues = Array.isArray(raw?.tokenFilters)
      ? raw.tokenFilters : [...PUMP_FEED_DEFAULT_TOKEN_FILTERS];
    const tokenFilters = new Set(tokenValues.map(pumpFeedTokenKey).filter(Boolean));
    const globalTradeMinUsd = Number(raw?.globalTradeMinUsd);
    monitorPumpCfg = {
      connected: raw?.connected === true,
      wallet: String(raw?.wallet || ''),
      muted,
      prefs,
      watch,
      filters,
      tokenFilters,
      onlyMine: raw?.onlyMine !== false,
      globalTradeMinUsd: Number.isFinite(globalTradeMinUsd) && globalTradeMinUsd >= 0 ? globalTradeMinUsd : 10,
      at: Number(raw?.at) || 0,
    };
  }

  function currentChainSlug() {
    const match = location.pathname.match(/^\/(sol|bsc|eth|base|tron|blast|monad|megaeth|hyperevm|xlayer|robinhood|arc|stable|arbitrum)(\/|$)/);
    if (match) return match[1];
    const q = new URLSearchParams(location.search).get('chain');
    return q ? String(q).toLowerCase() : '';
  }

  function fomoFeedEventAllowed(ev) {
    if (!monitorFomoCfg.connected) return false;
    if (!GdhMonitorFeedFilters.allowed(ev, 'fomo', monitor985ChannelPrefs, monitorFomoCfg)) return false;
    const types = settings.fomoFeedTypes || DEFAULTS.fomoFeedTypes;
    if (types[ev.type] === false) return false;
    if (!monitorFomoCfg.watch.has(ev.handle)) return false;
    if (monitorFomoCfg.muted.has(ev.handle)) return false;
    const pref = monitorFomoCfg.prefs[ev.handle];
    if (pref?.types && pref.types[ev.type] === false) return false;
    // 追踪里屏蔽的币，fomo 推送同样不出现
    if (ev.addr && isTokenBlocked(ev.addr, ev.chain || '')) return false;
    const symbolKey = pumpFeedTokenKey(ev.symbol);
    const addressKey = pumpFeedTokenKey(ev.addr);
    if ((symbolKey && monitorFomoCfg.tokenFilters.has(symbolKey))
      || (addressKey && monitorFomoCfg.tokenFilters.has(addressKey))) return false;
    const personal = Number(monitorFomoCfg.filters?.[ev.handle]?.minTradeUsd
      ?? monitorFomoCfg.filters?.[ev.handle]);
    const minUsd = Math.max(
      monitorFomoCfg.globalTradeMinUsd,
      Number.isFinite(personal) && personal > 0 ? personal : 0,
    );
    if (minUsd > 0 && Number(ev.usd) > 0 && Number(ev.usd) < minUsd) return false;
    return true;
  }

  function pumpFeedEventAllowed(ev) {
    if (!monitorPumpCfg.connected) return false;
    if (!GdhMonitorFeedFilters.allowed(ev, 'pump', monitor985ChannelPrefs, monitorPumpCfg)) return false;
    const wallet = String(ev?.pumpWallet || '');
    if (!wallet || monitorPumpCfg.muted.has(wallet)) return false;
    if (monitorPumpCfg.prefs?.[wallet]?.types?.[ev.type] === false) return false;
    if (ev.addr && isTokenBlocked(ev.addr, ev.chain || '')) return false;
    const symbolKey = pumpFeedTokenKey(ev.symbol);
    const addressKey = pumpFeedTokenKey(ev.addr);
    if ((symbolKey && monitorPumpCfg.tokenFilters.has(symbolKey))
      || (addressKey && monitorPumpCfg.tokenFilters.has(addressKey))) return false;
    const personal = Number(monitorPumpCfg.filters?.[wallet]?.minTradeUsd
      ?? monitorPumpCfg.filters?.[wallet]);
    const minUsd = Math.max(
      monitorPumpCfg.globalTradeMinUsd,
      Number.isFinite(personal) && personal > 0 ? personal : 0,
    );
    if (minUsd > 0 && Number(ev.usd) > 0 && Number(ev.usd) < minUsd) return false;
    if (monitorPumpCfg.onlyMine) {
      return monitorPumpCfg.watch.has(wallet) || pumpDefaultWallets.has(wallet);
    }
    return true;
  }

  function trackingFeedNormalizedAddress(raw) {
    const value = String(raw || '').trim();
    return /^0x[a-fA-F0-9]+$/.test(value) ? value.toLowerCase() : value;
  }

  function trackingFeedNormalizedTx(raw) {
    const value = String(raw || '').trim();
    return value.startsWith('0x') ? value.toLowerCase() : value;
  }

  function trackingFeedEventIdentity(ev) {
    const tx = trackingFeedNormalizedTx(ev?.tx);
    const source = String(ev?.source || 'fomo');
    const addr = trackingFeedNormalizedAddress(ev?.addr);
    const side = String(ev?.type || '').trim().toLowerCase();
    const principal = trackingFeedNormalizedAddress(ev?.pumpWallet || ev?.handle);
    const chain = String(ev?.chain || '').trim().toLowerCase();
    if (tx) return `tx:${tx}:${chain}:${addr}:${side}:${principal}`;
    const ts = Math.round((Number(ev?.ts) || 0) / 1000);
    const usd = Math.round((Number(ev?.usd) || 0) * 100);
    if (addr && side && principal && ts) return `event:${source}:${chain}:${addr}:${side}:${principal}:${ts}:${usd}`;
    return `key:${String(ev?.key || '')}`;
  }

  const TRACKING_FEED_BURST_MS = 20000;

  function trackingFeedBurstDuplicate(a, b) {
    const txA = trackingFeedNormalizedAddress(a?.tx);
    const txB = trackingFeedNormalizedAddress(b?.tx);
    if (txA && txB && txA !== txB) return false;
    const type = String(a?.type || '').trim().toLowerCase();
    if (type !== 'buy' && type !== 'sell') return false;
    if (type !== String(b?.type || '').trim().toLowerCase()) return false;
    if (String(a?.source || 'fomo') !== String(b?.source || 'fomo')) return false;
    const address = trackingFeedNormalizedAddress(a?.addr);
    if (!address || address !== trackingFeedNormalizedAddress(b?.addr)) return false;
    const chainA = String(a?.chain || '').trim().toLowerCase();
    const chainB = String(b?.chain || '').trim().toLowerCase();
    if (chainA && chainB && chainA !== chainB) return false;
    const principalA = trackingFeedNormalizedAddress(a?.pumpWallet || a?.handle);
    const principalB = trackingFeedNormalizedAddress(b?.pumpWallet || b?.handle);
    if (!principalA || principalA !== principalB) return false;
    const tsA = Number(a?.ts) || 0;
    const tsB = Number(b?.ts) || 0;
    if (!tsA || !tsB || Math.abs(tsA - tsB) > TRACKING_FEED_BURST_MS) return false;
    const usdA = Number(a?.usd) || 0;
    const usdB = Number(b?.usd) || 0;
    if (!(usdA > 0) || !(usdB > 0)) return false;
    return Math.abs(usdA - usdB) <= Math.max(2, Math.max(usdA, usdB) * 0.05);
  }

  function nativeTrackingFeedRows(cards) {
    return cards.map((card) => ({
      tx: trackingFeedNormalizedTx(card.getAttribute('data-gdh-track-tx')),
      addr: trackingFeedNormalizedAddress(card.getAttribute('data-gdh-track-addr')),
      chain: String(card.getAttribute('data-gdh-track-chain') || '').trim().toLowerCase(),
      side: String(card.getAttribute('data-gdh-track-side') || '').trim().toLowerCase(),
      maker: trackingFeedNormalizedAddress(card.getAttribute('data-gdh-track-maker')),
      ts: Number(card.getAttribute('data-gdh-track-ts')) || 0,
      usd: Number(card.getAttribute('data-gdh-track-usd')) || 0,
    })).filter((row) => row.tx || (row.addr && row.side && row.ts));
  }

  function trackingFeedIsNativeDuplicate(ev, row) {
    const side = String(ev?.type || '').trim().toLowerCase();
    if (side !== 'buy' && side !== 'sell') return false;
    const tx = trackingFeedNormalizedTx(ev?.tx);
    const nativeTx = trackingFeedNormalizedTx(row?.tx);
    if (tx && nativeTx) {
      if (tx !== nativeTx) return false;
      const addr = trackingFeedNormalizedAddress(ev?.addr);
      const chain = String(ev?.chain || '').trim().toLowerCase();
      const wallet = trackingFeedNormalizedAddress(ev?.pumpWallet);
      if (addr && row.addr && addr !== row.addr) return false;
      if (chain && row.chain && chain !== row.chain) return false;
      if (row.side && side !== row.side) return false;
      if (wallet && row.maker && wallet !== row.maker) return false;
      return true;
    }
    // FOMO 只有 handle，不能拿“同币 + 近额 + 近时”猜成原生钱包的交易。
    // 高频行情下大量用户会买相同金额；无法确认身份时保留推送。
    if (ev?.source !== 'pump') return false;
    const addr = trackingFeedNormalizedAddress(ev?.addr);
    if (!addr || !row?.addr || addr !== row.addr || !row.side || side !== row.side) return false;
    const chain = String(ev?.chain || '').trim().toLowerCase();
    if (chain && row.chain && chain !== row.chain) return false;
    const ts = Number(ev?.ts) || 0;
    if (!ts || !row.ts || Math.abs(ts - row.ts) > 15000) return false;
    if (ev?.source === 'pump') {
      const wallet = trackingFeedNormalizedAddress(ev?.pumpWallet);
      if (!wallet || !row.maker || wallet !== row.maker) return false;
    }
    const usd = Number(ev?.usd) || 0;
    if (!usd || !row.usd) return false;
    return Math.abs(usd - row.usd) <= Math.max(1, Math.max(usd, row.usd) * 0.05);
  }

  function visibleTrackingFeedEvents(nativeRows = []) {
    // 追踪侧栏本身是全链混合的，默认不按页面链过滤（实测某时段 88 条事件仅 3 条在当前链）
    const chain = settings.fomoFeedChainOnly === true ? currentChainSlug() : '';
    const out = [];
    if (settings.enableFomoFeed !== false) {
      for (const ev of fomoFeedEvents) {
        if (!ev?.key || !ev.ts || !fomoFeedEventAllowed(ev)) continue;
        // 网页「只看」只管卡片；聚合监控直接用 fomoFeedEventAllowed，不受影响
        if (!GdhMonitorFeedFilters.typeShown(ev, 'fomo', monitor985ChannelPrefs, monitorFomoCfg)) continue;
        if (chain && ev.chain && ev.chain !== chain) continue;
        out.push(ev);
      }
    }
    if (settings.enablePumpFeed !== false) {
      for (const ev of pumpFeedEvents) {
        if (!ev?.key || !ev.ts || !pumpFeedEventAllowed(ev)) continue;
        if (ev.pumpWallet && mutedWalletTokens.has(walletTokenKey(ev.pumpWallet,ev.chain,ev.addr))) continue;
        if (!GdhMonitorFeedFilters.typeShown(ev, 'pump', monitor985ChannelPrefs, monitorPumpCfg)) continue;
        // Pump 这一路以前漏了链过滤（DeBot 那份一直有），开着「只看当前链」
        // 仍会冒出别的链的成交。
        if (chain && ev.chain && ev.chain !== chain) continue;
        out.push(ev);
      }
    }
    const seen = new Set();
    const accepted = [];
    return out.sort((a, b) => b.ts - a.ts).filter((ev) => {
      const identity = trackingFeedEventIdentity(ev);
      if (seen.has(identity)) return false;
      seen.add(identity);
      if (accepted.some((item) => trackingFeedBurstDuplicate(ev, item))) return false;
      if (nativeRows.some((row) => trackingFeedIsNativeDuplicate(ev, row))) return false;
      accepted.push(ev);
      return true;
    }).slice(0, FOMO_FEED_RENDER_CAP);
  }

  function pollFomoFeed() {
    if (settings.enableFomoFeed === false) return;
    if (!document.querySelector(TRACK_TAB_CELL) && !trackerCards().length
      && document.documentElement?.getAttribute('data-gdh-buy-aggregate-active') !== '1') return;
    fomoFeedLastPollAt = Date.now();
    const request = ++feedRequest.fomo;
    try {
      chrome.runtime.sendMessage({ type: 'fomo-feed' }, (resp) => {
        if (chrome.runtime.lastError || request !== feedRequest.fomo) return;
        if (!resp?.ok) {
          if (['not-connected', 'session-changed'].includes(resp?.reason)) { fomoFeedEvents = []; publishBuyAggregateFeeds(['fomo']); scheduleScan(); }
          return;
        }
        fomoFeedEvents = GdhMonitorFeedFilters.prepareCards(resp.events, trackingFeedEventIdentity);
        publishBuyAggregateFeeds();
        scheduleScan();
      });
    } catch {
      // 扩展上下文失效
    }
  }

  function fomoFeedRelTime(ts) {
    const diff = Math.max(0, Date.now() - ts);
    if (diff < 60000) return `${Math.max(5, Math.ceil(diff / 5000) * 5)}s`;
    if (diff < 3600000) return `${Math.floor(diff / 60000)}m`;
    if (diff < 86400000) return `${Math.floor(diff / 3600000)}h`;
    return `${Math.floor(diff / 86400000)}d`;
  }

  /** 默认只走 MAIN world 的 Next 客户端路由；不能用短超时打断慢加载，
   *  否则 Arc 等链的正常跳转会被强制变成整页刷新。 */
  function gdhSpaNavigate(url, spaOnly = true) {
    const targetPath = new URL(url, location.origin).pathname;
    if (location.pathname === targetPath) return; // 已在目标页
    try {
      if (spaOnly) document.documentElement.setAttribute('data-gdh-nav-spa-only', '1');
      else document.documentElement.removeAttribute('data-gdh-nav-spa-only');
      document.documentElement.setAttribute('data-gdh-nav', url);
      document.dispatchEvent(new Event('gdh-navigate'));
    } catch {
      if (!spaOnly) location.href = url;
      else document.dispatchEvent(new Event('gdh-navigation-error'));
      return;
    }
  }

  function trackingFeedProfileMeta(ev) {
    if (ev?.source === 'pump') {
      return { source: 'Pump', title: '打开 Pump 主页', url: String(ev.profileUrl || '') };
    }
    return {
      source: 'fomo',
      title: `@${ev?.handle || ''} · 打开 fomo 主页`,
      url: ev?.handle ? `https://fomo.family/profile/${encodeURIComponent(ev.handle)}` : '',
    };
  }

  let fomoFeedTableLayout = null;
  let fomoFeedTableObserver = null;
  let fomoFeedTableNodes = [];

  function resetFomoFeedTableLayout() {
    fomoFeedTableObserver?.disconnect();
    fomoFeedTableObserver = null;
    fomoFeedTableNodes = [];
    fomoFeedTableLayout = null;
  }

  /** 原生列宽会随面板改变；测量五列和各自间隔，不写死旧版 42/120/120/84。 */
  function syncFomoFeedTableLayout(cards) {
    const header = document.querySelector(TRACKER_TABLE_HEADER);
    const refs = header ? [{ row: header, outer: header }] : [];
    for (const card of cards.slice(0, 3)) {
      const row = card.querySelector(TRACKER_SYMBOL_CELL)?.parentElement || card;
      refs.push({ row, outer: row.closest('a[href*="/token/"]') || row });
    }
    for (const { row, outer } of refs) {
      const cells = [...row.children].filter(el => el instanceof HTMLElement
        && !el.matches('.gdh-star-button, .gdh-color-button, .gdh-tokenblock, .gdh-token-relation'));
      if (cells.length !== 5) continue;
      const bounds = outer.getBoundingClientRect();
      const boxes = cells.map(el => el.getBoundingClientRect());
      if (!(bounds.width > 0) || boxes.some(box => !(box.width > 0 && box.height > 0))) continue;
      const left = boxes[0].left - bounds.left;
      const right = bounds.right - boxes[4].right;
      const inner = boxes[4].right - boxes[0].left;
      if (left < -0.5 || right < -0.5 || inner <= 0) continue;
      const tracks = [];
      let valid = true;
      boxes.forEach((box, i) => {
        if (i) {
          const gap = box.left - boxes[i - 1].right;
          if (gap < -0.5) valid = false;
          tracks.push(Math.max(0, gap));
        }
        tracks.push(box.width);
      });
      if (!valid) continue;
      // 百分比同时适应 CSS zoom / 浮动容器；每列间隔独立，兼容原生负 margin 抵消 gap。
      const percent = (value, total) => `${(Math.max(0, value) / total * 100).toFixed(6)}%`;
      fomoFeedTableLayout = {
        '--gdh-feed-table-columns': tracks.map(value => percent(value, inner)).join(' '),
        '--gdh-feed-table-left': percent(left, bounds.width),
        '--gdh-feed-table-right': percent(right, bounds.width),
      };
      const nodes = [outer, ...cells];
      if (nodes.some((el, i) => el !== fomoFeedTableNodes[i])) {
        fomoFeedTableObserver?.disconnect();
        fomoFeedTableObserver = new ResizeObserver(() => scheduleScan());
        fomoFeedTableNodes = nodes;
        nodes.forEach(el => fomoFeedTableObserver.observe(el));
      }
      return;
    }
  }

  function applyFomoFeedTableLayout(card) {
    if (!fomoFeedTableLayout || !card.classList.contains('is-table')) return;
    for (const [key, value] of Object.entries(fomoFeedTableLayout)) {
      if (card.style.getPropertyValue(key) !== value) card.style.setProperty(key, value);
    }
  }

  // 只为实际渲染的卡片加载图片；复用 985 的原图和同链同合约的 trade-icon 缓存。
  function appendTrackingFeedIcons(card, host, ev, source) {
    const badge = document.createElement('span');
    badge.className = 'gdh-fomofeed__src';
    badge.setAttribute('role', 'img');
    badge.setAttribute('aria-label', source);
    badge.title = source;
    card.appendChild(badge);

    const chain = ({ sol: 'solana', solana: 'solana', eth: 'ethereum', bsc: 'bsc', base: 'base',
      hyperevm: 'hyperevm', hyperliquid: 'hyperevm', monad: 'monad', robinhood: 'robinhood',
      arc: 'arc', elysium: 'elysium', chain99901: 'elysium' })[ev.chain];
    const addr = String(ev.addr || '').trim();
    const valid = chain === 'solana' ? /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(addr) : /^0x[a-fA-F0-9]{40}$/.test(addr);
    const base = 'https://www.985monitor.xyz/api/trade-icon?';
    const fallback = typeof chain === 'string' && valid ? base + 'chain=' + chain + '&ca=' + (chain === 'solana' ? addr : addr.toLowerCase()) : '';
    const direct = /^https:\/\//i.test(ev.img) ? ev.img : '';
    if (!direct && !fallback) return;
    const logo = document.createElement('span');
    logo.className = 'gdh-fomofeed__logo';
    const img = document.createElement('img');
    img.alt = '';
    img.loading = 'lazy';
    img.decoding = 'async';
    img.referrerPolicy = 'no-referrer';
    img.onerror = () => {
      if (fallback && !img.src.startsWith(base)) img.src = fallback;
      else logo.remove();
    };
    img.src = direct || fallback;
    logo.appendChild(img);
    host.appendChild(logo);
  }

  /** 表格模式的一行:列结构与 GMGN 对齐(时间 | 名称 | 币种 | 金额 | 市值)。 */
  function buildFomoFeedTableRow(ev, card, tag) {
    const profile = trackingFeedProfileMeta(ev);
    const row = document.createElement('div');
    row.className = 'gdh-fomofeed__trow';

    const time = document.createElement('span');
    time.className = 'gdh-fomofeed__tcell gdh-fomofeed__ttime';
    time.textContent = fomoFeedRelTime(ev.ts);

    // 名称列：头像 + 交易员名
    const who = document.createElement('span');
    who.className = 'gdh-fomofeed__tcell gdh-fomofeed__twho';
    const av = document.createElement('span');
    av.className = 'gdh-fomofeed__av';
    if (ev.avatar) {
      const img = document.createElement('img');
      img.src = ev.avatar; img.loading = 'lazy'; img.decoding = 'async';
      img.onerror = function () { this.remove(); };
      av.appendChild(img);
    } else {
      av.textContent = (ev.name || ev.handle || '?').slice(0, 1).toUpperCase();
    }
    const name = document.createElement('span');
    name.className = 'gdh-fomofeed__name';
    name.textContent = ev.name || ev.handle || '?';
    name.title = profile.title;
    const openProfile = (event) => {
      event.preventDefault(); event.stopPropagation();
      if (profile.url) window.open(profile.url, '_blank', 'noopener,noreferrer');
    };
    av.addEventListener('click', openProfile);
    name.addEventListener('click', openProfile);
    who.append(av, name);
    attachFeedSoundButton(who, ev);

    // 币种列：币 logo + 符号 + 动作词（买入/卖出，代替 GMGN 的持币时长）
    const sym = document.createElement('span');
    sym.className = 'gdh-fomofeed__tcell gdh-fomofeed__tsym';
    appendTrackingFeedIcons(card, sym, ev, profile.source);
    const symText = document.createElement('span');
    symText.className = 'gdh-fomofeed__symtext';
    symText.textContent = ev.symbol || '';
    const act = document.createElement('span');
    act.className = 'gdh-fomofeed__tag';
    act.textContent = tag.label;
    sym.append(symText, act);

    // 金额列
    const amt = document.createElement('span');
    amt.className = 'gdh-fomofeed__tcell gdh-fomofeed__tamt';
    amt.textContent = ev.usd > 0 ? fomoUsd(ev.usd) : '';

    // 市值列
    const mc = document.createElement('span');
    mc.className = 'gdh-fomofeed__tcell gdh-fomofeed__tmc';
    mc.textContent = ev.mc > 0 ? fomoUsd(ev.mc) : '';

    row.append(time, who, sym, amt, mc);
    card.appendChild(row);

    // 观点/失败原因在表格模式下另起一行，两类用户正文都进入中文翻译。
    if ((ev.type === 'thesis' || ev.type === 'refund') && ev.comment) {
      const text = document.createElement('div');
      text.className = 'gdh-fomofeed__thesis';
      text.textContent = ev.comment;
      card.appendChild(text);
      queueFomoTranslate(text, ev.comment);
    }
  }

  function buildFomoFeedCard(ev) {
    const tag = FOMO_FEED_TAGS[ev.type] || { label: 'fomo', cls: '' };
    const profile = trackingFeedProfileMeta(ev);
    const card = document.createElement('div');
    card.className = `gdh-fomofeed ${tag.cls}${ev.source === 'pump' ? ' is-pump' : ''}`;
    card.dataset.gdhFomoKey = ev.key;
    card.dataset.gdhFeedSource = ev.source || 'fomo';
    globalThis.GdhBuyStrategies?.tagFeed(card, ev);

    // 链条色竖条：对齐原生（5px、绝对定位盖在左缘）
    if (ev.chain) {
      const stripe = document.createElement('span');
      stripe.className = 'gdh-fomofeed__stripe';
      stripe.style.backgroundColor = fomoFeedChainColor(ev.chain);
      card.appendChild(stripe);
    }

    // 表格模式：按列渲染，与 GMGN 表格行同构
    if (isTrackerTableMode()) {
      card.classList.add('is-table');
      buildFomoFeedTableRow(ev, card, tag);
      attachFomoFeedCardBehavior(ev, card);
      return card;
    }

    // 卡片模式：对齐 GMGN 原生追踪卡的两行
    // 行1 = 头像 名字 动作 ……时间；行2 = 金额 币logo 币名/观点 ……MC 来源图标
    const r1 = document.createElement('div');
    r1.className = 'gdh-fomofeed__r1';

    const av = document.createElement('span');
    av.className = 'gdh-fomofeed__av';
    if (ev.avatar) {
      const img = document.createElement('img');
      img.src = ev.avatar;
      img.loading = 'lazy';
      img.decoding = 'async';
      img.onerror = function () { this.remove(); };
      av.appendChild(img);
    } else {
      av.textContent = (ev.name || ev.handle || '?').slice(0, 1).toUpperCase();
    }

    const name = document.createElement('span');
    name.className = 'gdh-fomofeed__name';
    name.textContent = ev.name || ev.handle || '?';
    name.title = profile.title;
    const openProfile = (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (profile.url) window.open(profile.url, '_blank', 'noopener,noreferrer');
    };
    av.addEventListener('click', openProfile);
    name.addEventListener('click', openProfile);

    const tagEl = document.createElement('span');
    tagEl.className = 'gdh-fomofeed__tag';
    tagEl.textContent = tag.label;


    const time = document.createElement('span');
    time.className = 'gdh-fomofeed__time';
    time.textContent = fomoFeedRelTime(ev.ts);

    r1.append(av, name);
    attachFeedSoundButton(r1, ev);
    r1.append(tagEl, time);
    card.appendChild(r1);

    const r2 = document.createElement('div');
    r2.className = 'gdh-fomofeed__r2';

    if (ev.usd > 0) {
      const usd = document.createElement('span');
      usd.className = 'gdh-fomofeed__usd';
      usd.textContent = fomoUsd(ev.usd);
      r2.appendChild(usd);
    }

    appendTrackingFeedIcons(card, r2, ev, profile.source);
    if (ev.symbol) {
      const sym = document.createElement('span');
      sym.className = 'gdh-fomofeed__sym';
      sym.textContent = ev.symbol;
      r2.appendChild(sym);
    }

    if (ev.mc > 0) {
      const mc = document.createElement('span');
      mc.className = 'gdh-fomofeed__mc';
      mc.textContent = `MC:${fomoUsd(ev.mc)}`;
      r2.appendChild(mc);
    }
    card.appendChild(r2);

    if ((ev.type === 'thesis' || ev.type === 'refund') && ev.comment) {
      // 观点正文完整显示（卡片放开定高），译文走面板同一条本地翻译链路，
      // 原文不动、译文补一行在下面
      const text = document.createElement('div');
      text.className = 'gdh-fomofeed__thesis';
      text.textContent = ev.comment;
      card.appendChild(text);
      queueFomoTranslate(text, ev.comment);
    }

    attachFomoFeedCardBehavior(ev, card);
    return card;
  }

  /** 点击跳转 + 新事件高亮，两种布局模式共用。 */
  function attachFomoFeedCardBehavior(ev, card) {
    if (ev.addr && ev.chain) {
      card.title = `${ev.symbol || ev.addr} · 点击打开 GMGN 代币页`;
      card.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        gdhSpaNavigate(`/${ev.chain}/token/${ev.addr}`);
      });
    }
    card.addEventListener('pointerdown', (event) => event.stopPropagation());

    if (!fomoFeedSeen.has(ev.key)) {
      rememberBoundedSet(fomoFeedSeen, ev.key, FOMO_FEED_SEEN_MAX);
      card.classList.add('is-new');
      // 声音出错绝不能拖垮这条卡片的渲染。
      try { announceFeedEvent(ev); } catch { /* 音频不可用 */ }
    }
  }

  // ---- 追踪流声音提醒（fomo / pump）----
  // 与聚合监控面板同一套合成音，不下载任何音频文件、不用 chrome.tts。
  // 浏览器要求先有一次用户手势才允许出声，所以 AudioContext 等到首次交互再建。
  const FEED_SOUND_PATTERNS = {
    beep: { wave: 'sine', notes: [880], duration: 0.28, hold: 0.12, gain: 1 },
    bell: { wave: 'triangle', notes: [1568], duration: 0.36, hold: 0.025, gain: 1 },
    chime: { wave: 'sine', notes: [880, 1174], duration: 0.20, hold: 0.08, gain: 1 },
    rise: { wave: 'triangle', notes: [523, 659, 784], duration: 0.10, hold: 0.04, gain: 1 },
    radar: { wave: 'sine', notes: [1250], duration: 0.35, hold: 0.10, gain: 1, sweep: 450 },
    alarm: { wave: 'square', notes: [880, 660], duration: 0.22, hold: 0.12, gain: 0.65 },
  };
  const FEED_SOUND_CHOICES = [
    ['beep', '清脆提示'], ['bell', '铃声'], ['chime', '双音门铃'],
    ['rise', '上扬音阶'], ['radar', '雷达'], ['alarm', '警报'],
  ];
  // 页面加载前就发生的成交不出声：首屏那一批几十条历史记录会连成一片噪音。
  const feedSoundSince = Date.now();
  let feedAudio = null;
  let feedSoundBusyUntil = 0;

  function feedSoundUnlock() {
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) return;
    try {
      feedAudio ||= new Context();
      if (feedAudio.state !== 'running') feedAudio.resume().catch(() => {});
    } catch { feedAudio = null; }
  }
  for (const type of ['pointerdown', 'keydown']) {
    document.addEventListener(type, feedSoundUnlock, { capture: true, passive: true });
  }

  function playFeedSound(kind) {
    const pattern = FEED_SOUND_PATTERNS[kind];
    const volume = Number(settings.feedSound?.volume ?? DEFAULTS.feedSound.volume);
    if (!pattern || !(volume > 0) || feedAudio?.state !== 'running') return false;
    // 同一秒内只响一次：一批事件同时到货时连成一片，比没有声音还糟。
    if (feedAudio.currentTime < feedSoundBusyUntil) return false;
    const start = feedAudio.currentTime + 0.01;
    const peak = 0.5 * (Math.min(volume, 100) / 100) * pattern.gain;
    pattern.notes.forEach((note, index) => {
      const osc = feedAudio.createOscillator();
      const gain = feedAudio.createGain();
      const at = start + index * pattern.duration;
      osc.type = pattern.wave;
      osc.frequency.value = note;
      if (pattern.sweep) {
        osc.frequency.setValueAtTime(note, at);
        osc.frequency.exponentialRampToValueAtTime(pattern.sweep, at + pattern.duration);
      }
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(peak, at + 0.015);
      gain.gain.setValueAtTime(peak, at + pattern.hold);
      gain.gain.exponentialRampToValueAtTime(0.001, at + pattern.duration - 0.015);
      osc.connect(gain);
      gain.connect(feedAudio.destination);
      osc.onended = () => { osc.disconnect(); gain.disconnect(); };
      osc.start(at);
      osc.stop(at + pattern.duration);
    });
    feedSoundBusyUntil = start + pattern.notes.length * pattern.duration + 0.6;
    return true;
  }

  /** 个人设置的存储键。fomo 认推特 handle，pump 认钱包，与两条推送流的过滤口径一致。 */
  function feedSoundPersonKey(ev) {
    if (!ev) return '';
    return ev.source === 'pump'
      ? `pump:${String(ev.pumpWallet || '')}`
      : `fomo:${String(ev.handle || '')}`;
  }

  /**
   * 这条事件该用哪种声音。个人设置优先，而且可以反过来——全局静音时仍然只给
   * 某几个人开声音，这正是「和特别关注一样」的那个用法。'off' 表示这个人静音。
   */
  function feedSoundFor(ev) {
    const personal = (settings.feedSoundPeople || {})[feedSoundPersonKey(ev)];
    if (personal === 'off') return '';
    if (personal && FEED_SOUND_PATTERNS[personal]) return personal;
    const global = settings.feedSound || DEFAULTS.feedSound;
    return global.on === true && FEED_SOUND_PATTERNS[global.kind] ? global.kind : '';
  }

  /** 新到的事件才出声：首屏的历史记录、以及重复渲染的同一条都不响。 */
  function announceFeedEvent(ev) {
    if (!(Number(ev?.ts) > feedSoundSince)) return false;
    return playFeedSound(feedSoundFor(ev));
  }

  function persistFeedSoundPeople(next, done) {
    const previous = settings.feedSoundPeople || {};
    settings.feedSoundPeople = next;
    chrome.storage.local.set({ feedSoundPeople: next }, () => {
      const error = chrome.runtime?.lastError;
      if (error) settings.feedSoundPeople = previous;
      done?.(!error);
    });
  }

  /** 某个人的声音设置浮层：跟随全局 / 静音 / 指定音效，样式与特别关注那张一致。 */
  function openFeedSoundSettings(ev, anchorRect) {
    const key = feedSoundPersonKey(ev);
    if (!key || key.endsWith(':')) return;
    closeColorPalette();
    const panel = document.createElement('div');
    panel.className = 'gdh-color-palette gdh-wallet-settings gdh-feed-sound-settings';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', '声音提醒');

    const header = document.createElement('div');
    header.className = 'gdh-wallet-settings-header';
    const title = document.createElement('strong');
    title.textContent = '声音提醒';
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = '×';
    close.setAttribute('aria-label', '关闭');
    close.addEventListener('click', closeColorPalette);
    header.append(title, close);

    const who = document.createElement('code');
    who.className = 'gdh-wallet-settings-address';
    who.textContent = `${ev.name || ev.handle || ev.pumpWallet || ''}（${key}）`;

    const field = document.createElement('label');
    field.className = 'gdh-wallet-settings-field';
    field.append('这个人的提示音');
    const select = document.createElement('select');
    select.append(new Option('跟随全局设置', ''), new Option('静音', 'off'));
    FEED_SOUND_CHOICES.forEach(([value, label]) => select.append(new Option(label, value)));
    select.value = (settings.feedSoundPeople || {})[key] || '';
    field.append(select);

    const status = document.createElement('div');
    status.className = 'gdh-wallet-settings-status';
    status.setAttribute('role', 'status');

    const buttons = document.createElement('div');
    buttons.className = 'gdh-wallet-settings-field';
    const preview = document.createElement('button');
    preview.type = 'button';
    preview.textContent = '试听';
    preview.addEventListener('click', () => {
      feedSoundUnlock();
      const kind = select.value && select.value !== 'off'
        ? select.value : (settings.feedSound?.kind || DEFAULTS.feedSound.kind);
      // 试听要能听见：全局关着、或这个人选了静音时也照放一次。
      feedSoundBusyUntil = 0;
      status.textContent = playFeedSound(kind) ? '' : '浏览器还没允许出声，点一下页面任意处再试。';
    });
    const save = document.createElement('button');
    save.type = 'button';
    save.className = 'gdh-wallet-settings-save';
    save.textContent = '保存设置';
    save.addEventListener('click', () => {
      save.disabled = true;
      const next = { ...(settings.feedSoundPeople || {}) };
      if (select.value) next[key] = select.value;
      else delete next[key];
      persistFeedSoundPeople(next, (ok) => {
        save.disabled = false;
        if (ok) closeColorPalette();
        else status.textContent = '保存失败，请重试。';
      });
    });
    buttons.append(preview, save);

    const hint = document.createElement('p');
    hint.textContent = '全局静音时，这里单独选的音效照样会响。默认全部无声。';

    panel.append(header, who, field, buttons, hint, status);
    for (const type of ['pointerdown', 'mousedown', 'click', 'keydown']) {
      panel.addEventListener(type, (event) => {
        event.stopPropagation();
        if (type === 'keydown' && event.key === 'Escape') closeColorPalette();
      });
    }
    document.body.append(panel);
    colorPaletteEl = panel;
    const rect = panel.getBoundingClientRect();
    panel.style.left = `${Math.max(8, Math.min(innerWidth - rect.width - 8, anchorRect.left))}px`;
    panel.style.top = `${Math.max(8, Math.min(innerHeight - rect.height - 8, anchorRect.bottom + 6))}px`;
    select.focus();
  }

  function syncFeedSoundButton(button, ev) {
    const personal = (settings.feedSoundPeople || {})[feedSoundPersonKey(ev)];
    const on = !!feedSoundFor(ev);
    const text = on ? '🔔' : '🔕';
    if (button.textContent !== text) button.textContent = text;
    button.classList.toggle('is-on', on);
    button.classList.toggle('is-custom', !!personal);
  }

  /** 卡片上那个 🔔：和 ☆ 一样一人一个入口，点开设置这个人的提示音。 */
  function attachFeedSoundButton(host, ev) {
    let button = host.querySelector(':scope > .gdh-feed-sound-button');
    if (!button) {
      button = document.createElement('button');
      button.type = 'button';
      button.className = 'gdh-feed-sound-button';
      button.title = '设置这个人的声音提醒';
      button.addEventListener('pointerdown', (event) => event.stopPropagation());
      button.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        openFeedSoundSettings(ev, button.getBoundingClientRect());
      });
      host.appendChild(button);
    }
    syncFeedSoundButton(button, ev);
  }

  // Local WeChat CA rows are not trades. No strategy, translation, wallet
  // tagging or server calls. The only lookup is an exact CA in this GMGN tab.
  const wxTokenCache = new Map(), wxTokenPending = new Map();
  const wxCards = new WeakMap();
  const wxUSD = new Intl.NumberFormat('en-US',{notation:'compact',maximumSignificantDigits:3});
  let wxLookupTimer = 0, wxNextAt = 0;
  const wxAddr = ca => /^0x/i.test(ca) ? ca.toLowerCase() : ca;
  function wxLogo(raw) {
    if (!raw || typeof raw !== 'string' || raw.length>512) return '';
    try {
      const u = new URL(raw, 'https://gmgn.ai/');
      if (u.protocol!=='https:' || u.username || u.password || u.port) return '';
      if (u.hostname==='gmgn.ai' && /^\/(?:external-res[\w-]*|defi\/images|static|images)\//.test(u.pathname)
        || /^(?:img|cdn|static|image)\.gmgn\.ai$/.test(u.hostname)) return u.origin+u.pathname;
    } catch {}
    return '';
  }
  function wxExact(rows, ca) {
    const hits=new Map();
    for(const row of rows) {
      if(typeof row?.address!=='string' || wxAddr(row.address)!==ca || !/^[a-z0-9_-]{1,22}$/i.test(row.chain))continue;
      const chain=row.chain.toLowerCase();
      if((chain==='sol')===ca.startsWith('0x'))continue;
      const mc=Number(row.mcp||row.market_cap||row.mc);
      hits.set(chain,{chain,name:String(row.name||row.symbol||'').slice(0,80),symbol:String(row.symbol||'').slice(0,38),
        logo:wxLogo(row.logo),mc:Number.isFinite(mc)&&mc>0?mc:0});
    }
    return hits.size>1?{ambiguous:true,chains:[...hits.keys()],matches:[...hits.values()]}:hits.values().next().value;
  }
  function wxIcon(el, src, text) {
    el.textContent=Array.from(text||'?')[0];
    if(!src)return;
    const img=document.createElement('img');
    img.alt='';img.referrerPolicy='no-referrer';
    img.onerror=()=>img.remove();
    img.src=src;el.append(img);
  }
  function wxTokenPath(chain,ca) {
    if(!chain)return '';
    const path=poolTokenHref(chain,ca);
    return similarTokenRoute(path)?path:'';
  }
  function wxFollow(event) {
    event.stopPropagation();
    if(!event.isTrusted){event.preventDefault();return;}
    // Modified clicks keep normal browser behaviour, including opening a new tab.
    if(event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey)return;
    event.preventDefault();
    gdhSpaNavigate(event.currentTarget.pathname,false);
  }
  function wxDraw(el,meta,finished=false) {
    const card=wxCards.get(el);
    if(!card)return;
    const {ev,asset,label,mc,chain,zh,link,choices}=card;
    const name=meta?.symbol||meta?.name||'CA';
    const full=meta?.name && meta.name.toLowerCase()!==name.toLowerCase()?' · '+meta.name:'';
    label.textContent=meta?.ambiguous?(zh?'选择链':'Select chain'):name+full;
    label.title=[meta?.symbol,meta?.name].filter(Boolean).join(' · ');
    const network=meta?.chain||(!/^0x/i.test(ev.ca)?'sol':'');
    chain.textContent=network?.toUpperCase()||'EVM';
    mc.textContent=(zh?'市值:':'MC ')+(meta?.mc?'$'+wxUSD.format(meta.mc):'—');
    wxIcon(asset,meta?.logo,name);
    const path=wxTokenPath(network,ev.ca);
    choices.replaceChildren();
    link.hidden=!path;
    if(path){
      link.href=path;
      link.setAttribute('aria-label',(zh?'打开币页':'Open token')+' · '+name+' · '+chain.textContent);
    }else{
      link.removeAttribute('href');
      for(const network of meta?.chains||[]){
        const url=wxTokenPath(network,ev.ca);
        if(!url)continue;
        const a=document.createElement('a');
        a.textContent=network.toUpperCase();a.href=url;
        a.addEventListener('click',wxFollow);
        choices.append(a);
      }
      if(!choices.childElementCount){
        label.textContent=finished||meta?(zh?'链未确认':'Chain unknown'):(zh?'查币中…':'Looking up…');
      }
    }
  }
  // Visible 985 messages and native GMGN rows share one bounded, paced queue.
  function wxResolve(ca,target){
    const cached=wxTokenCache.get(ca);
    if(cached?.until>Date.now()){target.draw(cached.meta,true);return;}
    const local=Date.now()-trackRowsAt<90000 && wxExact(trackRows,ca);
    if(local){
      target.draw(local,false);
      if(local.ambiguous || (local.name && local.symbol && local.logo && local.mc))return;
    }
    if(!wxTokenPending.has(ca))wxTokenPending.set(ca,new Set());
    wxTokenPending.get(ca).add(target);
    wxNextLookup();
  }
  globalThis.__gdhWxLookup=wxResolve;
  function wxNextLookup(){
    if(wxLookupTimer || !wxTokenPending.size)return;
    wxLookupTimer=setTimeout(async()=>{
      const [ca,targets]=wxTokenPending.entries().next().value;
      const live=()=>[...targets].some(t=>t.live());
      try {
        if(!live())return;
        wxNextAt=Date.now()+600;
        const res=await fetch('/vas/api/v1/search_v3?q='+encodeURIComponent(ca),{
          credentials:'same-origin',cache:'no-store',redirect:'error',
          headers:{Accept:'application/json'},signal:AbortSignal.timeout(3500)});
        if(!res.ok){
          if([401,403,429].includes(res.status))wxNextAt=Date.now()+60000;
          return;
        }
        const json=await res.json();
        if(!live() || json?.code!==0 || !Array.isArray(json.data?.coins))return;
        const meta=wxExact(json.data.coins,ca);
        if(wxTokenCache.size>=128)wxTokenCache.delete(wxTokenCache.keys().next().value);
        wxTokenCache.set(ca,{meta,until:Date.now()+(meta?60000:15000)});
        if(meta)for(const t of targets)if(t.live())t.draw(meta,true);
      } catch { wxNextAt=Date.now()+3000; }
      finally {
        for(const t of targets)if(t.live())t.done?.();
        wxTokenPending.delete(ca);wxLookupTimer=0;wxNextLookup();
      }
    },Math.max(0,wxNextAt-Date.now()));
  }
  const wxVisible = new IntersectionObserver(entries=>{
    for(const {target:el,isIntersecting} of entries){
      if(!isIntersecting || !el.isConnected)continue;
      wxVisible.unobserve(el);
      const card=wxCards.get(el);
      wxResolve(wxAddr(card.ev.ca),{
        live:()=>el.isConnected,
        draw:(meta,finished)=>wxDraw(el,meta,finished),
        done:()=>{if(card.link.hidden && !card.choices.childElementCount)wxDraw(el,null,true);}
      });
    }
  });
  function localWeChatCard(ev,cache){
    const existing=cache.get(ev.key);
    if(existing){
      const {time}=wxCards.get(existing),next=fomoFeedRelTime(ev.ts);
      if(time.textContent!==next)time.textContent=next;
      return existing;
    }
    const el=document.createElement('div');
    el.className='gdh-wx-ca';
    const root=el.attachShadow({mode:'closed'});
    // Some Chinese GMGN pages keep html[lang=en]. Check terms in the tracking panel.
    const tracking=document.querySelector('[data-sentry-component="WalletTrack"]');
    const zh=/^zh/i.test(document.documentElement.lang)||/市值|钱包追踪|买入|卖出|建仓|清仓/.test(tracking?.textContent||'');
    function node(tag,parent,text='',cls=''){
      const x=document.createElement(tag);x.textContent=text;if(cls)x.className=cls;parent.append(x);return x;
    }
    node('style',root,cssWx);
    const stack=node('section',root);
    const link=node('a',stack,'','open');link.hidden=true;
    link.addEventListener('click',wxFollow);
    stack.addEventListener('pointerdown',e=>e.stopPropagation());
    stack.addEventListener('auxclick',e=>e.stopPropagation());
    const dt=new Date(ev.ts),pad=n=>String(n).padStart(2,'0');
    const stamp=dt.getFullYear()+'-'+pad(dt.getMonth()+1)+'-'+pad(dt.getDate())+' '+dt.toTimeString().slice(0,8);
    node('div',stack,stamp,'stamp');
    const time=node('time',stack,fomoFeedRelTime(ev.ts));time.title=stamp;
    const by=node('div',stack,'','by'),author=node('i',by);
    wxIcon(author,ev.avatar,ev.sender);
    node('b',by,ev.sender||(zh?'群友':'Member')).title=ev.sender;
    if(ev.mode==='focus'||ev.mode==='hot'){
      const star=node('span',by,'★','hot');
      star.setAttribute('role','img');
      star.setAttribute('aria-label',zh?'重点提醒':'Priority');
    }
    const token=node('div',stack,'','token');
    node('span',token,zh?'提及':'Mention','action');
    const chain=node('small',token),asset=node('i',token),label=node('b',token);
    const choices=node('span',token,'','choices');
    const mc=node('span',stack,'','mc');
    const copy=node('button',stack);
    const display=ev.ca.slice(0,6)+'…'+ev.ca.slice(-5);
    const address=node('span',copy,display);
    const source=node('span',stack,'','wx-source');
    source.setAttribute('role','img');
    source.setAttribute('aria-label',zh?'微信':'WeChat');
    copy.type='button';copy.title=(zh?'复制地址':'Copy address')+'\n'+ev.ca;
    copy.setAttribute('aria-label',zh?'复制合约地址':'Copy token address');
    let restore;
    copy.addEventListener('click',async e=>{
      e.preventDefault();e.stopPropagation();
      if(!e.isTrusted)return;
      try{await navigator.clipboard.writeText(ev.ca);address.textContent=zh?'已复制':'Copied';}
      catch{address.textContent=ev.ca;copy.style.userSelect='all';}
      clearTimeout(restore);
      restore=setTimeout(()=>{address.textContent=display;copy.style.userSelect='';},2200);
    });
    wxCards.set(el,{ev,zh,author,asset,label,mc,chain,link,choices,time});
    wxDraw(el);
    cache.set(ev.key,el);
    el.gdhReleaseLocal=()=>{wxVisible.unobserve(el);clearTimeout(restore);};
    wxVisible.observe(el);
    return el;
  }
  const cssWx=`
    section{display:grid;grid-template-columns:minmax(0,1fr) auto;flex:1;min-width:0;align-items:center;gap:4px 6px;line-height:18px;font-size:13px;text-align:left}
    div{display:flex;align-items:center;gap:5px;min-width:0;height:18px}
    .open{position:absolute;inset:0;cursor:pointer}
    a:focus-visible,button:focus-visible{outline:1px solid #54dbaa;outline-offset:-2px}
    .by,.token{grid-column:1/-1}
    .stamp,.mc,time,small,.action,button{color:#8b93a1;white-space:nowrap}
    .stamp,.mc,time{font-variant-numeric:tabular-nums}
    time,button{justify-self:end}
    .stamp{overflow:hidden;grid-area:1/1/2/3;padding-right:40px}
    time{grid-area:1/2}
    i{display:grid;place-items:center;flex:none;position:relative;width:16px;height:16px;border-radius:50%;overflow:hidden;background:#2a3334;color:#78d9bc;font:10px/16px system-ui}
    img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
    b,button span{white-space:nowrap;text-overflow:ellipsis;overflow:hidden;min-width:0}
    b{font-weight:600}
    small{font:inherit;flex:none}
    .hot{flex:none;color:#edb93e;font-size:12px}
    .action::before{content:'';display:inline-block;border-radius:50%;width:9px;height:9px;margin-right:4px;background:#45c797}
    small::before{content:'('}small::after{content:')'}
    .choices{display:flex;gap:7px;overflow:auto;font-size:12px}
    .choices:empty{display:none}
    .choices a{color:#59dab1;position:relative;text-decoration:underline}
    .token:has(.choices a) :is(.action,small,i){display:none}
    .token:has(.choices a) b{flex:none}
    .choices:not(:empty){min-width:0;scrollbar-width:thin}
    .mc{font-size:12px}
    .wx-source{position:absolute;right:7px;bottom:12px;width:16px;height:16px;pointer-events:none;
      background:url("data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A//www.w3.org/2000/svg%22%20viewBox%3D%220%200%2032%2032%22%3E%3Crect%20width%3D%2232%22%20height%3D%2232%22%20rx%3D%228%22%20fill%3D%22%2307c160%22/%3E%3Cpath%20fill%3D%22white%22%20d%3D%22M7%2019C4.6%2017.4%203%2015.3%203%2012.6%203%208.1%207.4%204.5%2013%204.5s10%203.6%2010%208.1-4.4%208.2-10%208.2c-1.2%200-2.5-.2-3.6-.5l-3.6%202z%22/%3E%3Cpath%20fill%3D%22white%22%20stroke%3D%22%2307c160%22%20stroke-width%3D%221.5%22%20stroke-linejoin%3D%22round%22%20d%3D%22M26.8%2024.7l.9%203.5-3.6-1.9a11%2011%200%200%201-3.3.5c-5%200-9-3.3-9-7.4s4-7.4%209-7.4%209%203.3%209%207.4c0%202.1-1.2%204-3%205.3z%22/%3E%3Cg%20fill%3D%22%2307c160%22%3E%3Ccircle%20cx%3D%229.5%22%20cy%3D%2210.5%22%20r%3D%221.35%22/%3E%3Ccircle%20cx%3D%2216.5%22%20cy%3D%2210.5%22%20r%3D%221.35%22/%3E%3Ccircle%20cx%3D%2218%22%20cy%3D%2218%22%20r%3D%221.2%22/%3E%3Ccircle%20cx%3D%2223.8%22%20cy%3D%2218%22%20r%3D%221.2%22/%3E%3C/g%3E%3C/svg%3E") center / contain no-repeat}
    button{position:relative;display:flex;align-items:center;gap:6px;margin-right:18px;cursor:pointer;border:none;padding:0 2px;background:none;font:inherit;font-size:12px;max-width:130px}
    button::after{content:'';display:block;width:7px;height:8px;flex:none;border:1px solid currentColor;border-radius:2px;box-shadow:-2px -2px 0 -1px currentColor;margin-left:2px}
    button:hover,.open:hover~.token b{color:#54dbaa}
    .open:hover~.token b{text-decoration:underline}
    .open~div,.open~time,.open~.mc{pointer-events:none}
    .choices,.choices a{pointer-events:auto}
    @container (max-height:85px){
      section{row-gap:2px}
      .stamp{display:none}
      .by{grid-area:1/1/2/3;padding-right:40px}
      .token{grid-row:2}
      .mc{grid-area:3/1}button{grid-area:3/2}
      .wx-source{bottom:5px}
    }
    @container (max-height:58px){
      section{font-size:12px;row-gap:2px}
      .by{grid-area:1/1;padding-right:0}
      time{display:none}
      button{grid-area:1/2;max-width:94px;margin-right:0}
      .wx-source{bottom:4px;width:14px;height:14px}
      .token{grid-area:2/1;gap:4px}
      .action{display:none}
      .mc{grid-area:2/2;justify-self:end;margin-right:16px}
      .mc,button,small{font-size:11px}
    }
  `;
  globalThis.__gdhWxAvatar=(keys,data)=>{
    for(const cache of [fomoFeedCards,...nativeTrackerFeedCards.values()])for(const key of keys){
      const card=wxCards.get(cache.get(key));
      if(card)wxIcon(card.author,data,card.ev.sender);
    }
  };

  // Only the isolated extension world holds the CA. The page recycler gets a
  // random slot key and time, so it cannot read the address from its projection.
  let wechatRows = globalThis.__gdhWxRows || [];
  globalThis.__gdhWxRender = rows => {
    wechatRows = rows;
    if(!rows.length)wxTokenCache.clear();
    if (document.body) scanFomoFeed();
  };
  function interleaveWeChat(events) {
    return wechatRows.length ? events.concat(wechatRows).sort((a,b)=>b.ts-a.ts) : events;
  }

  function fomoFeedCardFor(ev, cache = fomoFeedCards) {
    if (ev.source === 'wechat') return localWeChatCard(ev, cache);
    let el = cache.get(ev.key);
    if (!(el instanceof HTMLElement) || GdhMonitorFeedFilters.cardChanged(el, ev)) {
      const previous = el;
      el = buildFomoFeedCard(ev);
      previous?.remove();
      cache.set(ev.key, el);
    }
    el.gdhRenderedEvent = ev;
    globalThis.GdhBuyStrategies?.tagFeed(el, ev);
    if (el.dataset.gdhStrategyWallet || el.dataset.gdhStrategyHandle || el.dataset.gdhStarHost) syncFeedStar(el);
    applyFomoFeedTableLayout(el);
    // 相对时间只在文案变化时写，避免和 MutationObserver 互相触发
    const timeEl = el.querySelector('.gdh-fomofeed__time, .gdh-fomofeed__ttime');
    const next = fomoFeedRelTime(ev.ts);
    if (timeEl && timeEl.textContent !== next) timeEl.textContent = next;
    applyTrackerTokenRelation(el, ev.addr, ev.symbol, ev.chain, el.classList.contains('is-table'));
    applyTrackerSideColor(el, settings.enableTrackerSideColor === false ? '' : trackerRowSide(el));
    // 卡片是缓存复用的，铃铛状态要跟着设置变化重新画。
    const bell = el.querySelector('.gdh-feed-sound-button');
    if (bell) syncFeedSoundButton(bell, ev);
    return el;
  }

  document.addEventListener('gdh-navigation-error', () => showTrackToast('GMGN 站内跳转暂不可用，请点击原生代币入口；未刷新页面'));

  // 固定行高模式下同屏最多混排几张：位移只发生在挂载窗口内，插太多会把
  // 「scrollTop ÷ 行高 → 该挂载哪些行」的映射拉出 overscan 冗余，底部会露白
  const FOMO_FEED_INLINE_CAP = 6;
  const fomoFeedShifted = new Set();
  let fomoFeedReflowRaf = 0;
  const fomoFeedScrollTargets = new WeakSet();

  function clearFomoFeedShifts() {
    for (const el of fomoFeedShifted) {
      if (el.isConnected) el.style.translate = '';
    }
    fomoFeedShifted.clear();
  }

  function pollPumpFeed() {
    if (settings.enablePumpFeed === false) return;
    if (!document.querySelector(TRACK_TAB_CELL) && !trackerCards().length
      && document.documentElement?.getAttribute('data-gdh-buy-aggregate-active') !== '1') return;
    pumpFeedLastPollAt = Date.now();
    const request = ++feedRequest.pump;
    try {
      chrome.runtime.sendMessage({ type: 'pump-feed' }, (resp) => {
        if (chrome.runtime.lastError || request !== feedRequest.pump) return;
        if (!resp?.ok) {
          if (['not-connected', 'session-changed'].includes(resp?.reason)) { pumpFeedEvents = []; pumpDefaultWallets = new Set(); publishBuyAggregateFeeds(['pump']); scheduleScan(); }
          return;
        }
        pumpFeedEvents = GdhMonitorFeedFilters.prepareCards(resp.events, trackingFeedEventIdentity);
        pumpDefaultWallets = new Set(
          (Array.isArray(resp.defaultWallets) ? resp.defaultWallets : [])
            .map((item) => String(item || '')).filter(Boolean),
        );
        publishBuyAggregateFeeds();
        scheduleScan();
      });
    } catch {
      // 扩展上下文失效
    }
  }

  /** 一条原生虚拟行应继承多少插卡位移。afterTop 使用未位移的列表坐标。 */
  function fomoFeedInsertionShift(rowTop, inserts) {
    let shift = 0;
    for (const insert of inserts) {
      if (insert.afterTop <= rowTop + 0.25) shift += insert.height;
    }
    return shift;
  }

  /**
   * 滚动时 Virtuoso 会先挂新行、稍后主扫描才重排。旧逻辑让新行短暂保持 translate=""，
   * 直接压进绝对定位的 fomo 卡区域。这里只读取当前插卡阈值并修正已挂载行，
   * 不重新配对事件、不发请求，单帧工作量最多约 13 行 × 6 卡。
   */
  function refreshFomoFeedFixedRowShifts() {
    const cards = trackerCards().filter((card) => card.isConnected);
    const rows = [];
    for (const card of cards) {
      const info = fomoFeedFixedRow(card);
      if (info) rows.push({ card, ...info });
    }
    if (!rows.length) return;
    rows.sort((a, b) => a.top - b.top);
    const spacer = rows[0].wrap.parentElement;
    if (!(spacer instanceof HTMLElement)) return;
    const inserts = [...fomoFeedCards.values()]
      .filter((el) => el.isConnected && el.parentElement === spacer && el.classList.contains('is-abs'))
      .map((el) => ({
        afterTop: Number.parseFloat(el.dataset.gdhFomoAfterTop),
        height: el.offsetHeight + 2,
      }))
      .filter((item) => Number.isFinite(item.afterTop) && item.height > 0);

    const stillShifted = new Set();
    let collapsed = 0;
    for (const row of rows) {
      const amount = fomoFeedInsertionShift(row.top, inserts) + collapsed;
      const shift = amount ? `0 ${amount}px` : '';
      if ((row.wrap.style.translate || '') !== shift) row.wrap.style.translate = shift;
      if (amount) { fomoFeedShifted.add(row.wrap); stillShifted.add(row.wrap); }
      if (row.card.dataset.gdhTokenBlocked === '1') collapsed -= row.h;
    }
    for (const el of [...fomoFeedShifted]) {
      if (!stillShifted.has(el)) {
        if (el.isConnected) el.style.translate = '';
        fomoFeedShifted.delete(el);
      }
    }
  }

  function scheduleFomoFeedRowReflow() {
    if (fomoFeedReflowRaf) return;
    if (!document.querySelector('.gdh-fomofeed.is-abs, .gdh-wx-ca.is-abs, [data-gdh-token-blocked="1"]')) return;
    fomoFeedReflowRaf = window.requestAnimationFrame(() => {
      fomoFeedReflowRaf = 0;
      refreshFomoFeedFixedRowShifts();
    });
  }

  /** 从 GMGN 虚拟行的原生 transform 中读取 Y 坐标；插件绝不改写这个属性。 */
  function fomoFeedNativeTransformY(raw) {
    const value = String(raw || '').trim();
    if (!value || value === 'none') return Number.NaN;
    let match = value.match(/translateY\(\s*(-?[\d.]+)px\s*\)/i);
    if (match) return Number.parseFloat(match[1]);
    match = value.match(/translate3d\(\s*-?[\d.]+px\s*,\s*(-?[\d.]+)px\s*,\s*-?[\d.]+px\s*\)/i);
    if (match) return Number.parseFloat(match[1]);
    match = value.match(/translate\(\s*-?[\d.]+px\s*,\s*(-?[\d.]+)px\s*\)/i);
    if (match) return Number.parseFloat(match[1]);
    match = value.match(/matrix\(\s*([^)]+)\)/i);
    if (match) {
      const parts = match[1].split(',').map((item) => Number.parseFloat(item));
      if (parts.length === 6 && parts.every(Number.isFinite)) return parts[5];
    }
    match = value.match(/matrix3d\(\s*([^)]+)\)/i);
    if (match) {
      const parts = match[1].split(',').map((item) => Number.parseFloat(item));
      if (parts.length === 16 && parts.every(Number.isFinite)) return parts[13];
    }
    return Number.NaN;
  }

  /** 追踪行的绝对定位包装（GMGN 可能用 inline top、transform 或两者共同定位）。 */
  function fomoFeedFixedRow(cardEl) {
    // 卡片模式:追踪卡的父层就是虚拟化外壳(行高 64.5)。
    // 表格模式:卡在 内容DIV → <a> → 外壳(行高 44)，隔了两层。所以向上找几层，
    // 不能只看 parentElement——找不到会误判成流式布局，退化去插兄弟节点造成重叠。
    let wrap = cardEl.parentElement;
    for (let level = 0; level < 4 && wrap instanceof HTMLElement; level += 1) {
      if ((wrap.style.position || '') === 'absolute') {
        const inlineTop = Number.parseFloat(wrap.style.top);
        const transformY = fomoFeedNativeTransformY(wrap.style.transform);
        const hasInlineTop = Number.isFinite(inlineTop);
        const hasTransformY = Number.isFinite(transformY);
        const top = (hasInlineTop ? inlineTop : 0) + (hasTransformY ? transformY : 0);
        const h = Number.parseFloat(wrap.style.height) || wrap.offsetHeight;
        if ((hasInlineTop || hasTransformY) && h > 0) return { wrap, top, h };
        return null;
      }
      wrap = wrap.parentElement;
    }
    return null;
  }

  function teardownFomoFeed() {
    for (const el of fomoFeedCards.values()) { el.gdhReleaseLocal?.();el.remove(); }
    fomoFeedCards.clear();
    for (const cache of nativeTrackerFeedCards.values()) for (const el of cache.values()) { el.gdhReleaseLocal?.();el.remove(); }
    nativeTrackerFeedCards.clear();
    clearFomoFeedShifts();
    resetFomoFeedTableLayout();
  }

  let fomoFeedLastMode = null;

  let nativeTrackerFeeds = new Map();
  const nativeTrackerFeedCards = new Map();
  let nativeTrackerFeedRaf = 0;
  let nativeTrackerFeedDetails = null;
  function showNativeTrackerFeedDetails(anchor, ev) {
    nativeTrackerFeedDetails?.remove();
    const panel = document.createElement('div');
    panel.className = 'gdh-fomofeed-details';
    panel.setAttribute('popover', 'auto');
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Full post / 完整观点');
    const head = document.createElement('div');
    head.className = 'gdh-fomofeed-details__head';
    const title = document.createElement('strong');
    title.textContent = [ev.name || ev.handle, ev.symbol].filter(Boolean).join(' · ');
    const close = document.createElement('button');
    close.type = 'button';
    close.textContent = '×';
    close.setAttribute('aria-label', 'Close / 关闭');
    close.onclick = () => panel.remove();
    head.append(title, close);
    const body = document.createElement('div');
    body.className = 'gdh-fomofeed-details__body';
    const text = document.createElement('div');
    text.className = 'gdh-fomofeed__thesis';
    text.textContent = ev.comment;
    body.appendChild(text);
    panel.append(head, body);
    document.body.appendChild(panel);
    nativeTrackerFeedDetails = panel;
    panel.addEventListener('toggle', event => { if (event.newState === 'closed') panel.remove(); });
    panel.showPopover?.();
    queueFomoTranslate(text, ev.comment);
    const rect = anchor.getBoundingClientRect();
    panel.style.left = `${Math.max(8, Math.min(rect.left, innerWidth - panel.offsetWidth - 8))}px`;
    const top = Math.max(8, Math.min(rect.bottom + 6, innerHeight - panel.offsetHeight - 8));
    panel.style.top = `${top}px`;
    // A late translation may be longer than the original. Grow only into the
    // remaining viewport, then scroll inside the detail panel, never the list.
    panel.style.maxHeight = `${Math.min(560, innerHeight - top - 8)}px`;
    close.focus({ preventScroll: true });
  }

  function prepareNativeTrackerFeedComment(card, ev) {
    if (!ev.comment || !['thesis', 'refund'].includes(ev.type)) return;
    if (card.querySelector('.gdh-fomofeed__preview')) return;
    // Native slots are fixed-height: never center a tall original/translation
    // stack inside one slot. Keep the author/token rows and one readable preview;
    // the full text lives outside the recycler, so translations cannot move rows.
    const preview = document.createElement('button');
    preview.type = 'button';
    preview.className = 'gdh-fomofeed__preview';
    preview.textContent = ev.comment;
    preview.title = 'Read full post and translation / 点击查看全文和译文';
    preview.setAttribute('aria-label', preview.title);
    preview.onclick = event => {
      event.preventDefault();
      event.stopPropagation();
      showNativeTrackerFeedDetails(preview, ev);
    };
    card.appendChild(preview);
  }

  function mountNativeTrackerFeeds(refresh = false) {
    for (const [panel, cache] of nativeTrackerFeedCards) {
      if (!panel.isConnected) { for(const el of cache.values())el.gdhReleaseLocal?.(); nativeTrackerFeedCards.delete(panel); continue; }
      for (const [key, card] of cache) if (!nativeTrackerFeeds.has(key)) { card.gdhReleaseLocal?.();card.remove(); cache.delete(key); }
    }
    for (const slot of document.querySelectorAll('[data-gdh-native-recycler="1"] [data-gdh-native-feed-key]')) {
      const key = slot.getAttribute('data-gdh-native-feed-key');
      const ev = nativeTrackerFeeds.get(key);
      if (!ev) { slot.replaceChildren(); continue; }
      const panel = slot.closest('[data-gdh-native-recycler="1"]');
      let cache = nativeTrackerFeedCards.get(panel);
      if (!cache) { cache = new Map(); nativeTrackerFeedCards.set(panel, cache); }
      // During scrolling, an already-mounted card needs no badge/layout work.
      // The idle full scan still refreshes time, sound and relation settings.
      if (!refresh && cache.get(key)?.parentElement === slot) continue;
      const card = fomoFeedCardFor(ev, cache);
      card.classList.remove('is-abs');
      card.classList.add('is-native');
      prepareNativeTrackerFeedComment(card, ev);
      if (card.style.top) card.style.top = '';
      delete card.dataset.gdhFomoAfterTop;
      if (card.parentElement !== slot) slot.replaceChildren(card);
    }
    for (const [key, card] of fomoFeedCards) {
      card.gdhReleaseLocal?.();
      card.remove();
      fomoFeedCards.delete(key);
    }
  }

  function scheduleNativeTrackerFeeds() {
    if (nativeTrackerFeedRaf || !document.querySelector('[data-gdh-native-recycler="1"]')) return;
    nativeTrackerFeedRaf = requestAnimationFrame(() => { nativeTrackerFeedRaf = 0; mountNativeTrackerFeeds(); });
  }

  function scheduleNativeTrackerFeedMutations(records) {
    // Full-scan scheduling below may return on the first unrelated mutation.
    // Inspect the complete batch first so recycled feed slots cannot be skipped.
    for (const record of records) {
      const target = record.target instanceof Element ? record.target : record.target?.parentElement;
      if (record.attributeName === 'data-gdh-native-feed-key'
        || (record.type === 'childList' && target?.closest('[data-gdh-native-recycler="1"]')
          && !target.closest('[data-gdh-xxw-view]'))) {
        scheduleNativeTrackerFeeds();
        return;
      }
    }
  }

  function scanFomoFeed() {
    // 屏蔽折叠和 fomo 混排是两件事：就算关掉了 fomo 推送，被屏蔽的行照样得折叠掉
    if (!wechatRows.length && settings.enableFomoFeed === false && settings.enablePumpFeed === false) {
      nativeTrackerFeeds.clear();
      publishTrackerProjection('feeds', []);
      teardownFomoFeed();
      collapseBlockedTrackerRows();
      return;
    }
    // 卡片/表格模式切换后，旧模式的卡片结构不能留着——整体重建
    const mode = isTrackerTableMode() ? 'table' : 'card';
    if (fomoFeedLastMode !== null && fomoFeedLastMode !== mode) teardownFomoFeed();
    fomoFeedLastMode = mode;
    // 追踪流在页面上才拉取；到点自动补一轮（setInterval 之外的即时首拉）
    if (settings.enableFomoFeed !== false && Date.now() - fomoFeedLastPollAt > FOMO_FEED_POLL_MS) pollFomoFeed();
    if (settings.enablePumpFeed !== false && Date.now() - pumpFeedLastPollAt > FOMO_FEED_POLL_MS) pollPumpFeed();

    const cards = trackerCards().filter((c) => c.isConnected);
    if (document.querySelector('[data-gdh-native-recycler="1"]')) {
      // 让原生 recycler 同时决定过滤后的总行数、占位高度与可见窗口。
      // 去重在 MAIN 对完整原生 data 执行，不随当前挂载的行来回增删推送。
      const events = interleaveWeChat(visibleTrackingFeedEvents());
      nativeTrackerFeeds = new Map(events.map(ev => [ev.key, ev]));
      clearFomoFeedShifts();
      document.querySelectorAll('[data-gdh-native-recycler="1"] [data-gdh-token-blocked]').forEach(el => el.removeAttribute('data-gdh-token-blocked'));
      if (mode === 'table') syncFomoFeedTableLayout(cards);
      publishTrackerProjection('feeds', events.map(ev => ({
        key: ev.key, ts: ev.ts, type: ev.type, source: ev.source, addr: ev.addr,
        chain: ev.chain, tx: ev.tx, pumpWallet: ev.pumpWallet, usd: ev.usd,
      })));
      mountNativeTrackerFeeds(true);
      return;
    }
    nativeTrackerFeeds.clear();
    publishTrackerProjection('feeds', []);
    const events = interleaveWeChat(visibleTrackingFeedEvents(nativeTrackingFeedRows(cards)));
    if (!events.length || !cards.length) {
      teardownFomoFeed();
      // 没有 fomo 卡要插，但被屏蔽的行仍要折叠——否则屏蔽完就是一排空白
      if (cards.length) layoutFomoFeedFixed(cards, new Map());
      return;
    }

    if (mode === 'table') syncFomoFeedTableLayout(cards);

    const withTs = cards
      .map((el) => ({ el, ts: Number(el.getAttribute('data-gdh-track-ts')) || 0 }))
      .filter((item) => item.ts > 0)
      .sort((a, b) => b.ts - a.ts);
    const oldest = withTs.length ? withTs[withTs.length - 1] : null;
    const headCard = withTs[0]?.el || cards[0];
    // GMGN 现网追踪流是固定行高公式布局（行推不动），走位移插卡；
    // 万一改版回流式布局，仍走原来的行内插入
    const fixedMode = !!fomoFeedFixedRow(headCard);

    // key -> {ev, anchor}；anchor='head' 表示直接插在第一条原生记录之前。
    const placements = new Map();
    let headCount = 0;
    let inlineCount = 0;
    for (const ev of events) {
      if (!withTs.length) {
        // page-bridge 没拿到行时间时仍直接插进追踪列表，不再创建独立顶部暂存条。
        if (headCount < FOMO_FEED_HEAD_CAP) { placements.set(ev.key, { ev, anchor: 'head' }); headCount += 1; }
        continue;
      }
      let anchor = null;
      for (const item of withTs) {
        if (item.ts >= ev.ts) anchor = item;
        else break;
      }
      if (!anchor) {
        // 比所有已挂载行都新：直接插在第一条原生记录之前。
        if (headCount < FOMO_FEED_HEAD_CAP) { placements.set(ev.key, { ev, anchor: 'head' }); headCount += 1; }
        continue;
      }
      // 锚到了最老的已挂载行：无法确认它下面还有没有更老的未挂载行，先不摆
      if (anchor === oldest && withTs.length > 1) continue;
      if (fixedMode) {
        if (inlineCount >= FOMO_FEED_INLINE_CAP) continue;
        if (!fomoFeedFixedRow(anchor.el)) continue;
        placements.set(ev.key, { ev, anchor: anchor.el });
        inlineCount += 1;
        continue;
      }
      // 流式布局：专属外壳检查——锚卡的父层里只能有它这一张追踪卡，
      // 否则那是列表容器（插进去=插队）
      const parent = anchor.el.parentElement;
      if (!parent || parent.querySelectorAll(TRACKER_SYMBOL_CELL).length > 1) continue;
      placements.set(ev.key, { ev, anchor: anchor.el });
    }

    // 移除不再显示的
    for (const [key, el] of fomoFeedCards) {
      if (!placements.has(key)) {
        el.gdhReleaseLocal?.();
        el.remove();
        fomoFeedCards.delete(key);
      }
    }

    // 锚定分组：同一锚下按时间新→旧
    const byAnchor = new Map();
    const headItems = [];
    for (const it of placements.values()) {
      if (it.anchor === 'head') { headItems.push(it.ev); continue; }
      if (!byAnchor.has(it.anchor)) byAnchor.set(it.anchor, []);
      byAnchor.get(it.anchor).push(it.ev);
    }

    if (fixedMode) {
      layoutFomoFeedFixed(cards, byAnchor, headItems);
      return;
    }
    clearFomoFeedShifts();
    let headPrev = null;
    for (const ev of headItems) {
      const el = fomoFeedCardFor(ev);
      el.classList.remove('is-abs');
      delete el.dataset.gdhFomoAfterTop;
      if (el.style.top) el.style.top = '';
      if (!headPrev) {
        if (headCard.previousElementSibling !== el) headCard.insertAdjacentElement('beforebegin', el);
      } else if (headPrev.nextElementSibling !== el) {
        headPrev.insertAdjacentElement('afterend', el);
      }
      headPrev = el;
    }
    for (const [anchorEl, list] of byAnchor) {
      let prev = anchorEl;
      for (const ev of list) {
        const el = fomoFeedCardFor(ev);
        el.classList.remove('is-abs');
        delete el.dataset.gdhFomoAfterTop;
        if (el.style.top) el.style.top = '';
        if (prev.nextElementSibling !== el) prev.insertAdjacentElement('afterend', el);
        prev = el;
      }
    }
  }

  /**
   * 固定行高模式的摆法。GMGN 追踪流的行包装是 position:absolute，原生版本可能用
   * top、transform 或两者共同定位。插件不碰这两个属性，只用独立 CSS translate 给
   * 锚行之后的挂载行让位，再把 fomo 卡绝对定位进空隙。React 重写原生坐标与插件
   * 位移互不覆盖；锚行被卸载时卡和位移一起回收，视口之外的列表零影响。
   */
  /** 只做「把被屏蔽的行折叠掉」，复用混排那套位移；没有 fomo 事件时也要能跑。 */
  function collapseBlockedTrackerRows() {
    const cards = trackerCards().filter((c) => c.isConnected);
    if (cards.length) layoutFomoFeedFixed(cards, new Map());
  }

  function layoutFomoFeedFixed(cards, byAnchor, headItems = []) {
    const rows = [];
    for (const card of cards) {
      const info = fomoFeedFixedRow(card);
      if (info) rows.push({ card, wrap: info.wrap, top: info.top, h: info.h });
    }
    if (!rows.length) { clearFomoFeedShifts(); return; }
    rows.sort((a, b) => a.top - b.top);
    const spacer = rows[0].wrap.parentElement;
    if (!(spacer instanceof HTMLElement)) { clearFomoFeedShifts(); return; }

    const stillShifted = new Set();
    let cum = 0;
    let headInner = 0;
    for (const ev of headItems) {
      const el = fomoFeedCardFor(ev);
      el.classList.add('is-abs');
      if (el.parentElement !== spacer) spacer.appendChild(el);
      el.dataset.gdhFomoAfterTop = String(rows[0].top);
      const top = `${rows[0].top + headInner}px`;
      if (el.style.top !== top) el.style.top = top;
      headInner += el.offsetHeight + 2;
    }
    cum = headInner;
    for (const row of rows) {
      const shift = cum ? `0 ${cum}px` : '';
      if ((row.wrap.style.translate || '') !== shift) row.wrap.style.translate = shift;
      if (cum) { fomoFeedShifted.add(row.wrap); stillShifted.add(row.wrap); }
      // 被屏蔽的币：这一行只是视觉隐藏，位置还占着（固定行高公式布局，行推不动）。
      // 给后面的行一个负位移把它这一格吃掉，屏蔽后就不会留一排空白了。
      // 判据取 DOM 上的标记而不是 isTokenBlocked()——标记是「真的已经隐藏了」的凭证。
      // 若特别关注扫描没跑（功能被关掉），行还看得见却被位移吃掉，后面的行就会压上来。
      if (row.card.dataset.gdhTokenBlocked === '1') {
        cum -= row.h;
        continue; // 锚都没了，别再往它下面插 fomo 卡
      }
      const group = byAnchor.get(row.card);
      if (!group) continue;
      let inner = 0;
      for (const ev of group) {
        const el = fomoFeedCardFor(ev);
        el.classList.add('is-abs');
        if (el.parentElement !== spacer) spacer.appendChild(el);
        el.dataset.gdhFomoAfterTop = String(row.top + row.h);
        const top = `${row.top + row.h + cum + inner}px`;
        if (el.style.top !== top) el.style.top = top;
        inner += el.offsetHeight + 2;
      }
      cum += inner;
    }
    // 不再需要位移的行（锚卸载/事件走掉）只清插件自己的 translate
    for (const el of [...fomoFeedShifted]) {
      if (!stillShifted.has(el)) {
        if (el.isConnected) el.style.translate = '';
        fomoFeedShifted.delete(el);
      }
    }
    // 统一走同一套阈值计算，确保全量布局与滚动轻量重排结果完全一致。
    refreshFomoFeedFixedRowShifts();
  }

  // ---- 代币页：全部底池 ----
  // GMGN 的「池信息」面板只显示主池（它自己的接口就只返回一条）。这里把 DexScreener
  // 那份完整清单补在同一个位置，按流动性降序，点行直达 DexScreener。
  const POOL_CHAINS = new Set(['bsc', 'sol', 'eth', 'base', 'robinhood']);
  const POOLS_SHOW = 8;
  const POOLS_CACHE_MAX = 60;
  const poolsState = new Map();
  let poolsExpanded = false;

  /** GMGN 的池信息面板。sentry 标记是构建期属性，部分用户没有，所以用文案兜底。 */
  function gmgnPoolPanel() {
    const marked = document.querySelector('[data-sentry-component="PoolInfo"]');
    if (marked instanceof HTMLElement) return marked;
    for (const el of document.querySelectorAll('div')) {
      if (el.children.length > 4 || el.querySelector('.gdh-pools')) continue;
      if (/池信息/.test((el.textContent || '').slice(0, 24))) return el;
    }
    return null;
  }

  function poolLiqText(value) {
    const n = Number(value) || 0;
    if (n >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
    if (n >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
    return `$${n.toFixed(0)}`;
  }

  /**
   * 底池对面那个币在 GMGN 上的页面。v4 的原生 ETH 池对面地址是 0x000…000，
   * 那不是代币、GMGN 没有对应页面，返回空串让调用方退回 DexScreener。
   */
  function poolTokenHref(chain, address) {
    const raw = String(address || '').trim();
    if (/^0x[0-9a-fA-F]{40}$/.test(raw)) {
      return /^0x0{40}$/.test(raw) ? '' : `/${chain}/token/${raw.toLowerCase()}`;
    }
    // Solana 地址区分大小写，原样保留
    if (chain === 'sol' && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(raw)) return `/sol/token/${raw}`;
    return '';
  }

  function buildPoolsPanel(anchor, route, data) {
    let panel = document.querySelector('.gdh-pools');
    if (!panel) {
      panel = document.createElement('div');
      // 抄 GMGN 右栏每个分区的容器类，间距和分隔线才对得上
      panel.className = 'gdh-pools px-14px py-12px flex flex-col gap-10px border-b-[1px] border-b-line-100';
    }
    if (panel.previousElementSibling !== anchor) anchor.insertAdjacentElement('afterend', panel);
    const key = `${route.chain}|${route.address}|${data.pools.length}|${poolsExpanded}`;
    if (panel.dataset.gdhPoolsKey === key) return;
    panel.dataset.gdhPoolsKey = key;
    panel.replaceChildren();

    const head = document.createElement('div');
    head.className = 'gdh-pools__head';
    const title = document.createElement('span');
    title.className = 'gdh-pools__title';
    title.textContent = `全部底池 · ${data.total}`;
    const src = document.createElement('span');
    src.className = 'gdh-pools__src';
    src.textContent = 'DexScreener';
    src.title = 'GMGN 只显示主池，这份清单来自 DexScreener';
    head.append(title, src);

    const sum = document.createElement('div');
    sum.className = 'gdh-pools__sum';
    sum.textContent = `合计流动性 ${poolLiqText(data.totalLiq)}`;

    const list = document.createElement('div');
    list.className = 'gdh-pools__list';
    const shown = poolsExpanded ? data.pools : data.pools.slice(0, POOLS_SHOW);
    for (const pool of shown) {
      const row = document.createElement('a');
      row.className = 'gdh-pools__row';
      const gmgnHref = poolTokenHref(route.chain, pool.quoteAddress);
      if (gmgnHref) {
        // href 用真实站内路径，Ctrl/中键等带修饰的点击交给浏览器开新标签；
        // 普通左键走站内无刷新路由，和原生底池徽章一个做法。
        row.href = gmgnHref;
        row.addEventListener('click', (event) => {
          if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          event.stopPropagation();
          gdhSpaNavigate(gmgnHref);
        });
      } else {
        row.href = pool.url || '#';
        row.target = '_blank';
        row.rel = 'noreferrer';
      }
      const pair = document.createElement('span');
      pair.className = 'gdh-pools__pair';
      pair.textContent = pool.quote || '?';
      const dex = document.createElement('span');
      dex.className = 'gdh-pools__dex';
      dex.textContent = pool.dex || '';
      const liq = document.createElement('span');
      liq.className = 'gdh-pools__liq';
      liq.textContent = poolLiqText(pool.liq);
      row.append(pair, dex, liq);
      const volume = `24h 成交额 ${poolLiqText(pool.vol24h)}`;
      row.title = gmgnHref ? `${volume}　点击打开 ${pool.quote || '该币'} 的 GMGN 代币页`
        : /^0x0{40}$/.test(String(pool.quoteAddress || '')) ? `${volume}　原生币没有 GMGN 代币页，点击在 DexScreener 打开`
          : `${volume}　点击在 DexScreener 打开`;
      list.appendChild(row);
    }
    panel.append(head, sum, list);

    if (data.pools.length > POOLS_SHOW) {
      const more = document.createElement('button');
      more.type = 'button';
      more.className = 'gdh-pools__more';
      more.textContent = poolsExpanded ? '收起' : `还有 ${data.pools.length - POOLS_SHOW} 个`;
      more.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        poolsExpanded = !poolsExpanded;
        scheduleScan();
      });
      panel.appendChild(more);
    }
  }

  function scanAllPools() {
    if (settings.enableAllPools === false) {
      document.querySelector('.gdh-pools')?.remove();
      return;
    }
    const route = currentTokenRoute();
    if (!route || !POOL_CHAINS.has(route.chain)) {
      document.querySelector('.gdh-pools')?.remove();
      return;
    }
    const anchor = gmgnPoolPanel();
    if (!anchor) return;                       // 面板还没渲染，下一轮再说
    const key = `${route.chain}|${route.address}`;
    const state = poolsState.get(key);
    if (!state) {
      setBoundedMap(poolsState, key, { loading: true }, POOLS_CACHE_MAX);
      chrome.runtime.sendMessage({ type: 'token-pools', payload: { chain: route.chain, address: route.address } })
        .then((res) => {
          setBoundedMap(
            poolsState,
            key,
            res?.ok ? { data: res } : { failed: true, at: Date.now() },
            POOLS_CACHE_MAX,
          );
          scheduleScan();
        })
        .catch(() => {
          setBoundedMap(poolsState, key, { failed: true, at: Date.now() }, POOLS_CACHE_MAX);
        });
      return;
    }
    // 失败 30 秒后允许重来一次；别永久钉死（Flap 徽章栽过这个坑）
    if (state.failed) {
      if (Date.now() - state.at > 30000) poolsState.delete(key);
      return;
    }
    if (!state.data?.pools?.length) return;
    buildPoolsPanel(anchor, route, state.data);
  }

  // BEGIN GMGN TRACKED SYMBOLS
  let trackRows = [], trackRowsAt = 0, trackTimer, lastProjection = '', lastProjectionAt = 0;
  function syncTrackedWindow() {
    if (location.hostname !== 'gmgn.ai' || window.top !== window) return;
    lastProjection='';
    const minutes=GdhMonitorFeedFilters.trackedMinutes(settings.trackedCaMinutes);
    document.dispatchEvent(new CustomEvent('gdh-track-request',{detail:minutes}));
  }
  function sendTrackProjection() {
    if (!chrome.runtime?.id || settings.enabled === false || location.hostname !== 'gmgn.ai') return;
    const tokens = new Map();
    function add(chain, address, symbol, name, info) {
      if (typeof chain !== 'string' || typeof address !== 'string' || (!symbol && !name)) return;
      const key = chain + ':' + address;
      const previous = tokens.get(key);
      tokens.set(key, {chain, address, symbol:symbol || previous?.symbol, name:name || previous?.name,
        logo:info.logo || previous?.logo, mc:info.mc || previous?.mc,
        at:info.at, mcAt:info.mcAt, fills:info.fills});
    }
    for (const card of trackerCards()) {
      const d = card.dataset;
      if (!d.gdhTrackTs || !d.gdhTrackAddr || !d.gdhTrackChain || !d.gdhTrackMaker ||
          card.closest('[data-gdh-native-feed-key],.gdh-fomofeed')) continue;
      const meta = similarTokenCachedMeta(d.gdhTrackChain, d.gdhTrackAddr);
      add(d.gdhTrackChain, d.gdhTrackAddr, d.gdhTrackSymbol, d.gdhTrackName || meta?.name,
        {logo:meta?.logo,mc:Number(d.gdhTrackMc) || meta?.marketCap,at:Number(d.gdhTrackTs)});
    }
    // Expire stale snapshots when a SPA navigation unmounts the tracker.
    if (Date.now() - trackRowsAt > 90000) trackRows = [];
    for (const t of trackRows) add(t.chain,t.address,t.symbol,t.name,t);
    const rows = [...tokens.values()].sort((a,b)=>b.at-a.at).slice(0,300);
    // Reuse only already delivered, user-filtered trades (before the sidebar's
    // display limit and native-duplicate suppression). Never start a new poll.
    const monitor = [];
    const scope = GdhMonitorFeedFilters.accountKey(monitorFomoCfg?.wallet || monitorPumpCfg?.wallet);
    for (const [source,config,events,allowed,on] of [
      ['pump',monitorPumpCfg,pumpFeedEvents,pumpFeedEventAllowed,settings.enablePumpFeed],
      ['fomo',monitorFomoCfg,fomoFeedEvents,fomoFeedEventAllowed,settings.enableFomoFeed],
    ]) {
      if (!scope || scope!==GdhMonitorFeedFilters.accountKey(config?.wallet) || on===false) continue;
      for (const e of events) {
        if (e.notFill || !['buy','sell'].includes(e.type) || e.ts<=Date.now()-GdhMonitorFeedFilters.trackedMinutes(settings.trackedCaMinutes)*60000 ||
            !allowed(e) || !GdhMonitorFeedFilters.typeShown(e,source,monitor985ChannelPrefs,config)) continue;
        const trade = GdhMonitorFeedFilters.monitorTrade({source,side:e.type,chain:e.chain,address:e.addr,
          at:e.ts,mc:e.mc,symbol:e.symbol,name:e.tokenName,logo:e.img,action:e.positionAction,
          tx:e.tx,key:e.tradeKey || e.key});
        if (trade) monitor.push(trade);
      }
    }
    if (!rows.length && !monitor.length) return;
    const signature = JSON.stringify([rows,scope,monitor]);
    if (signature === lastProjection && Date.now()-lastProjectionAt < 300000) return;
    lastProjection = signature;
    lastProjectionAt = Date.now();
    chrome.runtime.sendMessage({type:'985-track-publish',tokens:rows,scope,monitor}).catch(()=>{lastProjection='';});
  }
  if (location.hostname === 'gmgn.ai' && window.top === window) {
    document.addEventListener('gdh-tracked-public-tokens', event => {
      if (typeof event.detail !== 'string' || event.detail.length > 1000000) return;
      try {
        const rows = JSON.parse(event.detail);
        if (!Array.isArray(rows) || !rows.every(r=>r && typeof r === 'object')) return;
        // Multiple chunks can arrive in one dispatch cycle on busy trackers.
        trackRows = trackTimer ? trackRows.concat(rows).slice(-300) : rows.slice(0,300);
        trackRowsAt = Date.now();
        if (!trackTimer) trackTimer = setTimeout(()=>{ trackTimer = null; sendTrackProjection(); },420);
      } catch { /* Malformed page projection. */ }
    });
  }
  // END GMGN TRACKED SYMBOLS

  let lastFullScanAt = 0;
  let scanCostEma = 0;

  function scanVisibleCards() {
    // 单轮耗时的指数均值决定全量间隔:页面越重扫得越省。徽章/卡片最多晚 2~3 秒
    // 出现,换整页不卡。间隔内的 mutation 扫描请求同样吞掉(rAF 通道也走这里)。
    const gap = scanCostEma > 50 ? 3000 : scanCostEma > 25 ? 2000 : 900;
    const now = Date.now();
    if (now - lastFullScanAt < gap) return;
    lastFullScanAt = now;
    const t0 = performance.now();
    const parts = [];
    const timed = (name, fn) => {
      const s0 = performance.now();
      try { fn(); } catch {
        // 增强模块异常不能阻断后续独立功能；只记录模块名供排查。
        if (document.documentElement.getAttribute('data-gdh-scan-error') !== name) {
          document.documentElement.setAttribute('data-gdh-scan-error', name);
        }
      }
      const ms = performance.now() - s0;
      if (ms >= 1) parts.push([name, ms]);
    };
    trackerCardsScanCache = null;
    trackerCardsScanCacheActive = true;
    try {
      timed('trench', () => document.querySelectorAll(CARD_SELECTOR).forEach(applyCardState));
      timed('callout', scanCalloutBlacklist);
      timed('mani', () => { scanManifestoToasts(); ensureManifestoTab(); });
      timed('special', scanSpecialWallets);
      timed('token-relation', scanTrackerTokenRelations);
      timed('side-color', scanTrackerSideColors);
      timed('985-track-tokens', sendTrackProjection);
      timed('similar-token-panel', scanSimilarTokenPanel);
      // 这两个各自是独立功能、各自有独立开关，必须挂在主循环上。
      // 以前它们写在 scanSpecialWallets 函数体末尾——而那个函数开头有
      // 「特别关注高亮」关掉就 return 的分支，于是用户一关特别关注，
      // Flap 税收徽章和标注人物徽章就跟着一起没了（开关明明还开着）。
      // 两个都要打网络、又要动第三方 DOM，各自兜住别把整轮扫描带塌。
      timed('marked', () => { try { scanMarkedBadges(); } catch { /* 不影响其余扫描 */ } });
      timed('header-badges', () => { try { scanTokenHeaderBadges(); } catch { /* 不影响其余扫描 */ } });
      timed('flap', () => { try { scanFlapBadges(); } catch { /* 不影响其余扫描 */ } });
      timed('robinhood-search-meta', () => { try { scanRobinhoodSearchBadges(); } catch { /* 不影响其余扫描 */ } });
      timed('robinhood-rwa', () => { try { scanRobinhoodRwaPoolLinks(); } catch { /* 不影响其余扫描 */ } });
      timed('lightning', scanFrontrunLightning);
      timed('remind', scanRemindToasts);
      timed('surge', scanHoldingSurge);
      timed('notifications', ensureNotificationLauncher);
      timed('fomoFeed', scanFomoFeed);
      timed('pools', scanAllPools);
    } finally {
      trackerCardsScanCacheActive = false;
      trackerCardsScanCache = null;
    }
    const cost = performance.now() - t0;
    scanCostEma = scanCostEma ? scanCostEma * 0.7 + cost * 0.3 : cost;
    // 诊断口:总耗时|均值|top3 子任务。Console 里一句
    //   document.documentElement.getAttribute('data-gdh-perf')
    // 就能看到是谁在占资源。(该属性不在 observer 白名单里,不会自触发扫描)
    const top = parts.sort((a, b) => b[1] - a[1]).slice(0, 3)
      .map(([n, ms]) => `${n}:${Math.round(ms)}`).join(',');
    try { document.documentElement.setAttribute('data-gdh-perf', `${Math.round(cost)}|${Math.round(scanCostEma)}|${top}`); } catch { /* 忽略 */ }
  }

  // 滚动中虚拟列表每帧回收/重建行，MutationObserver 会被打成一片。
  // 用 rAF 合帧（一帧最多一次），滚动期间进一步降到 ~120ms 一次——
  // 滚动停下 200ms 内立即补一次全量扫描，保证不漏挂。
  let scanRafId = 0;
  let scanDelayTimer = 0;
  let scrollingUntil = 0;

  function runScheduledScan() {
    scanRafId = 0;
    const now = Date.now();
    if (now < scrollingUntil) {
      // 滚动时只保留追踪流的轻量行位移；完整 DOM 扫描等滚动静止 200ms 后再做。
      // 这既避免逐帧空转，也避免每 120ms 把十余毫秒的全量扫描塞进滚动帧。
      if (!scanDelayTimer) {
        const wait = Math.max(1, scrollingUntil - now);
        scanDelayTimer = window.setTimeout(() => {
          scanDelayTimer = 0;
          scanScheduled = false;
          scheduleScan();
        }, wait);
      }
      return;
    }
    scanCards();
  }

  function scheduleScan() {
    if (scanScheduled) return;
    if (document.visibilityState === 'hidden') return;
    scanScheduled = true;
    if (scanRafId || scanDelayTimer) return;
    scanRafId = window.requestAnimationFrame(runScheduledScan);
  }

  function scheduleScrollScan(event) {
    // 任何滚动都进入"滚动中"降频窗口：追踪流表格模式滚动时虚拟列表疯狂重建行，
    // 不降频的话每帧都会触发一次全量扫描，直接把滚动卡住。
    scrollingUntil = Date.now() + 200;

    const target = event.target;
    if (target instanceof Element && target.matches('[data-gdh-native-recycler="1"]')) scheduleNativeTrackerFeeds();
    let trackingScroll = target instanceof Element && fomoFeedScrollTargets.has(target);
    if (!trackingScroll && target instanceof Element
      && (target.querySelector(TRACKER_ITEM_SELECTOR) || target.querySelector(TRACKER_SYMBOL_CELL))) {
      fomoFeedScrollTargets.add(target);
      trackingScroll = true;
    }
    if (trackingScroll) {
      scheduleFomoFeedRowReflow();
    }
    if (!(target instanceof Element)
      || (!target.closest('[data-sentry-component="PumpSubX"]')
        && !target.closest('[data-testid="trench-token-card"]'))) {
      // 非战壕容器的滚动（追踪流等）：只在停下后补一次，滚动中交给降频窗口
      window.clearTimeout(scrollScanTimer);
      scrollScanTimer = window.setTimeout(() => {
        scrollScanTimer = 0;
        scheduleScan();
      }, 180);
      return;
    }

    window.clearTimeout(scrollScanTimer);
    scrollScanTimer = window.setTimeout(() => {
      scrollScanTimer = 0;
      scheduleScan();
    }, 100);
  }

  function ensureTooltip() {
    if (tooltip) return tooltip;

    tooltip = document.createElement('div');
    tooltip.className = 'gdh-tooltip';
    tooltip.setAttribute('role', 'tooltip');

    const title = document.createElement('div');
    title.className = 'gdh-tooltip__title';
    title.dataset.field = 'title';
    tooltip.appendChild(title);

    const address = document.createElement('div');
    address.className = 'gdh-tooltip__address';
    address.dataset.field = 'address';
    tooltip.appendChild(address);

    const fields = [
      ['Dev 发币迁移数', 'migrated'],
      ['Dev 发币总数', 'total'],
      ['Dev 发币迁移比例', 'ratio'],
    ];
    for (const [labelText, field] of fields) {
      const row = document.createElement('div');
      row.className = 'gdh-tooltip__row';
      const label = document.createElement('span');
      label.textContent = labelText;
      const value = document.createElement('strong');
      value.dataset.field = field;
      row.append(label, value);
      tooltip.appendChild(row);
    }

    document.body.appendChild(tooltip);
    return tooltip;
  }

  function setTooltipField(field, value) {
    ensureTooltip().querySelector(`[data-field="${field}"]`).textContent = value;
  }

  function fillTooltip(card) {
    const label = card.dataset.gdhWatchLabel;
    const symbol = card.dataset.gdhSymbol;
    setTooltipField('title', label || symbol || '重点 Dev');
    setTooltipField('address', card.dataset.gdhCreator || '--');
    setTooltipField('migrated', formatCount(card.dataset.gdhMigrated));
    setTooltipField('total', formatCount(card.dataset.gdhTotal));
    setTooltipField('ratio', formatRatio(card));
  }

  function positionTooltip(event) {
    if (!tooltip || !tooltip.classList.contains('gdh-tooltip--visible')) return;
    const gap = 14;
    const rect = tooltip.getBoundingClientRect();
    let left = event.clientX + gap;
    let top = event.clientY + gap;
    if (left + rect.width + 10 > window.innerWidth) left = event.clientX - rect.width - gap;
    if (top + rect.height + 10 > window.innerHeight) top = event.clientY - rect.height - gap;
    tooltip.style.left = `${Math.max(8, left)}px`;
    tooltip.style.top = `${Math.max(8, top)}px`;
  }

  function findWatchedCard(target) {
    if (settings.showDevTooltip === false || !(target instanceof Element)) return null;
    return target.closest(`${CARD_SELECTOR}[data-gdh-watched="1"]`);
  }

  document.addEventListener(
    'pointerover',
    (event) => {
      const card = findWatchedCard(event.target);
      if (!card || card === activeCard) return;
      activeCard = card;
      fillTooltip(card);
      ensureTooltip().classList.add('gdh-tooltip--visible');
      positionTooltip(event);
    },
    true,
  );

  document.addEventListener(
    'pointerout',
    (event) => {
      if (!activeCard) return;
      if (event.relatedTarget instanceof Node && activeCard.contains(event.relatedTarget)) return;
      const leavingCard = findWatchedCard(event.target);
      if (leavingCard !== activeCard) return;
      activeCard = null;
      tooltip?.classList.remove('gdh-tooltip--visible');
    },
    true,
  );

  document.addEventListener('pointermove', positionTooltip, true);
  document.addEventListener('click', preventTrackerPersonNavigation, true);
  document.addEventListener('click', openRobinhoodRwaPoolLink, true);
  document.addEventListener('keydown', openRobinhoodRwaPoolLink, true);
  window.addEventListener('resize', positionRobinhoodRwaPopover, { passive: true });
  document.addEventListener('scroll', scheduleScrollScan, true);
  document.addEventListener('scroll', positionRobinhoodRwaPopover, true);

  // 插件自己的节点每秒都在小改(fomo 卡时间文本、徽章 title 等)——这些变动
  // 不能再触发全量扫描,否则等于自己驱动自己每秒跑一遍全部扫描器。
  const GDH_SELF_SELECTOR = '[data-gdh-xxw-view], [data-gdh-xx-part], [data-gdh-xxyy-switch], .gdh-panel-transparency-menu, .gdh-fomofeed-details, .gdh-buy-native-shell, .gdh-buy-monitor-root, .gdh-buy-monitor-tab, .gdh-sp-manage-modal, .gdh-priority-push, [data-gdh-fomo-key], .gdh-similar-token-panel, .gdh-monitor-aggregate, .gdh-flap-row, .gdh-flap, .gdh-robinhood-row, .gdh-robinhood-chip, .gdh-robinhood-rwa-link, .gdh-robinhood-rwa-popover, .gdh-marked, .gdh-token-header-badges, .gdh-token-detail-badges, .gdh-token-marked-badges, .gdh-remind-card, .gdh-signal-notices, .gdh-native-duration, .gdh-notification-launcher, .gdh-notification-panel, .gdh-tooltip, .gdh-tokenblock';
  const observer = new MutationObserver((records) => {
    scheduleNativeTrackerFeedMutations(records);
    for (const record of records) {
      const target = record.target instanceof Element ? record.target : record.target?.parentElement;
      if (record.attributeName === 'data-gdh-native-feed-key') continue;
      if (target && target.closest(GDH_SELF_SELECTOR)) continue;
      const changed = [...record.addedNodes, ...record.removedNodes];
      if (similarTokenPanelEl?.isConnected) {
        const xPreviewSelector = '[data-sentry-component="TweetContent"], [data-sentry-component="XAccountLink"]';
        const tooltip = target?.closest('[role="tooltip"], .pi-tooltip-container');
        if (tooltip?.querySelector(xPreviewSelector) || changed.some((node) => node instanceof Element
          && (node.matches(xPreviewSelector) || node.querySelector(xPreviewSelector)))) scheduleSimilarTokenPosition();
      }
      if (changed.length && changed.every((node) => node instanceof Element && node.matches('.gdh-priority-push'))) continue;
      if (record.type === 'attributes' && record.attributeName === 'data-gdh-track-mc') {
        scheduleSimilarTokenScan();
        continue;
      }
      if (record.type === 'attributes' && record.attributeName.startsWith('data-gdh-track-')) {
        if (globalThis.GdhBuyStrategies?.enabled(settings.priorityBuyStrategies)) { scheduleScan(); return; }
        continue;
      }
      // 虚拟列表新挂载的行必须在本帧绘制前继承已有插卡位移。合到同一 rAF，
      // 避免一次 mutation delivery 里反复读 offsetHeight / 写 transform。
      scheduleFomoFeedRowReflow();
      scheduleScan();
      return;
    }
  });
  observer.observe(document.documentElement, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: [
      'data-gdh-native-feed-key', 'data-gdh-native-recycler',
      'data-gdh-follow-address',
      'data-gdh-track-mc',
      'data-gdh-track-addr', 'data-gdh-track-chain', 'data-gdh-track-maker',
      'data-gdh-track-side', 'data-gdh-track-ts', 'data-gdh-track-tx', 'data-gdh-track-usd',
      'data-gdh-creator',
      'data-gdh-migrated',
      'data-gdh-total',
      'data-gdh-ratio',
      'data-gdh-symbol',
      'data-gdh-ready',
      'data-gdh-caller-ready',
      'data-gdh-caller-wallet',
      'data-gdh-caller-handle',
      'data-gdh-caller-name',
      'href',
    ],
  });

  chrome.storage.local.get(DEFAULTS, (stored) => {
    settings = { ...DEFAULTS, ...stored };
    publishTrackerProjection('merge',settings.mergeTrackingTrades !== false);
    syncWalletTokenMutes();
    syncWalletRules();
    syncTrackedWindow();
    configureGraduations();
    configureHoldingSource();
    syncHoldingPanelVisibility();
    rebuildWatchedMap();
    rebuildBlockedCallerIndex();
    rebuildBlockedTokenIndex();
    rebuildSpecialWalletSet();
    syncMonitorAggregateSetting();
    scheduleScan();
  });

  chrome.storage.local.get({ monitorFomoConfig: null, monitorPumpConfig: null, monitor985ChannelPrefsV1: null }, (stored) => {
    monitor985ChannelPrefs = stored?.monitor985ChannelPrefsV1 || null;
    if (stored?.monitorFomoConfig) loadMonitorFomoCfg(stored.monitorFomoConfig);
    if (stored?.monitorPumpConfig) loadMonitorPumpCfg(stored.monitorPumpConfig);
  });

  chrome.storage.local.get({
    [NOTIFICATION_HISTORY_KEY]: [],
    [NOTIFICATION_HISTORY_READ_AT_KEY]: 0,
  }, (stored) => {
    notificationHistory = normalizedNotificationHistory(stored[NOTIFICATION_HISTORY_KEY]);
    notificationHistoryReadAt = Number(stored[NOTIFICATION_HISTORY_READ_AT_KEY]) || 0;
    scheduleScan();
  });

  // 名单默认扩到 6 人（阿峰拆四个号）。保存过设置的老用户 storage 里是旧 3 人
  // 名单，会盖住新默认——做一次性合并：缺的默认地址补进去；旧默认名"阿峰"跟着
  // 改名（用户自己改过的备注不动）。markedListMigratedV2 标记防重跑。
  chrome.storage.local.get({ markedHolders: null, markedListMigratedV2: false }, (stored) => {
    if (stored.markedListMigratedV2 || !Array.isArray(stored.markedHolders)) return;
    const list = stored.markedHolders.slice();
    const have = new Set(list.map((x) => String(x?.address || '').toLowerCase()));
    for (const def of DEFAULTS.markedHolders) {
      if (!have.has(def.address.toLowerCase())) list.push({ ...def });
    }
    const afeng = list.find((x) => String(x?.address || '').toLowerCase() === '0xbf004bff64725914ee36d03b87d6965b0ced4903');
    if (afeng && afeng.name === '阿峰') afeng.name = '阿峰大号1';
    chrome.storage.local.set({ markedHolders: list, markedListMigratedV2: true });
  });

  chrome.storage.local.get({ [MANI_SEEN_STORE_KEY]: [] }, (stored) => {
    mergeManiSeenKeys(stored[MANI_SEEN_STORE_KEY]);
    maniSeenLoaded = true;
    scheduleScan();
  });

  chrome.storage.onChanged.addListener((changes, areaName) => {
    if (areaName !== 'local') return;
    changes = Object.fromEntries(Object.entries(changes).filter(([key]) => !key.startsWith('gdhPriorityPushV1:')
      && key !== 'retiredBoardsClearedV1' && key !== 'fomoSessionRecoveryV1'));
    if (!Object.keys(changes).length) return;
    let monitorAggregateChanged = false;
    for (const [key, change] of Object.entries(changes)) {
      if (key === MANI_SEEN_STORE_KEY) {
        mergeManiSeenKeys(change.newValue);
        continue;
      }
      // 985monitor 的 fomo 配置不是设置项；到了就立刻按新名单重摆
      if (key === 'monitor985ChannelPrefsV1') {
        monitor985ChannelPrefs = change.newValue || null;
        continue;
      }
      if (key === 'monitorFomoConfig') {
        if (!change.newValue?.connected || change.oldValue?.wallet !== change.newValue.wallet) {
          feedRequest.fomo++;
          fomoFeedLastPollAt = 0;
          fomoFeedEvents = [];
        }
        loadMonitorFomoCfg(change.newValue);
        continue;
      }
      if (key === 'monitorPumpConfig') {
        if (!change.newValue?.connected || change.oldValue?.wallet !== change.newValue.wallet) {
          feedRequest.pump++;
          pumpFeedLastPollAt = 0;
          pumpFeedEvents = [];
          pumpDefaultWallets = new Set();
        }
        loadMonitorPumpCfg(change.newValue);
        continue;
      }
      if (key === 'graduationSeenV1') continue;
      if (key === 'markedListMigratedV2') continue; // 迁移标记不是设置项
      if (key === 'holdingWatchList' || key === 'holdingWatchPurgedV1') continue; // 不使用旧版缓存作为实时余额
      if (key === 'similarTokenPanelDefaultOnV1') continue; // 迁移标记不是设置项
      if (key === 'gmgnHoldingSignalSyncState') continue; // 只读诊断状态，不是设置项
      if (key === NOTIFICATION_HISTORY_KEY) {
        notificationHistory = normalizedNotificationHistory(change.newValue);
        renderNotificationPanel();
        continue;
      }
      if (key === NOTIFICATION_HISTORY_READ_AT_KEY) {
        notificationHistoryReadAt = Number(change.newValue) || 0;
        continue;
      }
      // 翻译开关切换：混排卡整体重建，译文才会随开关出现/移除
      if (key === 'fomoTranslate') {
        settings[key] = change.newValue;
        teardownFomoFeed();
        continue;
      }
      if (!(key in DEFAULTS)) continue;
      settings[key] = change.newValue;
      if (key === 'trackedCaMinutes') syncTrackedWindow();
      if (key === 'walletRulesV1') syncWalletRules();
      if (key === 'walletTokenMutesV1') syncWalletTokenMutes();
      if (key === 'mergeTrackingTrades') publishTrackerProjection('merge',settings.mergeTrackingTrades !== false);
      if (key === 'enableMonitorAggregate' || key === 'enableChartTrackedHoldings') monitorAggregateChanged = true;
    }
    rebuildWatchedMap();
    rebuildBlockedCallerIndex();
    rebuildBlockedTokenIndex();
    rebuildSpecialWalletSet();
    if (changes.specialFomoAccounts) document.querySelectorAll('.gdh-fomofeed[data-gdh-star-host]').forEach(syncFeedStar);
    if (changes.holdingSurgeFollowApp || changes.holdingSurge5mThreshold || changes.holdingSurgeThreshold || changes.enableHoldingSurge) {
      holdingAlertLevel.clear();
      holdingAlertBasis.clear();
      if (changes.holdingSurgeFollowApp || changes.enableHoldingSurge) gmgnHoldingSignalAttemptAt = 0;
    }
    if (changes.enableHoldingSurge) configureHoldingSource();
    if (changes.enableHoldingSurge || changes.holdingSurgeHidePanel) syncHoldingPanelVisibility();
    if (Object.values(GRADUATION_KEYS).some(key => changes[key])) configureGraduations();
    if (monitorAggregateChanged) syncMonitorAggregateSetting();
    const aggregateResetSources = ['fomo', 'pump'].filter(source => {
      const name = source === 'fomo' ? 'Fomo' : 'Pump';
      const config = changes[`monitor${name}Config`];
      return Object.hasOwn(changes, `enable${name}Feed`) || Object.hasOwn(changes, 'blockedTokens')
        || Object.hasOwn(changes, 'monitor985ChannelPrefsV1')
        || source === 'fomo' && Object.hasOwn(changes, 'fomoFeedTypes')
        || config && buyAggregateConfigSignature(config.oldValue) !== buyAggregateConfigSignature(config.newValue);
    });
    if (aggregateResetSources.length) publishBuyAggregateFeeds(aggregateResetSources);
    scheduleScan();
  });

  // 后台 SSE 收到新 fomo / Pump 事件时的即时通知：立刻取一次缓存（命中控频内的
  // stale 分支，零额外 HTTP），把新事件在下一拍摆进追踪流
  try {
    chrome.runtime.onMessage.addListener((msg) => {
      if (msg?.type === 'gdh-fomo-push') {
        fomoFeedLastPollAt = 0;
        pollFomoFeed();
      }
      if (msg?.type === 'gdh-pump-push') {
        pumpFeedLastPollAt = 0;
        pollPumpFeed();
      }
    });
  } catch {
    // 扩展上下文失效
  }

  window.setInterval(() => {
    if (document.visibilityState !== 'hidden') scanVisibleCards();
  }, 2500);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'hidden') scheduleScan();
  });
})();
