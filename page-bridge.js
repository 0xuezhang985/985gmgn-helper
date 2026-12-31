(() => {
  'use strict';

  if (window.__gdhPageBridgeStarted) return;
  window.__gdhPageBridgeStarted = true;

  const trackerRecycler = globalThis.GdhTrackingRecycler?.create();
  // Only public metadata and compact anonymous fill IDs leave this page.
  // No raw tx, maker, wallet name or trade size crosses the bridge.
  let trackIndexAt = 0, trackIndexSignature = '', trackIndexSentAt = 0;
  const observedTokens = new Map();
  let trackFlushTimer, trackWindowMs = 3600000;
  function flushTrackedTokens() {
    trackFlushTimer=0;
    syncTrackerRecycler();
  }
  function publishTrackedTokens(rows) {
    const now = Date.now(), cutoff = now - trackWindowMs, archiveCutoff = now - 86400000;
    if (!rows.length && !observedTokens.size) return;
    for (const row of rows) {
      if (!row || !['buy','sell'].includes(row.side)) continue;
      let maker = row.maker || row.maker_info_address || row.maker_info?.address;
      let address = row.base_address || row.base_token?.address || row.token_address;
      const chain = row.chain;
      if (!chain || !address || !maker || ![chain,address,maker].every(v=>typeof v==='string' && v.length<=64)) continue;
      if (/^0x/i.test(address)) address=address.toLowerCase();
      if (/^0x/i.test(maker)) maker=maker.toLowerCase();
      const stamp = Number(row.timestamp);
      const at = Math.round(stamp < 1e11 ? stamp*1000 : stamp);
      if (!(at > archiveCutoff && at <= now+30000)) continue;
      const key = chain + ':' + address;
      const t = observedTokens.get(key) || {chain,address,fills:new Map(),at:0};
      if (!t.fills.size) observedTokens.set(key,t);
      const provisional = chain==='bsc' && row.commitment==='processed';
      const flag = provisional ? null : row.is_open_or_close;
      // GMGN new_holder/buy_more, sell_part/sell_all. Never guess on pending fills.
      const action = row.side==='buy' ? (flag===1 ? 0 : flag===0 ? 1 : 4)
        : (flag===1 ? 3 : flag===0 ? 2 : 5);
      const tx = row.transaction_hash || row.tx_hash || row.tx || row.txHash;
      const fallback = 'gm:' + (row.id || [maker,at,row.base_amount,row.amount_usd || row.cost_usd].join(':'));
      const id = globalThis.GdhMonitorFeedFilters.tradeId(row.side,tx,fallback);
      const prev = t.fills.get(id);
      if (!prev || (prev[2]>=4 && action<4)) t.fills.set(id,[id,at,action]);
      if (t.fills.size > 10000) t.fills.delete(t.fills.keys().next().value);
      if (at>=t.at || !t.symbol) {
        t.symbol=String(row.base_symbol || row.base_token?.symbol || t.symbol || '').slice(0,32);
        t.name=String(row.base_name || row.base_token?.name || row.base_token_name || t.name || '').slice(0,64);
      }
      const logo = row.base_logo || row.base_token?.logo || row.token_logo;
      if (logo && (at>=t.at || !t.logo)) t.logo=String(logo).slice(0,512);
      const mc=Number(row.price_usd)*Number(row.base_total_supply || row.base_token?.total_supply)
        || Number(row.market_cap || row.base_token?.market_cap);
      if (Number.isFinite(mc) && mc>0 && at >= (t.mcAt || 0)) { t.mc=mc; t.mcAt=at; }
      t.at=Math.max(at,t.at);
    }
    // Coalesce bursts but still flush the last mounted rows on a quiet tab.
    if (now-trackIndexAt<700) {
      if (!trackFlushTimer) trackFlushTimer=setTimeout(flushTrackedTokens,710-(now-trackIndexAt));
      return;
    }
    trackIndexAt=now;
    const tokens=new Map();
    const latest=[...observedTokens].sort((a,b)=>b[1].at-a[1].at);
    let retained=0;
    for (const [key,t] of latest) {
      if (t.at<=archiveCutoff || ++retained>300) { observedTokens.delete(key); continue; }
      for (const [id,fill] of t.fills) if (fill[1]<=archiveCutoff) t.fills.delete(id);
      if (t.at<=cutoff) continue;
      const {chain,address,name,symbol,logo,at,mcAt}=t;
      tokens.set(key,{chain,address,name,symbol,logo,at,mcAt,fills:[...t.fills.values()].filter(f=>f[1]>cutoff),
        mc:mcAt>cutoff ? t.mc : 0});
    }
    if (!tokens.size) return;
    const detail = JSON.stringify([...tokens.values()]);
    if (detail === trackIndexSignature && now - trackIndexSentAt < 60000) return;
    trackIndexSignature = detail;
    trackIndexSentAt = now;
    // Keep bursts below the isolated world's 1 MB per-message validation limit.
    const publish = data => document.dispatchEvent(new CustomEvent('gdh-tracked-public-tokens', {detail:data}));
    if (detail.length <= 1000000) publish(detail);
    else {
      let chunk = [], size = 2;
      for (const token of tokens.values()) {
        const length = JSON.stringify(token).length + 1;
        if (size + length > 1000000) { publish(JSON.stringify(chunk)); chunk = []; size = 2; }
        chunk.push(token); size += length;
      }
      if (chunk.length) publish(JSON.stringify(chunk));
    }
  }
  document.addEventListener('gdh-track-request', event => {
    if (typeof event.detail === 'number') trackWindowMs = globalThis.GdhMonitorFeedFilters.trackedMinutes(event.detail)*60000;
    trackIndexAt=0; trackIndexSignature=''; scanTrackerRows(); publishTrackedTokens([]);
  });
  function syncTrackerRecycler(mounted = []) {
    if (!trackerRecycler || !document.documentElement) return;
    try {
      trackerRecycler.setConfig({
        mergeTrades: document.documentElement.getAttribute('data-gdh-tracker-merge') === 'true',
        blocked: JSON.parse(document.documentElement.getAttribute('data-gdh-tracker-blocks') || '[]'),
        feeds: JSON.parse(document.documentElement.getAttribute('data-gdh-tracker-feeds') || '[]'),
      });
      const snapshots = [];
      trackerRecycler.scan(document, rows => snapshots.push(rows));
      const visible=Array.isArray(mounted) ? mounted : [];
      if (Date.now()-trackIndexAt>=700) publishTrackedTokens(snapshots.flat().concat(visible));
      else if (visible.length || snapshots.length) publishTrackedTokens(visible);
    } catch { /* 未知原生布局或无效配置不接管，保留旧版兼容路径。 */ }
  }
  document.addEventListener('gdh-tracker-projection', syncTrackerRecycler);
  document.addEventListener('gdh-wallet-pairs', event => {
    trackerRecycler?.setPairMutes?.(event.detail === 'on');
    syncTrackerRecycler();
  });
  document.addEventListener('gdh-tracker-rules', event => {
    trackerRecycler?.setRules?.(event.detail === 'on');
    syncTrackerRecycler();
  });

  // 插件的持仓价格计算复用 GMGN 页面原生 token_stat 行情流。MAIN world 才能读取
  // GMGN 自己的 localStorage 登录态，所以 App 通知开关也在这里请求；桥接层只透出
  // SOL/BSC/Base 的布尔开关，不复制令牌，也不新开第二条 WebSocket。
  const TOKEN_STAT_ATTRIBUTE = 'data-gdh-token-stat';
  const TOKEN_STAT_EVENT = 'gdh-token-stat';
  const HOLDING_CONFIG_REQUEST_EVENT = 'gdh-holding-config-request';
  const HOLDING_CONFIG_RESULT_EVENT = 'gdh-holding-config-result';
  const HOLDING_CONFIG_RESULT_ATTRIBUTE = 'data-gdh-holding-config-result';
  const HOLDING_CONFIG_URL = 'https://gmgn.ai/api/v1/notification/user_config_list';
  const nativeWebSocket = window.WebSocket;
  const tokenStatChains = new WeakMap();
  let holdingConfigInflight = null;

  function normalizeTokenStatAddress(value) {
    const raw = String(value || '');
    if (/^0x[a-fA-F0-9]{40}$/.test(raw)) return raw.toLowerCase();
    return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(raw) ? raw : '';
  }

  function emitHoldingConfigResult(result) {
    if (!document.documentElement) return;
    document.documentElement.setAttribute(HOLDING_CONFIG_RESULT_ATTRIBUTE, JSON.stringify(result));
    document.dispatchEvent(new Event(HOLDING_CONFIG_RESULT_EVENT));
    document.documentElement.removeAttribute(HOLDING_CONFIG_RESULT_ATTRIBUTE);
  }

  function gmgnPageAccessToken() {
    try {
      const parsed = JSON.parse(window.localStorage.getItem('tgInfo') || 'null');
      const token = parsed?.token?.access_token;
      return typeof token === 'string' && token.length > 20 ? token : '';
    } catch {
      return '';
    }
  }

  function gmgnPageApiQuery() {
    try {
      const src = performance.getEntriesByType('resource')
        .map((entry) => entry.name)
        .find((url) => url.includes('gmgn.ai/') && url.includes('device_id='));
      return src?.split('?')[1] || '';
    } catch {
      return '';
    }
  }

  function sanitizeHoldingConfig(payload) {
    const candidates = [payload, payload?.data, payload?.result];
    const rows = candidates.find((value) => Array.isArray(value));
    if (!rows) return null;
    const allowed = new Set(['sol', 'bsc', 'base']);
    const sanitized = [];
    for (const row of rows) {
      const chain = String(row?.push_chain || '').trim().toLowerCase();
      const dict = row?.push_switch_dict;
      if (!allowed.has(chain) || !dict || typeof dict !== 'object'
        || !Object.prototype.hasOwnProperty.call(dict, 'holding_signal')) continue;
      sanitized.push({
        push_chain: chain,
        push_switch_dict: { holding_signal: dict.holding_signal },
      });
    }
    return sanitized.length ? sanitized : null;
  }

  async function fetchHoldingConfig() {
    const token = gmgnPageAccessToken();
    if (!token) return emitHoldingConfigResult({ ok: false, reason: 'login-required', stage: 'token' });
    let query = gmgnPageApiQuery();
    // content script 在 document_idle 就会请求；冷启动时 GMGN 自己第一条带客户端参数的
    // API 可能还没进入 resource timing。最多等 5 秒，不把这个时序差误报成接口故障。
    for (let attempt = 0; !query && attempt < 20; attempt += 1) {
      await new Promise((resolve) => window.setTimeout(resolve, 250));
      query = gmgnPageApiQuery();
    }
    if (!query) return emitHoldingConfigResult({ ok: false, reason: 'unavailable', stage: 'query' });
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch(`${HOLDING_CONFIG_URL}?${query}`, {
        method: 'POST',
        credentials: 'include',
        signal: controller.signal,
        headers: {
          Authorization: `Bearer ${token}`,
          'Cache-Control': 'no-cache',
          'Content-Type': 'application/json',
        },
        // 官方 getNotiUserConfig(accountId) 默认发送空对象并返回全部链。
        body: '{}',
      });
      const body = await response.json().catch(() => null);
      const data = response.ok && (body?.code === undefined || body?.code === 0)
        ? sanitizeHoldingConfig(body) : null;
      if (!data) {
        emitHoldingConfigResult({
          ok: false,
          reason: response.status === 401 || response.status === 403 ? 'login-required' : 'unavailable',
          stage: 'response',
          status: response.status,
        });
        return;
      }
      emitHoldingConfigResult({ ok: true, data });
    } catch {
      emitHoldingConfigResult({ ok: false, reason: 'unavailable', stage: 'fetch' });
    } finally {
      window.clearTimeout(timeout);
    }
  }

  document.addEventListener(HOLDING_CONFIG_REQUEST_EVENT, () => {
    if (holdingConfigInflight) return;
    holdingConfigInflight = fetchHoldingConfig()
      .finally(() => { holdingConfigInflight = null; });
  });

  function rememberTokenStatSubscription(socket, data) {
    if (typeof data !== 'string' || !data.includes('token_stat')) return;
    let message;
    try { message = JSON.parse(data); } catch { return; }
    if (message?.channel !== 'token_stat' || !Array.isArray(message.data)) return;
    const chains = tokenStatChains.get(socket) || new Map();
    for (const item of message.data) {
      const chain = String(item?.chain || item?.n || item?.c || '').trim().toLowerCase();
      const addresses = Array.isArray(item?.addresses) ? item.addresses : [item?.addresses || item?.address || item?.a];
      for (const rawAddress of addresses) {
        const address = normalizeTokenStatAddress(rawAddress);
        if (!address) continue;
        const networks = chains.get(address) || new Set();
        if (message.action === 'unsubscribe') {
          if (chain) networks.delete(chain);
          else networks.clear();
          if (!networks.size) chains.delete(address);
        } else if (message.action === 'subscribe' && chain) {
          networks.add(chain);
          chains.set(address, networks);
        }
      }
    }
    tokenStatChains.set(socket, chains);
  }

  function forwardTokenStatMessage(socket, data) {
    if (typeof data !== 'string' || !data.includes('token_stat')) return;
    let message;
    try { message = JSON.parse(data); } catch { return; }
    if (message?.channel !== 'token_stat' || !Array.isArray(message.data)) return;
    const chains = tokenStatChains.get(socket);
    const items = message.data.map((raw) => {
      const address = normalizeTokenStatAddress(raw?.a || raw?.address);
      // GMGN 的 token_stat 解码器以 n 为链、a 为合约。无链时不能在同地址多链间猜测。
      const networks = chains?.get(address);
      const chain = String(raw?.n || raw?.chain || raw?.c || (networks?.size === 1 ? networks.values().next().value : '')).trim().toLowerCase();
      const price = Number(raw?.p ?? raw?.price);
      const price5m = Number(raw?.p5m ?? raw?.price_5m);
      const pct5m = Number(raw?.pcp5m ?? raw?.pcp_5m ?? raw?.price_change_percent5m ?? raw?.price_change_percent_5m ?? NaN);
      if (!address || !chain || !Number.isFinite(price) || !(price > 0)) return null;
      return { chain, address, price, price5m: Number.isFinite(price5m) && price5m > 0 ? price5m : 0, pct5m: Number.isFinite(pct5m) ? pct5m : null };
    }).filter(Boolean);
    if (!items.length || !document.documentElement) return;
    for (let offset = 0; offset < items.length; offset += 200) {
      document.documentElement.setAttribute(TOKEN_STAT_ATTRIBUTE, JSON.stringify(items.slice(offset, offset + 200)));
      try { document.dispatchEvent(new Event(TOKEN_STAT_EVENT)); }
      finally { document.documentElement.removeAttribute(TOKEN_STAT_ATTRIBUTE); }
    }
  }

  // Mirror native requests and subscriptions only. No second fetch, WS or subscribe.
  // A wallet is represented by a page-local number outside this closure.
  const nativeWalletIds = new Map();
  let nextWalletId = 0;
  let holdingRequestId = 0;
  let holdingGeneration = 0;
  let holdingBridgeOn = null;
  const earlyHoldingEvents = [];
  const walletSockets = new Map();
  function walletNumber(raw) {
    const address = normalizeTokenStatAddress(raw);
    if (!address) return 0;
    if (!nativeWalletIds.has(address)) nativeWalletIds.set(address, ++nextWalletId);
    return nativeWalletIds.get(address);
  }

  function sendHoldingEvent(event) {
    if (holdingBridgeOn === false) return;
    if (holdingBridgeOn === null) {
      if (earlyHoldingEvents.length < 128) earlyHoldingEvents.push(event);
      return;
    }
    document.dispatchEvent(new CustomEvent('gdh-native-positions', { detail: JSON.stringify(event) }));
  }

  function stopNativeHoldings() {
    holdingBridgeOn = false;
    holdingGeneration++;
    earlyHoldingEvents.length = 0;
    nativeWalletIds.clear();
    lastTableSignature = '';
    lastPositionScan = 0;
    walletSockets.clear();
  }
  const holdingInitTimeout = window.setTimeout(() => {
    if (holdingBridgeOn === null) stopNativeHoldings();
  }, 30000);
  document.addEventListener('gdh-holding-watch', e => {
    window.clearTimeout(holdingInitTimeout);
    if (e.detail !== 'on') return stopNativeHoldings();
    holdingBridgeOn = true;
    for (const event of earlyHoldingEvents.splice(0)) sendHoldingEvent(event);
  });

  const holdingPath = '/td/api/v1/wallets/holdings';
  const hybridPath = '/td/api/v1/wallets/hybrid/holdings';
  const pricePath = '/api/v1/mutil_window_token_info';
  function nativeHoldingRequest(input, init) {
    const raw = typeof input === 'string' ? input : input?.href || input?.url;
    if (!raw || (!raw.includes('/wallets/') && !raw.includes(pricePath))) return;
    const url = new URL(raw, location.href);
    if (url.origin !== location.origin) return;
    const method = String(init?.method || input?.method || 'GET').toUpperCase();
    const hybrid = url.pathname === hybridPath;
    const prices = url.pathname === pricePath;
    let groups, query;
    if ((hybrid || prices) && method === 'POST') {
      if (typeof init?.body !== 'string' || init.body.length > 131072) return;
      query = JSON.parse(init.body);
      if (prices) return { prices: true, chain: query?.chain, at: Date.now() };
      groups = query?.chain_wallets;
    } else if (url.pathname === holdingPath && method === 'GET') {
      query = Object.fromEntries(url.searchParams);
      groups = [{ chain: query.chain, wallet_addresses: url.searchParams.getAll('wallet_addresses') }];
    } else return;
    // Token detail lookups and subsequent result pages aren't whole-wallet selections.
    if (query.token_address || query.cursor || +query.offset > 0 || +query.page > 1 ||
        !Array.isArray(groups) || !groups.length || groups.length > 64) return;
    const scopes = [];
    for (const group of groups) {
      const chain = String(group?.chain || '').toLowerCase();
      const addresses = group?.wallet_addresses;
      if (!/^[a-z0-9]{2,20}$/.test(chain) || !Array.isArray(addresses) || !addresses.length || addresses.length > 250) continue;
      const wallets = [...new Set(addresses.map(walletNumber))];
      if (!wallets.includes(0)) scopes.push({ chain, wallets });
    }
    if (!scopes.length) return;
    const request = ++holdingRequestId;
    sendHoldingEvent({ type: 'start', request, scopes, hybrid, at: Date.now() });
    return { request, scopes, hybrid, limit: Math.max(1, Math.min(100, Number(query.limit) || 100)) };
  }

  function slimPosition(row, wallet) {
    return {
      wallet, address: normalizeTokenStatAddress(row?.token_address || row?.token_basic_stats?.address),
      symbol: String(row?.token_basic_stats?.symbol || row?.symbol || '').slice(0, 32),
      balance: row?.balance, accu_cost: row?.accu_cost, accu_amount: row?.accu_amount, accu_fee: row?.accu_fee,
      avg_cost: row?.avg_cost, block: Number(row?.last_block) || 0,
    };
  }

  function nativeHoldingResponse(req, body) {
    const data = body?.code === 0 ? body.data : null;
    if (req.prices) {
      if (!Array.isArray(data)) return;
      const items = [];
      for (const token of data) {
        const p = token?.price;
        const address = normalizeTokenStatAddress(token?.address || p?.address);
        if (!address || !p || (token.chain && token.chain !== req.chain)) continue;
        items.push({ chain: req.chain, address, price: Number(p.price), price5m: Number(p.price_5m) });
      }
      if (items.length) sendHoldingEvent({ type: 'quotes', items, at: req.at });
      return;
    }
    for (const { chain, wallets } of req.scopes) {
      const part = req.hybrid ? data?.list?.find?.(item => item?.chain === chain) : data;
      const rows = part?.holdings;
      const event = { type: 'snapshot', chain, request: req.request, rows: [], failed: !Array.isArray(rows) };
      if (!event.failed) {
        event.partial = rows.length >= req.limit || !!part.next || !!part.has_more || +part.total > rows.length;
        for (const row of rows) {
          const wallet = row?.wallet_address ? walletNumber(row.wallet_address) : wallets.length === 1 ? wallets[0] : 0;
          const rowChain = row?.chain || row?.token_basic_stats?.chain;
          if (!wallets.includes(wallet) || (rowChain && rowChain !== chain)) { event.partial = true; continue; }
          event.rows.push(slimPosition(row, wallet));
        }
      }
      sendHoldingEvent(event);
    }
  }

  if (typeof window.fetch === 'function') {
    window.fetch = new Proxy(window.fetch, {
      apply(target, receiver, args) {
        const result = Reflect.apply(target, receiver, args);
        if (holdingBridgeOn === false) return result;
        try {
          const req = nativeHoldingRequest(args[0], args[1]);
          if (!req) return result;
          const generation = holdingGeneration;
          result.then(response => {
            if (generation !== holdingGeneration || !response.ok ||
                (response.url && new URL(response.url).origin !== location.origin)) return null;
            return response.clone().json();
          }).catch(() => null).then(body => {
            if (generation === holdingGeneration) nativeHoldingResponse(req, body);
          }).catch(() => {});
        } catch { /* Observation must not change the native call or response. */ }
        return result;
      },
    });
  }

  function updateWalletStream(socket, data) {
    if (holdingBridgeOn === false) return;
    if (data == null) {
      const pairs = walletSockets.get(socket);
      if (!pairs) return;
      walletSockets.delete(socket);
      for (const [key, pair] of pairs) {
        if (![...walletSockets.values()].some(s => s.has(key))) sendHoldingEvent({ type: 'stream', ...pair, active: false });
      }
      return;
    }
    if (typeof data !== 'string' || !data.includes('wallet_trade_data')) return;
    let msg;
    try { msg = JSON.parse(data); } catch { return; }
    if (msg?.channel !== 'wallet_trade_data' || !Array.isArray(msg.data)) return;
    const pairs = walletSockets.get(socket) || new Map();
    walletSockets.set(socket, pairs);
    for (const row of msg.data) {
      const chains = Array.isArray(row?.chains) ? row.chains : [row?.chain];
      const addresses = Array.isArray(row?.addresses) ? row.addresses : [row?.addresses];
      for (const chain of chains) for (const address of addresses) {
        const wallet = walletNumber(address);
        if (!chain || !wallet) continue;
        const key = chain + ':' + wallet;
        if (msg.action === 'subscribe' && !pairs.has(key)) {
          pairs.set(key, { chain, wallet });
          sendHoldingEvent({ type: 'stream', chain, wallet, active: true });
        } else if (msg.action === 'unsubscribe' && pairs.delete(key) && ![...walletSockets.values()].some(s => s.has(key))) {
          sendHoldingEvent({ type: 'stream', chain, wallet, active: false });
        }
      }
    }
  }

  function forwardWalletHoldings(data) {
    if (holdingBridgeOn === false || typeof data !== 'string' || !data.includes('wallet_trade_data')) return;
    let msg;
    try { msg = JSON.parse(data); } catch { return; }
    if (msg?.channel !== 'wallet_trade_data' || !Array.isArray(msg.data)) return;
    for (const batch of msg.data) {
      if (batch?.t !== 'holding' || !Array.isArray(batch.d)) continue;
      const chain = batch.ch, wallet = walletNumber(batch.wa);
      if (!wallet || !chain) continue;
      const rows = batch.d.map(row => ({
        wallet, address: normalizeTokenStatAddress(row?.ta), balance: row?.b,
        accu_amount: row?.aca, accu_cost: row?.acc, accu_fee: row?.acf,
        block: Number(batch.h || row?.lb) || 0, index: Number(batch.ti) || 0, advance: !!row?.adv,
      }));
      sendHoldingEvent({ type: 'update', chain, wallet, rows });
    }
  }

  // A restored PositionView may already have data before any observable request.
  // The rendered rows are virtualized; read the backing table, never the public
  // holders list. Only the current React tree is allowed to contribute.
  let lastPositionScan = 0, lastTableSignature = '';
  function positionTableRows(element) {
    const fiberKey = Object.keys(element).find(k => k.startsWith('__reactFiber$'));
    const fiber = element[fiberKey];
    if (!fiber) return;
    let root = fiber;
    while (root.return) root = root.return;
    const active = root.stateNode?.current;
    let node = active && active !== root ? fiber.alternate : fiber;
    for (let depth = 0; node && depth < 36; depth++, node = node.return) {
      const data = node.memoizedProps?.data;
      if (Array.isArray(data) && data[0]?.wallet_address && data[0]?.token_address &&
          data[0].balance != null && Array.isArray(data[0].details)) return data;
    }
  }

  function scanPositionView() {
    if (holdingBridgeOn !== true || Date.now() - lastPositionScan < 1500) return;
    lastPositionScan = Date.now();
    const tables = new Set();
    for (const el of document.querySelectorAll('[data-sentry-component="PositionView"] [data-testid="position-table-floating"] [data-sentry-component="SmToken"]')) {
      const rows = positionTableRows(el);
      if (rows) tables.add(rows);
    }
    const groups = new Map();
    for (const data of tables) for (const row of data) {
      const chain = String(row?.chain || '').toLowerCase();
      const address = normalizeTokenStatAddress(row?.token_address);
      if (!/^[a-z0-9]{2,20}$/.test(chain) || !address || !(+row.balance > 0) || !Array.isArray(row.details)) continue;
      const entries = new Map();
      let total = 0;
      for (const part of row.details) {
        const wallet = walletNumber(part?.address);
        const amount = Number(part?.balance);
        if (!wallet || !Number.isFinite(amount) || amount < 0 || entries.has(wallet)) { total = NaN; break; }
        if (amount === 0) continue;
        total += amount;
        entries.set(wallet, { wallet, address, symbol: String(row.symbol || '').slice(0, 32), balance: amount,
          accu_cost: part.accu_cost, accu_amount: part.accu_amount, accu_fee: part.accu_fee });
      }
      // Don't attribute a combined balance to the wallet on the first row.
      if (!entries.size || !(Math.abs(total / Number(row.balance) - 1) < 1e-6)) continue;
      if (!groups.has(chain)) groups.set(chain, new Map());
      const coins = groups.get(chain);
      if (!coins.has(address)) coins.set(address, [...entries.values()]);
    }
    const chains = [...groups].map(([chain, coins]) => ({ chain, rows: [...coins.values()].flat() }));
    const signature = JSON.stringify(chains);
    if (signature === lastTableSignature || (!chains.length && !lastTableSignature)) return;
    lastTableSignature = signature;
    sendHoldingEvent({ type: 'table', chains, request: ++holdingRequestId, at: Date.now() });
  }

  if (typeof nativeWebSocket === 'function') {
    window.WebSocket = new Proxy(nativeWebSocket, {
      construct(Target, args) {
        const socket = new Target(...args);
        socket.addEventListener('message', (event) => {
          try {
            if (holdingBridgeOn !== false) forwardTokenStatMessage(socket, event.data);
            forwardWalletHoldings(event.data);
            if (graduationBridgeOn) forwardGraduationMessage(event.data);
          } catch { /* Never interfere with the page's own message listeners. */ }
        });
        socket.addEventListener('close', () => updateWalletStream(socket, null));
        const nativeSend = socket.send;
        socket.send = function gdhTokenStatSend(data) {
          const result = nativeSend.call(socket, data);
          try {
            rememberTokenStatSubscription(socket, data);
            updateWalletStream(socket, data);
          } catch { /* Observation must not make a successful send appear to fail. */ }
          return result;
        };
        return socket;
      },
    });
  }

  // ---- Graduation bridge: only completed additions, never progress / price patches ----
  let graduationBridgeOn = false;
  document.addEventListener('gdh-graduation-config', () => {
    graduationBridgeOn = document.documentElement?.getAttribute('data-gdh-graduation-on') === '1';
  });

  function publishGraduationRows(rows, source) {
    if (!rows.length || !document.documentElement) return;
    const items = rows.slice(0, 60).map(({ token, address, chain }) => ({
      address: String(address || '').slice(0, 64), chain: String(chain || '').slice(0, 10),
      symbol: String(token.symbol || token.s || token.name || token.nm || '').slice(0, 32),
      launchpad_platform: String(token.launchpad_platform || '').slice(0, 40),
      lpp: String(token.lpp || '').slice(0, 40),
      launchpad: String(token.launchpad || token.lp || '').slice(0, 40),
      opened: Number(token.open_timestamp_us || token.open_timestamp || token.ot),
      ct: token.created_timestamp_us ?? token.created_timestamp ?? token.creation_timestamp ?? token.ct,
      bdrr: token.bundler_trader_amount_rate ?? token.bundler_rate ?? token.bdrr,
      t10: token.top_10_holder_rate ?? token.t10,
      hd: token.holder_count ?? token.hd,
    }));
    document.documentElement.setAttribute('data-gdh-graduation', JSON.stringify({ source, items }));
    try { document.dispatchEvent(new Event('gdh-graduation')); }
    finally { document.documentElement.removeAttribute('data-gdh-graduation'); }
  }

  function forwardGraduationMessage(data) {
    if (typeof data !== 'string' || (!data.includes('trenches_delta') && !data.includes('trs_delta') && !data.includes('new_launched_info'))) return;
    let msg;
    try { msg = JSON.parse(data); } catch { return; }
    const rows = [];
    if (msg?.channel === 'trenches_delta' || msg?.channel === 'trs_delta') {
      for (const batch of Array.isArray(msg.data) ? msg.data : [msg.data]) {
        if (!String(batch?.fid).includes('_cp_') || !Array.isArray(batch.a) || !Array.isArray(batch.t)) continue;
        const added = new Set(batch.a);
        for (const row of batch.t) {
          if (row?.f && added.has(row.a)) rows.push({ token: row.f, address: row.a, chain: row.c || row.n || row.f.n });
        }
      }
    } else if (msg?.channel === 'new_launched_info' && Array.isArray(msg.data)) {
      for (const token of msg.data) {
        if (token?.ba) rows.push({ token, address: token.ba, chain: token.c });
      }
    }
    publishGraduationRows(rows, 'ws');
  }

  // SharedWorker connections do not pass through window.WebSocket. Reuse the
  // mounted cards' decoded objects, matching the actual link even on recycled rows.
  const graduatedCards = new WeakMap();
  let graduationScanAt = 0;
  function scanGraduationCards() {
    if (!graduationBridgeOn) return;
    const now = Date.now();
    if (now - graduationScanAt < 1000) return;
    graduationScanAt = now;
    const rows = [];
    for (const card of document.querySelectorAll('[data-testid="trench-token-card"], [data-sentry-source-file="TokenItem.tsx"][href*="/token/"]')) {
      const link = card.getAttribute('href') || card.querySelector('a[href*="/token/"]')?.getAttribute('href');
      const match = link?.match(/\/(bsc|sol)\/token\/([a-zA-Z0-9]+)(?:[/?#]|$)/);
      if (!match || graduatedCards.get(card) === match[0]) continue;
      const [, chain, address] = match;
      const key = Object.keys(card).find(k => k.startsWith('__reactFiber$'));
      let fiber = key && card[key];
      find: for (let i = 0; fiber && i < 14; i++, fiber = fiber.return) {
        for (const props of [fiber.memoizedProps, fiber.alternate?.memoizedProps]) {
          if (!props) continue;
          for (const token of [props, props.data, props.item, props.token, props.data?.token, props.item?.token]) {
            if (!token?.address || !(Number(token.open_timestamp_us || token.open_timestamp) > 0)
                || !(token.launchpad_platform || token.lpp || (chain === 'bsc' && token.launchpad))) continue;
            const same = chain === 'bsc' ? String(token.address).toLowerCase() === address.toLowerCase() : token.address === address;
            if (!same || (token.chain && token.chain !== chain)) continue;
            rows.push({ token, address, chain });
            graduatedCards.set(card, match[0]);
            break find;
          }
        }
      }
    }
    publishGraduationRows(rows, 'cards');
  }

  // 战壕卡：GMGN 自己写的 testid 优先，构建期的 sentry 标记作兼容
  // （实测有用户页面上一个 data-sentry-* 都没有，只认后者会让整块功能哑掉）
  const CARD_SELECTOR =
    '[data-testid="trench-token-card"], [data-sentry-source-file="TokenItem.tsx"][href*="/token/0x"]';
  const CALLOUT_SELECTOR = '[data-sentry-component="CalloutItem"]';
  const MANIFESTO_SELECTOR = '[data-sentry-component="ManifestoChipInner"]';
  // 持仓面板行：data-sentry-component 是构建期标记，实测有用户页面完全没有它
  // （追踪流/钱包/徽章都因此栽过）。这里同时用「行内含代币页链接」反查兜底。
  const HOLDING_ROW_SELECTOR = '[data-sentry-component="SmToken"]';
  // 兜底只在持仓面板内找：全站扫 a[href*="/token/"] 会把战壕卡、搜索结果
  // 也当成持仓行收进暴涨提醒清单，弹出"自己根本没有的币"。
  // 锚点取自真实页面实测：持仓行的 data-sentry-source-file 是
  // PositionTableColumns{Sol,Evm,...}.tsx，外层是 <table> + virtuoso 滚动容器。
  const HOLDING_PANEL_SELECTOR = '[data-testid="position-table-floating"], [data-sentry-source-file^="PositionTable"], [data-sentry-source-file="Holding.tsx"]';
  const HOLDING_ROW_FALLBACK = 'a[href*="/token/"]';
  const TRACKER_ITEM_SELECTOR = '[data-sentry-component="TrackerListItem"]';
  const TRACKER_TABLE_ITEM_SELECTOR = '[data-sentry-component="TrackingBody"] [data-sentry-component="TableItem"][href*="/token/"]';
  const ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;
  let scanScheduled = false;

  function normalizeAddress(value) {
    return typeof value === 'string' && ADDRESS_RE.test(value)
      ? value.toLowerCase()
      : '';
  }

  function getCardAddress(card) {
    const direct = card.getAttribute('data-gmgn-fee-mode-card');
    if (normalizeAddress(direct)) return direct.toLowerCase();

    // 链段不能写死 bsc：在 /robinhood/token/、/base/token/ 等页面上，
    // 写死会取不到地址 → 整张战壕卡被跳过 → Dev 战绩、创建者数据全不渲染。
    const match = (card.getAttribute('href') || '').match(
      /\/[a-z0-9]+\/token\/(0x[a-fA-F0-9]{40})/i,
    );
    return match ? match[1].toLowerCase() : '';
  }

  function toTokenData(value, expectedAddress) {
    if (!value || typeof value !== 'object') return null;

    const candidates = [
      value,
      value.data,
      value.item,
      value.token,
      value.base_token_info,
    ];

    for (const candidate of candidates) {
      if (!candidate || typeof candidate !== 'object') continue;
      const address = normalizeAddress(candidate.address);
      const creator = normalizeAddress(candidate.creator);
      if (address !== expectedAddress || !creator) continue;

      return {
        address,
        creator,
        symbol: String(candidate.symbol || ''),
        migrated: candidate.creator_created_open_count,
        total: candidate.creator_created_count,
        ratio: candidate.creator_created_open_ratio,
      };
    }
    return null;
  }

  function searchProps(root, expectedAddress) {
    const seen = new WeakSet();
    const queue = [{ value: root, depth: 0 }];
    let budget = 900;

    while (queue.length && budget > 0) {
      const { value, depth } = queue.shift();
      if (!value || (typeof value !== 'object' && typeof value !== 'function')) {
        continue;
      }
      if (seen.has(value)) continue;
      seen.add(value);
      budget -= 1;

      const tokenData = toTokenData(value, expectedAddress);
      if (tokenData) return tokenData;
      if (depth >= 5 || value instanceof Node) continue;

      let keys;
      try {
        keys = Object.keys(value);
      } catch {
        continue;
      }

      for (const key of keys.slice(0, 120)) {
        if (['_owner', 'return', 'child', 'sibling', 'alternate', 'stateNode'].includes(key)) {
          continue;
        }
        let child;
        try {
          child = value[key];
        } catch {
          continue;
        }
        if (child && (typeof child === 'object' || typeof child === 'function')) {
          queue.push({ value: child, depth: depth + 1 });
        }
      }
    }
    return null;
  }

  function readTokenData(card, expectedAddress) {
    const fiberKey = Object.keys(card).find((key) => key.startsWith('__reactFiber$'));
    if (!fiberKey) return null;

    let fiber = card[fiberKey];
    for (let level = 0; fiber && level < 18; level += 1) {
      for (const node of [fiber, fiber.alternate]) {
        if (!node) continue;
        for (const props of [node.memoizedProps, node.pendingProps]) {
          const direct = toTokenData(props, expectedAddress);
          if (direct) return direct;
          const nested = searchProps(props, expectedAddress);
          if (nested) return nested;
        }
      }
      fiber = fiber.return;
    }
    return null;
  }

  function toCallerData(value, kind) {
    if (!value || typeof value !== 'object') return null;
    const item = value.item && typeof value.item === 'object' ? value.item : value;

    if (kind === 'manifesto') {
      const wallet = normalizeAddress(item.callerWallet);
      const handle = String(item.callerHandle || '').trim().replace(/^@/, '');
      if (!wallet && !handle) return null;
      return {
        wallet,
        handle,
        name: String(item.callerName || handle || '').trim(),
        ulid: String(item.ulid || '').trim(),
        tokenAddress: normalizeAddress(item.tokenAddress),
        tokenSymbol: String(item.tokenSymbol || '').trim().slice(0, 32),
        text: String(item.sourceContent || '').trim().slice(0, 200),
        amountUsd: String(item.amountUsd || '').trim().slice(0, 12),
        avatar: /^https:\/\//.test(String(item.callerAvatar || '')) ? String(item.callerAvatar).slice(0, 300) : '',
        verified: String(item.isBlueVerified) === 'true' ? '1' : '',
        multiplier: String(item.multiplier || '').trim().slice(0, 20),
        timeMs: String(item.declareCreateTime || (Number(item.createTime) ? Number(item.createTime) * 1000 : '')).trim(),
      };
    }

    const maker = item.maker_info && typeof item.maker_info === 'object'
      ? item.maker_info
      : item;
    const wallet = normalizeAddress(maker.address);
    const handle = String(
      item.twitter_username || maker.twitter_username || '',
    ).trim().replace(/^@/, '');
    if (!wallet && !handle) return null;
    return {
      wallet,
      handle,
      name: String(
        item.nick_name || maker.name || item.twitter_name || maker.twitter_name || handle || '',
      ).trim(),
    };
  }

  function readCallerData(element, kind) {
    const fiberKey = Object.keys(element).find((key) => key.startsWith('__reactFiber$'));
    if (fiberKey) {
      let fiber = element[fiberKey];
      for (let level = 0; fiber && level < 18; level += 1) {
        for (const node of [fiber, fiber.alternate]) {
          if (!node) continue;
          for (const props of [node.memoizedProps, node.pendingProps]) {
            const data = toCallerData(props, kind);
            if (data) return data;
          }
        }
        fiber = fiber.return;
      }
    }

    if (kind === 'manifesto') {
      const match = (element.textContent || '').match(/@([A-Za-z0-9_]+)/);
      return match ? { wallet: '', handle: match[1], name: match[1] } : null;
    }

    const addressLink = element.querySelector('a[href*="/address/0x"]');
    const match = addressLink?.getAttribute('href')?.match(/\/address\/(0x[a-fA-F0-9]{40})/);
    if (!match) return null;
    return {
      wallet: match[1].toLowerCase(),
      handle: '',
      name: String(addressLink.textContent || '').trim(),
    };
  }

  function setAttribute(card, name, value) {
    if (value == null || value === '') {
      card.removeAttribute(name);
      return;
    }
    const text = String(value);
    if (card.getAttribute(name) !== text) card.setAttribute(name, text);
  }

  function clearTokenData(card) {
    for (const name of [
      'data-gdh-ready',
      'data-gdh-creator',
      'data-gdh-symbol',
      'data-gdh-migrated',
      'data-gdh-total',
      'data-gdh-ratio',
    ]) {
      card.removeAttribute(name);
    }
  }

  function scanCard(card) {
    // 这层护栏只为把范围限定在战壕三列；页面不带 sentry 标记时，
    // 卡片自身的 testid 已经足够说明它就是战壕卡，不能因为没有护栏就整个跳过
    if (!card.closest('[data-sentry-component="PumpSubX"]')
      && !card.matches('[data-testid="trench-token-card"]')) return;
    const address = getCardAddress(card);
    if (!address) return;

    const data = readTokenData(card, address);
    if (!data) {
      clearTokenData(card);
      return;
    }

    setAttribute(card, 'data-gdh-ready', '1');
    setAttribute(card, 'data-gdh-creator', data.creator);
    setAttribute(card, 'data-gdh-symbol', data.symbol);
    setAttribute(card, 'data-gdh-migrated', data.migrated);
    setAttribute(card, 'data-gdh-total', data.total);
    setAttribute(card, 'data-gdh-ratio', data.ratio);
  }

  function clearCallerData(element) {
    for (const name of [
      'data-gdh-caller-ready',
      'data-gdh-caller-wallet',
      'data-gdh-caller-handle',
      'data-gdh-caller-name',
      'data-gdh-mani-ulid',
      'data-gdh-mani-token',
      'data-gdh-mani-symbol',
      'data-gdh-mani-text',
      'data-gdh-mani-usd',
      'data-gdh-mani-avatar',
      'data-gdh-mani-verified',
      'data-gdh-mani-mult',
      'data-gdh-mani-time',
    ]) {
      element.removeAttribute(name);
    }
  }

  function scanCallerElement(element, kind) {
    const data = readCallerData(element, kind);
    if (!data) {
      clearCallerData(element);
      return;
    }

    setAttribute(element, 'data-gdh-caller-ready', '1');
    setAttribute(element, 'data-gdh-caller-wallet', data.wallet);
    setAttribute(element, 'data-gdh-caller-handle', data.handle);
    setAttribute(element, 'data-gdh-caller-name', data.name);
    if (kind === 'manifesto') {
      setAttribute(element, 'data-gdh-mani-ulid', data.ulid);
      setAttribute(element, 'data-gdh-mani-token', data.tokenAddress);
      setAttribute(element, 'data-gdh-mani-symbol', data.tokenSymbol);
      setAttribute(element, 'data-gdh-mani-text', data.text);
      setAttribute(element, 'data-gdh-mani-usd', data.amountUsd);
      setAttribute(element, 'data-gdh-mani-avatar', data.avatar);
      setAttribute(element, 'data-gdh-mani-verified', data.verified);
      setAttribute(element, 'data-gdh-mani-mult', data.multiplier);
      setAttribute(element, 'data-gdh-mani-time', data.timeMs);
    }
  }

  /** 持仓面板行：从 fiber 取 {chain,address,symbol}，供插件缓存持仓清单。 */
  /**
   * 这一仓的「每币平均成本」。GMGN 当前 holdings 接口返回
   * balance / accu_amount / accu_cost / accu_fee，线上分包的成本含手续费口径是
   * `(accu_cost + accu_fee) / accu_amount`。不能拿 accu_cost / balance：部分卖出后
   * balance 会变小，而累计买入数量不变，那样会把成本凭空放大。
   */
  function readHoldingCost(hit) {
    const num = (v) => {
      const n = Number(v);
      return Number.isFinite(n) && n > 0 ? n : 0;
    };
    const nonNegative = (v) => {
      const n = Number(v);
      return Number.isFinite(n) && n >= 0 ? n : 0;
    };
    const balance = num(hit.balance ?? hit.amount_cur ?? hit.amount);
    if (!balance) return 0; // 已清仓只剩 history_* 时不是当前持仓
    const accuAmount = num(hit.accu_amount);
    const accuCost = num(hit.accu_cost);
    if (accuAmount && accuCost) return (accuCost + nonNegative(hit.accu_fee)) / accuAmount;
    const direct = num(hit.avg_cost);
    if (direct) return direct;
    return num(hit.total_cost) / balance;
  }

  function readHoldingToken(element) {
    const fiberKey = Object.keys(element).find((key) => key.startsWith('__reactFiber$'));
    if (!fiberKey) return null;
    // 虚拟行换币后旧 fiber 可能仍在，禁止把上一个币或整张表的第一条记录当成本行。
    const href = element.getAttribute?.('href') || element.querySelector?.('a[href*="/token/"]')?.getAttribute('href');
    const route = href?.match(/\/([a-z0-9]+)\/token\/([^/?#]+)/i);
    const expectedAddress = normalizeTokenStatAddress(route?.[2]);
    const pick = (value, depth) => {
      if (!value || typeof value !== 'object' || Array.isArray(value) || depth > 4) return null;
      // 光有 {chain,address,symbol} 不够——战壕卡/搜索结果的代币对象也长这样,
      // 曾把满屏别人的币当成"我的持仓"报暴涨。必须再带一个"我的余额"类字段。
      const token = value.token_basic_stats;
      const address = normalizeTokenStatAddress(value.token_address || token?.address || value.address);
      const chain = value.chain || token?.chain;
      const symbol = token?.symbol || value.symbol;
      if (address && symbol && chain && (value.balance != null || value.amount_cur != null || value.amount != null)) {
        if (expectedAddress && (address !== expectedAddress || String(chain).toLowerCase() !== route[1].toLowerCase())) return null;
        return { address, symbol, chain, balance: Number(value.balance ?? value.amount_cur ?? value.amount), cost: readHoldingCost(value) };
      }
      let keys;
      try { keys = Object.keys(value); } catch { return null; }
      for (const key of keys.slice(0, 50)) {
        if (['_owner', 'return', 'child', 'sibling', 'alternate', 'stateNode'].includes(key)) continue;
        let child;
        try { child = value[key]; } catch { continue; }
        if (child && typeof child === 'object') {
          const hit = pick(child, depth + 1);
          if (hit) return hit;
        }
      }
      return null;
    };
    let fiber = element[fiberKey];
    for (let level = 0; fiber && level < 16; level += 1) {
      for (const node of [fiber, fiber.alternate]) {
        if (!node) continue;
        for (const props of [node.memoizedProps, node.pendingProps]) {
          const hit = pick(props, 0);
          if (hit) {
            if (!(hit.balance > 0) || !Number.isFinite(hit.balance)) return null;
            return {
              chain: String(hit.chain || '').slice(0, 16),
              address: String(hit.address || '').slice(0, 64),
              symbol: String(hit.symbol || '').slice(0, 24),
              cost: hit.cost,
            };
          }
        }
      }
      fiber = fiber.return;
    }
    return null;
  }

  /**
   * 追踪事件卡：字段名取自 GMGN 自己的 TrackerListItem.tsx（分包 2085-*.js）——
   * base_address / base_symbol 是被交易的那个币，quote_* 是计价币（WBNB 之类），
   * 另有 token_address 与 chain。不靠 href 也不靠猜。
   */
  function readTrackerRecord(element, mounted, committedOnly = false) {
    if (element.closest?.('[data-gdh-native-feed-key], .gdh-native-tracker-empty')) return null;
    const fiberKey = Object.keys(element).find((key) => key.startsWith('__reactFiber$'));
    if (!fiberKey) return null;
    const pick = (value, depth) => {
      if (!value || typeof value !== 'object' || depth > 4) return null;
      // 无 sentry/testid 的 A/B 构建只能从虚拟行反查 Fiber。这里必须用追踪成交
      // 独有的 maker + side + timestamp 组合收紧，不能只凭 base_address；战壕、
      // 搜索等普通代币对象同样有 base_address，会被误认成追踪行。
      // base_symbol 对应的必须是 base_address。部分 GMGN 构建同时带 token_address，
      // 但它可能是当前详情页上下文地址；若把它放前面，跨币追踪行会被误标为当前币。
      const address = value.base_address || value.base_token?.address || value.token_address;
      const maker = value.maker || value.maker_info_address || value.maker_info?.address;
      const side = String(value.side || '').trim().toLowerCase();
      const timestamp = Number(value.timestamp);
      if (typeof address === 'string' && address && typeof maker === 'string' && maker
        && (side === 'buy' || side === 'sell') && timestamp > 0) return value;
      let keys;
      try { keys = Object.keys(value); } catch { return null; }
      for (const key of keys.slice(0, 50)) {
        if (['_owner', 'return', 'child', 'sibling', 'alternate', 'stateNode'].includes(key)) continue;
        let child;
        try { child = value[key]; } catch { continue; }
        if (child && typeof child === 'object') {
          const hit = pick(child, depth + 1);
          if (hit) return hit;
        }
      }
      return null;
    };
    let fiber = element[fiberKey];
    let root = fiber;
    for (let depth = 0; root?.return && depth < 80; depth += 1) root = root.return;
    if (root?.stateNode?.current && root.stateNode.current !== root) fiber = fiber.alternate || (committedOnly ? null : fiber);
    for (let level = 0; fiber && level < 16; level += 1) {
      for (const node of committedOnly ? [fiber] : [fiber, fiber.alternate]) {
        if (!node) continue;
        for (const props of committedOnly ? [node.memoizedProps] : [node.memoizedProps, node.pendingProps]) {
          const hit = pick(props, 0);
          if (hit) {
            mounted?.push(hit);
            return {
              burst: hit.__gdhBurst,
              address: String(hit.base_address || hit.base_token?.address || hit.token_address || '').slice(0, 64),
              ...(hit.base_name || hit.base_token?.name || hit.base_token_name
                ? { name: String(hit.base_name || hit.base_token?.name || hit.base_token_name).slice(0, 64) } : {}),
              symbol: String(hit.base_symbol || hit.base_token?.symbol || '').slice(0, 24),
              chain: String(hit.chain || '').slice(0, 16),
              // 与原生 TrackerListItem / TableItem 相同的市值计算，不使用成交金额。
              mc: (() => {
                const value = Number(hit.price_usd) * Number(hit.base_total_supply || hit.base_token?.total_supply);
                return Number.isFinite(value) && value > 0 ? value : 0;
              })(),
              // maker = 这条推送的钱包地址。GMGN 改版后卡片里的钱包名不一定还是
              // <a href="/address/0x..."> 了，只靠 DOM 取地址会整段失效。
              maker: String(hit.maker || hit.maker_info_address || hit.maker_info?.address || '').slice(0, 64),
              nick: String(hit.nick_name || hit.maker_info?.name || '').slice(0, 32),
              side: String(hit.side || '').trim().toLowerCase().slice(0, 12),
              tx: String(hit.transaction_hash || hit.tx_hash || '').trim().slice(0, 180),
              usd: (() => {
                const amount = Number(hit.amount_usd);
                if (Number.isFinite(amount) && amount > 0) return amount;
                const cost = Number(hit.cost_usd);
                return Number.isFinite(cost) && cost > 0 ? cost : 0;
              })(),
              // 事件时间。链上记录里是秒（前端拿它 +86400 秒当过期线），这里统一成毫秒；
              // 数值不在合理区间就当没有，锚定逻辑会整体降级，不会拿脏数据乱摆。
              ts: (() => {
                const n = Number(hit.timestamp);
                if (n > 1.4e9 && n < 4.1e9) return Math.round(n * 1000);
                if (n > 1.4e12 && n < 4.1e12) return Math.round(n);
                return 0;
              })(),
            };
          }
        }
      }
      fiber = fiber.return;
    }
    return null;
  }

  // The virtual list may recycle a card before our next scheduled DOM scan.
  // Only confirm a selection matching the currently committed trade, never a pending alternate.
  document.addEventListener('gdh-verify-wallet-pair', event => {
    if (!(event.target instanceof Element) || typeof event.detail !== 'string') return;
    const row = readTrackerRecord(event.target, null, true);
    if (!row?.maker || !row.chain || !row.address) return;
    const addr = value => /^0x/i.test(value) ? value.toLowerCase() : value;
    const key = [addr(row.maker), row.chain.toLowerCase(), addr(row.address)].join('|');
    if (event.detail === key) event.preventDefault();
  });

  const burstUsd = new Intl.NumberFormat('en-US',{notation:'compact',maximumSignificantDigits:3});
  function scanTrackerCard(element, suppliedData = null, mounted) {
    const data = suppliedData || readTrackerRecord(element, mounted);
    const burst = data?.burst;
    // Keep the native trade amounts and hashes intact for wallet rules, indexing and alerts.
    if (burst?.count > 1 && burst.usd > 0 && Number.isFinite(burst.usd) && Array.isArray(burst.items)) {
      setAttribute(element,'data-gdh-track-burst',JSON.stringify(burst));
      setAttribute(element,'data-gdh-burst-label',(burst.usd < .01 ? '<$0.01' : '$' + burstUsd.format(burst.usd)) + ' ×' + burst.count);
    } else if (element.hasAttribute('data-gdh-track-burst')) {
      element.removeAttribute('data-gdh-track-burst');
      element.removeAttribute('data-gdh-burst-label');
    }
    if (data && data.address) {
        setAttribute(element, 'data-gdh-track-addr', data.address);
      if (data.name) setAttribute(element, 'data-gdh-track-name', data.name);
      else element.removeAttribute('data-gdh-track-name');
      if (data.symbol) setAttribute(element, 'data-gdh-track-symbol', data.symbol);
      else element.removeAttribute('data-gdh-track-symbol');
      if (data.maker) setAttribute(element, 'data-gdh-track-maker', data.maker);
      else element.removeAttribute('data-gdh-track-maker');
      if (data.nick) setAttribute(element, 'data-gdh-track-nick', data.nick);
      else element.removeAttribute('data-gdh-track-nick');
      if (data.chain) setAttribute(element, 'data-gdh-track-chain', data.chain);
      else element.removeAttribute('data-gdh-track-chain');
      if (data.side) setAttribute(element, 'data-gdh-track-side', data.side);
      else element.removeAttribute('data-gdh-track-side');
      if (data.tx) setAttribute(element, 'data-gdh-track-tx', data.tx);
      else element.removeAttribute('data-gdh-track-tx');
      if (data.usd) setAttribute(element, 'data-gdh-track-usd', String(data.usd));
      else element.removeAttribute('data-gdh-track-usd');
      if (data.ts) setAttribute(element, 'data-gdh-track-ts', String(data.ts));
      else element.removeAttribute('data-gdh-track-ts');
      setAttribute(element, 'data-gdh-track-mc', data.mc || '');
      return;
    }
    // 兜底：卡片本身是 next/link 渲染的 <a>，href 里可能带代币地址
    const href = element.getAttribute('href') || '';
    const match = href.match(/\/([a-z0-9]+)\/token\/(0x[a-fA-F0-9]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})/);
    if (match) setAttribute(element, 'data-gdh-track-addr', match[2]);
    else element.removeAttribute('data-gdh-track-addr');
    for (const attr of [
      'data-gdh-track-name', 'data-gdh-track-symbol', 'data-gdh-track-maker', 'data-gdh-track-nick',
      'data-gdh-track-chain', 'data-gdh-track-side', 'data-gdh-track-tx',
      'data-gdh-track-usd', 'data-gdh-track-ts', 'data-gdh-track-mc',
    ]) element.removeAttribute(attr);
  }

  /**
   * 某些账号命中的 GMGN A/B 包会同时去掉 TrackerListItem、TableItem 和
   * follow-tracking-row-*，旧选择器因此得到 0 行，连数据轮询都不会开始。
   * 只在正常选择器完全失效时扫描已经挂载的虚拟行；严格的 readTrackerRecord
   * 会排除战壕/搜索等其它虚拟列表。标记统一挂到 absolute 外壳的直接内容根，
   * 卡片和表格两种布局都能在一层内找到固定行外壳。
   */
  function scanUnmarkedTrackerRows(trackerSeen, trackerData, mounted) {
    const scoped = document.querySelectorAll(
      '.virtual-list-container [data-index], .virtual-list-container [data-item-index]',
    );
    const wrappers = scoped.length
      ? scoped : document.querySelectorAll('[data-index], [data-item-index]');
    let examined = 0;
    for (const wrap of wrappers) {
      if (!(wrap instanceof HTMLElement) || examined >= 240) break;
      if ((wrap.style.position || '') !== 'absolute') continue;
      const root = wrap.firstElementChild;
      if (!(root instanceof HTMLElement)) continue;
      examined += 1;
      const candidates = [
        root,
        root.firstElementChild,
        root.querySelector('[data-testid="follow-tracking-row-symbol"]')?.parentElement,
        root.querySelector('a[href*="/token/"]'),
      ].filter((item, index, list) => item instanceof HTMLElement && list.indexOf(item) === index);
      let data = null;
      for (const candidate of candidates) {
        data = readTrackerRecord(candidate, mounted);
        if (data) break;
      }
      if (!data) continue;
      trackerSeen.add(root);
      trackerData.set(root, data);
    }
  }

  function scanHoldingRow(element) {
    const data = readHoldingToken(element);
    if (!data || !data.chain || !data.address) {
      element.removeAttribute('data-gdh-hold-chain');
      element.removeAttribute('data-gdh-hold-addr');
      element.removeAttribute('data-gdh-hold-symbol');
      element.removeAttribute('data-gdh-hold-cost');
      return;
    }
    setAttribute(element, 'data-gdh-hold-chain', data.chain);
    setAttribute(element, 'data-gdh-hold-addr', data.address);
    setAttribute(element, 'data-gdh-hold-symbol', data.symbol);
    setAttribute(element, 'data-gdh-hold-cost', data.cost > 0 ? String(data.cost) : '');
  }

  // 虚拟列表滚动时每帧回收/重建行，mutation 风暴会让 fiber 深遍历（每卡 16 层
  // ×50 键×4 层递归）每帧全量跑——这是整页发粘的大头。rAF 合帧，滚动中降频。
  // 声明必须在 scanCards 之前：它在函数体里赋值，声明放后面会命中 TDZ，
  // 导致 scanCards 每次都从第一行崩掉（持仓行/追踪卡标记全部失效）。
  let scanRafId = 0;
  let scanDelayTimer = 0;
  let scrollingUntil = 0;

  const FOLLOW_WALLET_SELECTOR = '[data-sentry-component="UserFollow"], svg[data-icon="IconGmgnfollowwallet16px"]';
  function readFollowWallet(element) {
    const fiberKey = Object.keys(element).find(key => key.startsWith('__reactFiber$'));
    let fiber = fiberKey && element[fiberKey];
    if (!fiber) return '';
    // React can leave a DOM node pointing at the previous alternate after recycling a row.
    let top = fiber;
    while (top.return) top = top.return;
    if (top.stateNode?.current && top.stateNode.current !== top) fiber = fiber.alternate;
    const marked = element.matches('[data-sentry-component="UserFollow"]');
    for (let depth = 0; fiber && depth < 14; depth++, fiber = fiber.return) {
      const props = fiber.memoizedProps || {};
      if (!marked && !String(fiber.type || '').includes('filterFollowWallet')) continue;
      const a = props.address;
      if (typeof a === 'string' && (/^0x[a-fA-F0-9]{40}$/.test(a) || /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(a))) return /^0x/i.test(a) ? a.toLowerCase() : a;
      // UserFollow passes its wallet directly, never search arbitrary nested token data.
      if (marked && (depth >= 3 || typeof fiber.type !== 'string')) return '';
    }
    return '';
  }
  // The holder drawer now renders a plain tracking span, not a UserFollow component.
  const MAKER_HEADER = '[data-sentry-component="DrawerMakerHeader"]';
  function readDrawerWallet(header) {
    let address = '', anchor = null;
    for (const link of header.querySelectorAll('a[data-sentry-component="OpenWalletLinkView"]')) {
      if (!link.getAttribute('href')) return null;
      let url;
      try { url = new URL(link.href); } catch { return null; }
      if (url.origin !== location.origin) return null;
      const raw = url.pathname.match(/\/address\/(0x[\da-fA-F]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})\/?$/)?.[1];
      if (!raw) return null;
      const wallet = raw.startsWith('0x') ? raw.toLowerCase() : raw;
      if (address && address !== wallet) return null;
      address = wallet;
      // Keep the star outside both the wallet link and the native tracking click target.
      anchor = link;
      while (anchor.parentElement !== header) anchor = anchor.parentElement;
    }
    return anchor && { anchor, address };
  }
  function scanWalletFollowControls() {
    const seen = new Set();
    const drawers = new Set();
    for (const header of document.querySelectorAll(MAKER_HEADER)) {
      const wallet = readDrawerWallet(header);
      if (!wallet) continue;
      drawers.add(header);
      seen.add(wallet.anchor);
      setAttribute(wallet.anchor, 'data-gdh-follow-address', wallet.address);
    }
    for (const candidate of document.querySelectorAll(FOLLOW_WALLET_SELECTOR)) {
      if (drawers.size && drawers.has(candidate.closest(MAKER_HEADER))) continue;
      const element = candidate.closest('[data-sentry-component="UserFollow"]') || candidate;
      if (seen.has(element)) continue;
      seen.add(element);
      const address = readFollowWallet(element);
      if (address) setAttribute(element, 'data-gdh-follow-address', address);
      else element.removeAttribute('data-gdh-follow-address');
    }
    for (const element of document.querySelectorAll('[data-gdh-follow-address]')) if (!seen.has(element)) element.removeAttribute('data-gdh-follow-address');
  }
  document.addEventListener('gdh-refresh-follow-wallets', scanWalletFollowControls);

  function scanCards() {
    scanScheduled = false;
    scanRafId = 0;
    scanWalletFollowControls();
    try { scanPositionView(); } catch { /* A missing native table cannot block tracking. */ }
    const holdingRows = new Set(document.querySelectorAll(HOLDING_ROW_SELECTOR));
    // 兜底：持仓面板里指向代币页的链接，往上找到能读出 {chain,address,symbol} 的那层。
    // fiber 读不到就不标记，不会误伤别处（战壕/搜索的链接读不出这三件套）。
    // 锚元素本身可能就是行（PositionTable* 打在行上），向上取到表格/滚动容器再扫
    const panels = new Set();
    document.querySelectorAll(HOLDING_PANEL_SELECTOR).forEach((anchor) => {
      panels.add(anchor.closest('table, [data-testid="virtuoso-scroller"]') || anchor);
    });
    panels.forEach((panel) => {
      panel.querySelectorAll(HOLDING_ROW_FALLBACK).forEach((link) => {
        if (link.closest(HOLDING_ROW_SELECTOR)) return;
        let el = link;
        for (let level = 0; level < 4 && el instanceof HTMLElement; level += 1) {
          if (readHoldingToken(el)) { holdingRows.add(el); return; }
          el = el.parentElement;
        }
      });
    });
    holdingRows.forEach(scanHoldingRow);
    // 虚拟行重用时，失去持仓链接或余额的旧行不再参与兜底扫描。
    document.querySelectorAll('[data-gdh-hold-addr]').forEach((row) => {
      if (holdingRows.has(row)) return;
      for (const key of ['chain','addr','symbol','cost']) row.removeAttribute('data-gdh-hold-' + key);
    });
    scanTrackerRows();
    document.querySelectorAll(CARD_SELECTOR).forEach(scanCard);
    if (graduationBridgeOn) scanGraduationCards();
    document.querySelectorAll(CALLOUT_SELECTOR).forEach((element) => {
      scanCallerElement(element, 'callout');
    });
    document.querySelectorAll(MANIFESTO_SELECTOR).forEach((element) => {
      scanCallerElement(element, 'manifesto');
    });
  }

  function scanTrackerRows() {
    const mounted = [];
    // 同上：sentry 标记不一定在，用 GMGN 自己的 testid 反查卡片
    const trackerSeen = new Set();
    const trackerData = new Map();
    document.querySelectorAll(TRACKER_ITEM_SELECTOR).forEach((el) => trackerSeen.add(el));
    // 表格外层 TableItem 的 Fiber 没有交易记录；实际数据在第一个内层行。
    // 无 testid 的 A/B 布局也能因此被扫到，而不是把无数据的外层误标。
    document.querySelectorAll(TRACKER_TABLE_ITEM_SELECTOR).forEach((row) => {
      const candidate = row.querySelector('[data-testid="follow-tracking-row-symbol"]')?.parentElement
        || row.firstElementChild;
      if (candidate instanceof HTMLElement) trackerSeen.add(candidate);
    });
    document.querySelectorAll('[data-testid="follow-tracking-row-symbol"]').forEach((cell) => {
      const tagged = cell.closest(TRACKER_ITEM_SELECTOR);
      if (tagged) return void trackerSeen.add(tagged);
      let el = cell.parentElement;
      for (let level = 0; level < 6 && el; level += 1) {
        if (el.querySelector('[data-testid="follow-tracking-row-maker"]')) { trackerSeen.add(el); return; }
        el = el.parentElement;
      }
    });
    if (!trackerSeen.size) scanUnmarkedTrackerRows(trackerSeen, trackerData, mounted);
    trackerSeen.forEach((element) => scanTrackerCard(element, trackerData.get(element), mounted));
    syncTrackerRecycler(mounted);
  }

  let trackerScanRaf = 0;
  function scheduleTrackerScan() {
    if (trackerScanRaf || document.visibilityState === 'hidden') return;
    trackerScanRaf = requestAnimationFrame(() => { trackerScanRaf = 0; scanTrackerRows(); });
  }

  function runScheduledScan() {
    scanRafId = 0;
    const now = Date.now();
    if (now < scrollingUntil) {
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

  document.addEventListener('scroll', (event) => {
    scrollingUntil = Date.now() + 200;
    if (event.target instanceof Element && event.target.matches('.g-table-recycler-scroll')) scheduleTrackerScan();
  }, true);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'hidden') scheduleScan();
  });

  function startDomScanner() {
    if (!document.documentElement) return;
    const observer = new MutationObserver((records) => {
      for (const record of records) {
        const target = record.target instanceof Element ? record.target : record.target?.parentElement;
        if (target?.closest('.gdh-monitor-aggregate, [data-gdh-xxw-view], [data-gdh-xx-part], [data-gdh-xxyy-switch]')) continue;
        if (target?.closest('.gdh-buy-native-shell, .gdh-buy-monitor-root, .gdh-buy-monitor-tab')) continue;
        if (target?.closest('[data-gdh-native-recycler="1"]')) scheduleTrackerScan();
        scheduleScan();
        return;
      }
    });
    observer.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['href', 'data-gmgn-fee-mode-card'],
    });
    scheduleScan();
    window.setInterval(() => {
      if (document.visibilityState === 'hidden') {
        try { scanPositionView(); } catch { /* Table may be unmounted. */ }
      } else scheduleScan();
    }, 2500);
  }
  if (document.documentElement) startDomScanner();
  else document.addEventListener('DOMContentLoaded', startDomScanner, { once: true });

  // ---- 站内无刷新跳转（fomo 混排卡用）----
  // 使用 GMGN 当前的客户端路由，不模拟交易按钮，也不直接改地址栏。
  // URL 经 documentElement 的 attribute 传递（CustomEvent 的 detail 过不了世界边界），
  // 并用白名单限定只能跳代币页。
  const GDH_NAV_RE = /^\/(sol|bsc|eth|base|tron|blast|monad|megaeth|hyperevm|xlayer|robinhood|arc|stable|arbitrum)\/token\/[a-zA-Z0-9]{20,64}$/;
  function gmgnTokenRouter() {
    // GMGN 的 React Router 页面不再暴露 window.next。点击时沿当前应用根
    // 查找路由 Provider，不缓存旧页面实例，也不要求列表中已有同币链接。
    const root = document.getElementById('root');
    if (!root) return null;
    for (const node of [root.firstElementChild, root.querySelector('a[href*="/token/"]')]) {
      if (!node) continue;
      const key = Object.keys(node).find(name => name.startsWith('__reactFiber$'));
      let fiber = key && node[key];
      for (let i = 0; fiber && i < 224; i++, fiber = fiber.return) {
        const context = fiber.memoizedProps?.value;
        const router = context?.router;
        if (context?.basename === '/' && !context.static && typeof router?.navigate === 'function'
          && typeof router.subscribe === 'function' && typeof router.createHref === 'function'
          && router.state?.location?.pathname === location.pathname) return router;
      }
    }
    return null;
  }

  let nativeBlacklistApi = null;

  function findNativeBlacklistStore() {
    const starts = [...document.querySelectorAll('[data-sentry-component], [data-testid]')].slice(0, 30);
    for (const start of starts) {
      const key = Object.keys(start).find((name) => name.startsWith('__reactFiber$'));
      let fiber = key ? start[key] : null;
      for (let depth = 0; fiber && depth < 160; depth += 1, fiber = fiber.return) {
        const values = [fiber.memoizedProps?.value, fiber.pendingProps?.value];
        let context = fiber.dependencies?.firstContext;
        for (let i = 0; context && i < 30; i += 1, context = context.next) values.push(context.memoizedValue);
        const store = values.find((value) => value && typeof value.get === 'function'
          && typeof value.set === 'function' && typeof value.sub === 'function');
        if (store) return store;
      }
    }
    return null;
  }

  function discoverNativeBlacklistApi() {
    if (nativeBlacklistApi) return nativeBlacklistApi;
    const chunks = window.webpackChunk_N_E;
    if (!Array.isArray(chunks)) return null;
    let req = null;
    chunks.push([[`gdh-blacklist-${Date.now()}`], {}, (runtime) => { req = runtime; }]);
    if (!req?.m) return null;
    const ids = Object.keys(req.m);
    const updateId = ids.find((id) => {
      const source = String(req.m[id]);
      return source.includes('other_black_list_') && source.includes('itemsToAdd') && source.includes('itemsToRemove');
    });
    const hydrateId = ids.find((id) => {
      const source = String(req.m[id]);
      return source.includes('[BlacklistHydrate]') && source.includes('token_black_list') && source.includes('WeakMap');
    });
    const typesId = ids.find((id) => {
      const source = String(req.m[id]);
      return source.includes('.ca="ca"') && source.includes('.funding="funding"') && source.includes('TextEncoder');
    });
    if (!updateId || !hydrateId || !typesId) return null;
    const values = Object.values(req(updateId));
    const update = values.find((value) => typeof value?.write === 'function'
      && String(value.write).includes('itemsToAdd') && String(value.write).includes('itemsToRemove'));
    const snapshot = values.find((value) => typeof value === 'function'
      && /return\{dev:/.test(String(value)) && String(value).includes('keyword:') && String(value).includes('other:'));
    const hydrate = Object.values(req(hydrateId)).find((value) => typeof value === 'function');
    const limit = Object.values(req(typesId)).find((value) => typeof value === 'number' && value >= 1000 && value <= 100000);
    if (!update || !snapshot || !hydrate || !limit) return null;
    nativeBlacklistApi = { update, snapshot, hydrate, limit };
    return nativeBlacklistApi;
  }

  async function updateNativeTokenBlacklist(request) {
    const { chain, address, action, expiresAt } = request || {};
    const addressValid = chain === 'sol' ? /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address || '')
      : chain === 'tron' ? /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(address || '') : /^0x[a-fA-F0-9]{40}$/.test(address || '');
    if (!GDH_NAV_RE.test(`/${chain}/token/${address}`)
      || !addressValid || !['add', 'remove'].includes(action)) return { ok: false, reason: 'invalid-token' };
    const api = discoverNativeBlacklistApi();
    const store = findNativeBlacklistStore();
    if (!api || !store) return { ok: false, reason: 'native-unavailable' };
    await api.hydrate(store);
    if (!Number.isFinite(expiresAt) || Date.now() > expiresAt) return { ok: false, reason: 'timeout' };
    const token = normalizeTokenStatAddress(address);
    const snapshot = api.snapshot(store.get, chain);
    if (!Array.isArray(snapshot?.ca)) return { ok: false, reason: 'native-unavailable' };
    const matches = snapshot.ca.filter((value) => normalizeTokenStatAddress(value) === token);
    if (action === 'add' && matches.length) return { ok: true, already: true };
    if (action === 'remove' && !matches.length) return { ok: true, already: true };
    const count = ['dev', 'ca', 'keyword', 'other'].reduce((sum, type) => sum + (snapshot[type]?.length || 0), 0);
    // 原生达到上限时会淘汰其它项；插件拒绝，不能替用户删除已有黑名单。
    if (action === 'add' && count >= api.limit) return { ok: false, reason: 'full' };
    const payload = action === 'add' ? { itemsToAdd: [{ type: 'ca', value: token }] }
      : { itemsToRemove: matches.map((value) => ({ type: 'ca', value })) };
    const result = await store.set(api.update, { network: chain, ...payload, limit: api.limit });
    if (result?.rejected?.length || result?.evicted?.length) return { ok: false, reason: 'rejected' };
    const present = api.snapshot(store.get, chain).ca.some((value) => normalizeTokenStatAddress(value) === token);
    return present === (action === 'add') ? { ok: true } : { ok: false, reason: 'save-failed' };
  }

  document.addEventListener('gdh-native-token-blacklist', async () => {
    const root = document.documentElement;
    const raw = root.getAttribute('data-gdh-native-blacklist-request');
    root.removeAttribute('data-gdh-native-blacklist-request');
    if (!raw || raw.length > 600) return;
    let request;
    try { request = JSON.parse(raw); } catch { return; }
    if (typeof request.id !== 'string' || request.id.length > 80) return;
    let result;
    try { result = await updateNativeTokenBlacklist(request); }
    catch { result = { ok: false, reason: 'save-failed' }; }
    root.setAttribute('data-gdh-native-blacklist-result', JSON.stringify({ id: request.id, ...result }));
    document.dispatchEvent(new Event('gdh-native-token-blacklist-result'));
  });

  document.addEventListener('gdh-navigate', () => {
    const url = document.documentElement.getAttribute('data-gdh-nav') || '';
    const spaOnly = document.documentElement.getAttribute('data-gdh-nav-spa-only') === '1';
    document.documentElement.removeAttribute('data-gdh-nav');
    document.documentElement.removeAttribute('data-gdh-nav-spa-only');
    if (!GDH_NAV_RE.test(url)) return;
    document.documentElement.removeAttribute('data-gdh-nav-error');
    const fallback = () => {
      if (!spaOnly) window.location.assign(url);
      else {
        document.documentElement.setAttribute('data-gdh-nav-error', 'spa-router-unavailable');
        document.dispatchEvent(new Event('gdh-navigation-error'));
      }
    };
    try {
      const router = gmgnTokenRouter();
      const legacy = window.next?.router;
      if (!router && typeof legacy?.push !== 'function') return fallback();
      const navigation = router ? router.navigate(url) : legacy.push(url);
      Promise.resolve(navigation).then(result => { if (result === false) fallback(); }, fallback);
    } catch {
      fallback();
    }
  });
})();
