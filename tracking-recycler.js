/* GMGN's fixed-height recycler must see the final rows, not hidden/translated DOM.
 * No React state, original records, scrolling position or network calls are changed.
 */
(() => {
  'use strict';
  const address = value => /^0x/i.test(String(value || '')) ? String(value).toLowerCase() : String(value || '');
  const timestamp = value => Number(value) < 1e11 ? Number(value) * 1000 : Number(value);

  function recyclerProps(props) {
    return Array.isArray(props?.data) && typeof props.renderItem === 'function'
      && typeof props.itemKey === 'function' && props.itemHeight >= 20 && props.itemHeight <= 200;
  }

  function duplicate(feed, row) {
    if (!['buy', 'sell'].includes(feed.type)) return false;
    const tx = address(String(feed.tx || '').trim());
    const nativeTx = address(String(row.transaction_hash || row.tx_hash || '').trim());
    const token = row.base_address || row.base_token?.address || row.token_address;
    const maker = row.maker || row.maker_info_address || row.maker_info?.address;
    if (tx && nativeTx) {
      if (tx !== nativeTx || (row.side && feed.type !== row.side)) return false;
      if (feed.chain && row.chain && feed.chain !== row.chain) return false;
      if (feed.addr && token && address(feed.addr) !== address(token)) return false;
      if (feed.pumpWallet && maker && address(feed.pumpWallet) !== address(maker)) return false;
      return true;
    }
    if (feed.source !== 'pump' || !feed.pumpWallet) return false;
    const usd = Number(row.amount_usd) || Number(row.cost_usd) || 0;
    return address(feed.addr) === address(token) && address(feed.pumpWallet) === address(maker)
      && feed.type === row.side && (!feed.chain || !row.chain || feed.chain === row.chain)
      && Math.abs(feed.ts - timestamp(row.timestamp)) <= 15000 && feed.usd > 0 && usd > 0
      && Math.abs(feed.usd - usd) <= Math.max(1, Math.max(feed.usd, usd) * 0.05);
  }

  // Work on GMGN's native rows before virtual layout. The page only learns the
  // filter for a maker already in its list, never our directory or private notes.
  function readFilter(maker) {
    if (!maker || typeof document === 'undefined') return null;
    let answer = null;
    const receive = event => {
      if (typeof event.detail !== 'string' || event.detail.length > 2048) return;
      try { answer = JSON.parse(event.detail); } catch { /* no rule */ }
    };
    document.addEventListener('gdh-rule-response', receive);
    try { document.dispatchEvent(new CustomEvent('gdh-rule-request', { detail: maker })); }
    finally { document.removeEventListener('gdh-rule-response', receive); }
    return answer;
  }

  function ruleInputs(row) {
    const token = row.base_token;
    const market = Number(row.market_cap) || Number(token?.market_cap)
      || Number(row.price_usd) * (Number(row.base_total_supply) || Number(token?.total_supply)) || 0;
    const created = Number(row.token_create_time) || Number(token?.creation_timestamp) || Number(token?.created_timestamp)
      || Number(token?.create_timestamp) || Number(token?.created_at) || Number(token?.created_timestamp_us)
      || Number(row.created_timestamp_us) || 0;
    return [row.is_open_or_close, row.commitment, market, created];
  }

  function filterRows(rows, getRule) {
    const timed = [];
    const hidden = new Set();
    for (const row of rows) {
      const maker = address(row.maker || row.maker_info_address || row.maker_info?.address);
      const r = getRule(maker);
      if (!r || !Number.isInteger(r.mask)) continue;
      const chain = String(row.chain || '').toLowerCase();
      if (chain && Array.isArray(r.chains) && r.chains.length && !r.chains.includes(chain)) {
        hidden.add(row);
        continue;
      }
      const [flag, state, mc, created] = ruleInputs(row);
      const buy = row.side === 'buy', trade = buy || row.side === 'sell';
      const pending = (chain === 'bsc' && state === 'processed') || ![0,1].includes(flag);
      const kind = !trade ? 16 : pending ? (buy ? 3 : 12)
        : buy ? (flag ? 1 : 2) : (flag ? 8 : 4);
      // Unknown buy/sell is not evidence of a first entry or full exit.
      const amount = Number(row.amount_usd) || Number(row.cost_usd);
      const zero = value => value === 0 || (typeof value === 'string' && value.trim() && Number(value) === 0);
      const usd = amount || (zero(row.amount_usd) || zero(row.cost_usd) ? 0 : NaN);
      const at = timestamp(row.timestamp);
      const born = Number(created) > 1e14 ? Number(created) / 1000 : timestamp(created);
      if ((r.mask & kind) !== kind || (trade && (
        (usd < r.min || (r.max > 0 && usd > r.max))
        || (mc > 0 && (mc < r.mcMin || (r.mcMax > 0 && mc > r.mcMax)))
        || (r.age > 0 && born > 0 && at - born > r.age * 60000)))) {
        hidden.add(row);
        continue;
      }
      const token = address(row.base_address || row.base_token?.address || row.token_address);
      if (trade && r.cool > 0 && token && at > 0) {
        timed.push({ row, at, key: [maker, chain, token, kind].join('|'), ms: r.cool * 1000 });
      }
    }
    // Work in event time even if the viewport order is reversed. Never suppress
    // a close after an open, or one person's entry because someone else bought.
    const last = new Map();
    for (const t of timed.sort((a,b) => a.at - b.at)) {
      if (t.at - last.get(t.key) < t.ms) hidden.add(t.row);
      else last.set(t.key, t.at);
    }
    return hidden.size ? rows.filter(r => !hidden.has(r)) : rows;
  }

  function askPair(key) {
    return typeof document !== 'undefined' && !document.dispatchEvent(
      new CustomEvent('gdh-wallet-pair-query', { detail:key, cancelable:true }));
  }

  function positiveNumber(value) {
    if (typeof value !== 'number' && typeof value !== 'string') return 0;
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? n : 0;
  }

  function burstTrade(source) {
    const { maker, chain, token, side } = source;
    if (source.synthetic || (side !== 'buy' && side !== 'sell')
      || ![maker, chain, token].every(v => typeof v === 'string' && v.trim())) return null;
    const ts = Math.round(timestamp(positiveNumber(source.ts)));
    const usd = positiveNumber(source.usd) || positiveNumber(source.cost);
    if (!Number.isSafeInteger(ts) || !ts || !usd) return null;
    const network = chain.toLowerCase();
    const flag = network === 'bsc' && source.commitment === 'processed' ? null : source.flag;
    const action = side === 'buy' ? (flag === 1 ? 'open' : flag === 0 ? 'add' : 'buy')
      : (flag === 1 ? 'close' : flag === 0 ? 'reduce' : 'sell');
    return { key: [address(maker), network, address(token), side].join('|'), item: { ts, usd, action } };
  }

  function mergeConsecutive(rows, sources) {
    const out = [];
    let next = 0, first = null, lastTs, burst;
    for (const row of rows) {
      if (row.__gdhFeed) {
        first = null;
        out.push(row);
        continue;
      }
      // Filtering preserves native order. Walk skipped rows too: a hidden sell
      // still separates two buys, but no hidden fill contributes to the total.
      let source, trade;
      do {
        source = sources[next++];
        trade = burstTrade(source);
        if (first && (trade?.key !== first.key || trade.item.ts > lastTs
          || first.item.ts - trade.item.ts > 60000)) first = null;
        if (trade) lastTs = trade.item.ts;
      } while (source.row !== row);

      const total = first && (burst?.usd ?? first.item.usd) + trade.item.usd;
      if (!first || !Number.isFinite(total)) {
        first = trade && { ...trade, source };
        burst = null;
        out.push(row);
        continue;
      }
      if (!burst) {
        burst = { count: 1, usd: first.item.usd, items: [first.item] };
        first.source.display = { ...first.source.row, __gdhBurst: burst };
        out[out.length - 1] = first.source.display;
      }
      burst.count++;
      burst.usd = total;
      burst.items.push(trade.item);
    }
    return out.length === rows.length ? rows : out;
  }

  // A display copy, unlike an unmerged row, can go stale even on a change
  // unrelated to grouping (e.g. a revised native id, label or event handler).
  function sameDisplay(row, display) {
    const keys = Object.keys(row);
    return keys.length + 1 === Object.keys(display).length
      && keys.every(key => Object.hasOwn(display, key) && Object.is(row[key], display[key]));
  }

  function create(lookup = readFilter, pairLookup = askPair) {
    const pairDecisions = new Map();
    let pairsActive = false;
    function setPairMutes(active) {
      pairsActive = active === true;
      pairDecisions.clear();
      cache = new WeakMap();
      revision++;
    }
    function mutedPair(maker, chain, token) {
      if (!maker || !token || !chain) return false;
      const key = [address(maker), String(chain).toLowerCase(), address(token)].join('|');
      if (!pairDecisions.has(key)) {
        if (pairDecisions.size >= 12000) pairDecisions.clear();
        pairDecisions.set(key, pairLookup(key) === true);
      }
      return pairDecisions.get(key);
    }
    const decisions = new Map();
    let rulesActive = false;
    function setRules(active) {
      rulesActive = active === true;
      decisions.clear();
      cache = new WeakMap();
      revision++;
    }
    function lookupCached(maker) {
      if (!maker) return null;
      if (!decisions.has(maker)) {
        if (decisions.size >= 12000) decisions.clear();
        decisions.set(maker, lookup(maker));
      }
      return decisions.get(maker);
    }
    let revision = 0, signature = '', blocked = new Set(), feeds = [], mergeTrades = false;
    let cache = new WeakMap();
    const wrapped = new WeakSet(), containers = new Map();
    const renderers = new WeakMap();
    const trackingRenderItems = new WeakSet();
    const emptyRows = Object.freeze([Object.freeze({ __gdhEmpty: true })]);

    function supported(props) {
      return recyclerProps(props) && (props['data-sentry-component'] === 'TrackerList'
        || (!props['data-sentry-component'] && trackingRenderItems.has(props.renderItem)));
    }

    function setConfig(config) {
      const next = JSON.stringify(config);
      if (next === signature) return false;
      signature = next;
      mergeTrades = config.mergeTrades === true;
      blocked = new Set((config.blocked || []).filter(value => typeof value === 'string'));
      feeds = (config.feeds || []).filter(row => row && typeof row.key === 'string' && Number(row.ts) > 0)
        .map(row => ({ ...row, __gdhFeed: true })).sort((a, b) => b.ts - a.ts);
      cache = new WeakMap();
      revision += 1;
      return true;
    }

    function isBlocked(chain, token) {
      return blocked.has(`|${token}`) || blocked.has(`${chain || ''}|${token}`);
    }

    function project(data) {
      if (!mergeTrades && !feeds.length && !blocked.size && !rulesActive && !pairsActive) return data;
      // Leave placeholders (including sparse slots skipped by Array.some) to GMGN.
      for (const row of data) if (!row || typeof row !== 'object') return data;
      // A virtual list can prepend or replace rows without allocating a new array.
      // Keep scalar inputs even for fills hidden by a filter or collapsed into a burst.
      const cached = cache.get(data);
      if (cached && cached.rows.length === data.length && cached.rows.every((old, i) => {
        const row = data[i];
        return old.row === row && old.token === (row.base_address || row.base_token?.address || row.token_address)
          && old.chain === row.chain && old.side === row.side && old.ts === row.timestamp
          && old.tx === (row.transaction_hash || row.tx_hash) && old.usd === row.amount_usd && old.cost === row.cost_usd
          && old.maker === (row.maker || row.maker_info_address || row.maker_info?.address)
          && (!mergeTrades || (old.flag === row.is_open_or_close && old.commitment === row.commitment
            && old.synthetic === !!(row.__gdhFeed || row.__gdhEmpty || row.__gdhBurst)
            && (!old.display || sameDisplay(row, old.display))))
          && (!rulesActive || ruleInputs(row).every((value,j) => value === old.rule[j]));
      })) return cached.result;
      let native = blocked.size || pairsActive ? data.filter(row => {
        const token = address(row.base_address || row.base_token?.address || row.token_address);
        if (pairsActive && mutedPair(row.maker || row.maker_info_address || row.maker_info?.address, row.chain, token)) return false;
        return !isBlocked(row.chain, token);
      }) : data;
      if (rulesActive) native = filterRows(native, lookupCached);
      // One index per native snapshot, not one full native scan per feed item.
      // Preserve all legs of a batched trade; a hash alone is not a match.
      const byTx = new Map(), withoutTx = [];
      if (feeds.length) for (const row of data) {
        const tx = address(String(row.transaction_hash || row.tx_hash || '').trim());
        if (!tx) { withoutTx.push(row); continue; }
        if (!byTx.has(tx)) byTx.set(tx, []);
        byTx.get(tx).push(row);
      }
      const extra = feeds.filter(feed => {
        if (blocked.size && isBlocked(feed.chain, address(feed.addr))) return false;
        if (pairsActive && mutedPair(feed.pumpWallet, feed.chain, feed.addr)) return false;
        if (feed.type !== 'buy' && feed.type !== 'sell') return true;
        const tx = address(String(feed.tx || '').trim());
        if (tx && byTx.get(tx)?.some(row => duplicate(feed, row))) return false;
        if (feed.source !== 'pump' || !feed.pumpWallet) return true;
        return !(tx ? withoutTx : data).some(row => duplicate(feed, row));
      });
      let result = native;
      if (extra.length) {
        result = [];
        let index = 0;
        for (const row of native) {
          while (index < extra.length && extra[index].ts >= timestamp(row.timestamp)) result.push(extra[index++]);
          result.push(row);
        }
        result.push(...extra.slice(index));
      } else if (native.length === data.length) result = data;
      const sources = data.map(row => ({
        row, rule: rulesActive ? ruleInputs(row) : null, token: row.base_address || row.base_token?.address || row.token_address,
        chain: row.chain, side: row.side, ts: row.timestamp, tx: row.transaction_hash || row.tx_hash,
        usd: row.amount_usd, cost: row.cost_usd, maker: row.maker || row.maker_info_address || row.maker_info?.address,
        flag: row.is_open_or_close, commitment: row.commitment, synthetic: !!(row.__gdhFeed || row.__gdhEmpty || row.__gdhBurst),
      }));
      if (mergeTrades && native.length > 1) result = mergeConsecutive(result, sources);
      cache.set(data, { result, rows: sources });
      return result;
    }

    function wrap(type) {
      if (wrapped.has(type)) return;
      const render = type.render;
      type.render = function trackerRecyclerRender(props, ref) {
        if (!supported(props)) return render.call(this, props, ref);
        const projected = project(props.data);
        // GMGN's truly empty branch has no onScroll. Keep one native empty-state
        // slot so changing a block/feed setting can still use its update path.
        const data = projected.length ? projected : emptyRows;
        if (data === props.data) return render.call(this, props, ref);
        // The host element returned by this very renderer supplies React's element
        // version. Slot children render later; no React import or hook is required.
        let renderer = renderers.get(props.renderItem);
        if (!renderer || renderer.nativeKey !== props.itemKey || renderer.nativeOverlay !== props.renderItemOverlay || renderer.emptyText !== props.emptyText) {
          const nativeItem = props.renderItem, nativeKey = props.itemKey, nativeOverlay = props.renderItemOverlay;
          renderer = { nativeKey, nativeOverlay, emptyText: props.emptyText, template: null };
          const entry = renderer;
          entry.itemKey = (row, index) => row.__gdhEmpty ? 'gdh-empty' : row.__gdhFeed ? `gdh-feed:${row.key}` : nativeKey(row, index);
          entry.renderItem = (row, index) => row.__gdhEmpty ? {
            ...entry.template, type: 'div', key: null, ref: null, _owner: null,
            props: { className: 'gdh-native-tracker-empty', style: { padding: 12, opacity: 0.6 }, children: entry.emptyText || 'No matching records' },
          } : row.__gdhFeed ? {
            ...entry.template, type: 'div', key: null, ref: null, _owner: null,
            props: { 'data-gdh-native-feed-key': row.key, style: { height: '100%', overflow: 'hidden' } },
          } : nativeItem(row, index);
          entry.renderItemOverlay = nativeOverlay && ((row, index) => row.__gdhEmpty || row.__gdhFeed ? null : nativeOverlay(row, index));
          renderers.set(nativeItem, entry);
        }
        renderer.template = render.call(this, { ...props, data, itemKey: renderer.itemKey, renderItem: renderer.renderItem, renderItemOverlay: renderer.renderItemOverlay }, ref);
        return renderer.template;
      };
      wrapped.add(type);
    }

    function scan(root = document, onRows) {
      for (const element of containers.keys()) if (!element.isConnected) containers.delete(element);
      for (const element of root.querySelectorAll('.g-table-recycler-scroll')) {
        let handled = false;
        const key = Object.keys(element).find(name => name.startsWith('__reactFiber$'));
        let fiber = key && element[key];
        let current = fiber;
        for (let depth = 0; current?.return && depth < 80; depth += 1) current = current.return;
        if (current?.stateNode?.current && current.stateNode.current !== current) fiber = fiber.alternate || fiber;
        for (let depth = 0; fiber && depth < 12; depth += 1, fiber = fiber.return) {
          const props = fiber.memoizedProps;
          if (!recyclerProps(props) || typeof fiber.type?.render !== 'function') continue;
          // Current table mode has no TrackerList marker (45px). Authorize its
          // renderer only after observing complete trades inside TrackingBody.
          if (!props['data-sentry-component'] && element.closest('[data-sentry-component="TrackingBody"]')
            && props.data.length && props.data.every(row => row
              && (row.base_address || row.base_token?.address || row.token_address)
              && (row.maker || row.maker_info_address || row.maker_info?.address)
              && ['buy', 'sell', 'transfer', 'transferIn', 'transferOut', 'transfer_in', 'transfer_out', 'add', 'remove'].includes(row.side)
              && Number(row.timestamp) > 0)) {
            trackingRenderItems.add(props.renderItem);
          }
          if (!supported(props)) continue;
          onRows?.(props.data);
          wrap(fiber.type);
          const hostKey = Object.keys(element).find(name => name.startsWith('__reactProps$'));
          if (typeof element[hostKey]?.onScroll !== 'function') break;
          handled = true;
          if (element.dataset.gdhNativeRecycler !== '1') element.dataset.gdhNativeRecycler = '1';
          if (containers.get(element) !== revision) {
            containers.set(element, revision);
            // Use the native onScroll update path once, without moving the viewport.
            element.dispatchEvent(new Event('scroll'));
          }
          break;
        }
        if (!handled && element.dataset.gdhNativeRecycler === '1') {
          delete element.dataset.gdhNativeRecycler;
          containers.delete(element);
        }
      }
    }

    return { setConfig, project, scan, setRules, setPairMutes };
  }

  globalThis.GdhTrackingRecycler = { create };
})();
