(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.GdhMonitorFeedFilters = api;
})(globalThis, function () {
  'use strict';
  // Match 985monitor's push-chain groups, not GMGN's route names. Arc and other
  // unlisted chains belong to "other" until the website adds a separate choice.
  const chains = ['solana', 'bnb', 'eth', 'base', 'robinhood', 'hyperliquid', 'monad', 'other'];
  const names = {
    sol: 'solana', solana: 'solana', bnb: 'bnb', bsc: 'bnb', bnbchain: 'bnb', binancesmartchain: 'bnb',
    eth: 'eth', ethereum: 'eth', base: 'base', robinhood: 'robinhood', robinhoodchain: 'robinhood',
    hyperliquid: 'hyperliquid', hyperevm: 'hyperliquid', monad: 'monad',
  };
  const ids = { 1: 'eth', 56: 'bnb', 8453: 'base', 4663: 'robinhood', 999: 'hyperliquid',
    143: 'monad', 1399811149: 'solana', 792703809: 'solana' };
  const object = value => value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  const accountKey = value => String(value || '').trim().replace(/^0x[\da-f]{40}$/i, x => x.toLowerCase());
  // 985monitor "show only" (typeOnly). Extension event types use the website's names.
  // Omitted when unset, so snapshots of users who never pick one keep their shape.
  const onlyTypes = ['buy', 'sell', 'thesis'];

  function captureChannels(raw, accountId) {
    const prefs = object(raw), groups = object(prefs.chainFilters), typeOnly = object(prefs.typeOnly);
    const result = { accountId: accountKey(accountId) };
    for (const source of ['fomo', 'pump']) {
      const group = object(groups[source]);
      result[source] = {
        enabled: prefs[source === 'pump' ? 'pump-trade' : 'fomo'] !== false,
        blockedChains: chains.filter(chain => Object.hasOwn(group, chain) && group[chain] === false),
      };
      if (onlyTypes.includes(typeOnly[source])) result[source].only = typeOnly[source];
    }
    return result;
  }

  function chainOf(event) {
    // Prefer a classification retained before slimming the original event.
    if (chains.includes(event?.monitorChain)) return event.monitorChain;
    for (const id of [event?.networkId, event?.chainId]) {
      if ((typeof id === 'number' || typeof id === 'string') && Object.hasOwn(ids, Number(id))) return ids[Number(id)];
    }
    for (const name of [event?.chain, event?.chainName]) {
      const key = String(name || '').toLowerCase().replace(/[\s_-]+/g, '');
      if (Object.hasOwn(names, key)) return names[key];
    }
    return 'other';
  }

  function allowed(event, source, snapshot, config) {
    // Never apply another 985monitor account's cached choices to this feed.
    if (!config?.connected) return false;
    if (!snapshot?.accountId || accountKey(snapshot.accountId) !== accountKey(config.wallet)) return true;
    const rule = object(snapshot[source]);
    return rule.enabled !== false && !(Array.isArray(rule.blockedChains) && rule.blockedChains.includes(chainOf(event)));
  }

  // Feed cards and their sounds only, never allowed(): the buy aggregate also uses
  // allowed(), and the website's "show only" leaves crowd-entry alerts alone. Other
  // FOMO types (swap, transfer-in, refund) hide too; the Pump feed only carries
  // trades, so "thesis" (website callouts) hides it entirely.
  function typeShown(event, source, snapshot, config) {
    if (!snapshot?.accountId || accountKey(snapshot.accountId) !== accountKey(config?.wallet)) return true;
    const only = object(snapshot[source]).only;
    return !only || event?.type === only;
  }

  // Replayed trades can have another upstream ID. Conversely several legs can
  // share an ID. Use the same scoped identity for slots, click handlers and audio.
  function prepareCards(events, identity) {
    if (!Array.isArray(events)) return [];
    const cards = [];
    for (const event of events) {
      if (!event) continue;
      const trade = event.type === 'buy' || event.type === 'sell';
      if (trade && event.tx) {
        if (event.key || (event.chain && event.addr && (event.pumpWallet || event.handle))) {
          cards.push({ ...event, key: identity(event) });
        }
      } else if (event.key) {
        // Without a tx, keep the upstream key stable across USD corrections.
        cards.push(trade ? { ...event, key: `${event.source || 'fomo'}:${event.chain || ''}:${event.key}` } : event);
      }
    }
    return cards;
  }

  const cardFields = ['source', 'chain', 'addr', 'type', 'symbol', 'usd', 'mc', 'avatar', 'img',
    'name', 'handle', 'pumpWallet', 'profileUrl', 'comment', 'ts'];
  function cardChanged(card, event) {
    const prev = card.gdhRenderedEvent;
    return prev !== event && (!prev || cardFields.some(key => prev[key] !== event[key]));
  }

  // Only accept 985's direct token buttons. Never infer a chain from a bare address.
  function tradeToken(href) {
    if (typeof href !== 'string') return null;
    const match = /^https:\/\/gmgn\.ai\/(sol|bsc|eth|base|tron|blast|monad|megaeth|hyperevm|xlayer|robinhood|arc|stable|arb|arbitrum)\/token\/([a-zA-Z0-9]+)\/?$/.exec(href);
    if (!match) return null;
    const [, slug, address] = match;
    const valid = slug === 'sol' ? /^[1-9A-HJ-NP-Za-km-z]{32,44}$/
      : slug === 'tron' ? /^T[1-9A-HJ-NP-Za-km-z]{33}$/ : /^0x[a-fA-F0-9]{40}$/;
    return valid.test(address) ? { chain: slug === 'arb' ? 'arbitrum' : slug, address } : null;
  }

  // Private extension-side ledger. IDs only correlate replays; never expose
  // the wallet, tx, message, trade size or upstream key in the rendered card.
  function tradeId(side, tx, fallback) {
    const raw = String(tx || '').trim();
    const value = raw ? 'tx:' + (/^0x/i.test(raw) ? raw.toLowerCase() : raw) : fallback;
    if (!value) return '';
    let a = 2166136261, b = 5381;
    for (let i = 0; i < value.length; ++i) {
      const c = value.charCodeAt(i);
      a = Math.imul(a ^ c, 16777619);
      b = Math.imul(b, 33) ^ c;
    }
    return (side === 'buy' ? 'b' : 's') + (a >>> 0).toString(36) + '.' + (b >>> 0).toString(36);
  }

  function trackedLogo(value) {
    if (typeof value !== 'string' || !value || value.length > 512) return '';
    try {
      const url = new URL(value, value.startsWith('/api/trade-icon?') || value.startsWith('/media-cache/')
        ? 'https://www.985monitor.xyz/' : 'https://gmgn.ai/');
      if (url.protocol !== 'https:' || url.username || url.password || url.port) return '';
      if (url.hostname === 'www.985monitor.xyz') {
        if (/^\/media-cache\/[\w-][\w.-]*$/.test(url.pathname)) return url.origin + url.pathname;
        const chain = url.searchParams.get('chain'), ca = url.searchParams.get('ca');
        return url.pathname === '/api/trade-icon' && /^[a-z0-9]{2,18}$/.test(chain || '') &&
          /^[a-zA-Z0-9]{32,64}$/.test(ca || '') ? url.origin + url.pathname + '?chain=' + chain + '&ca=' + ca : '';
      }
      if (!['gmgn.ai','img.gmgn.ai','static.gmgn.ai','image.gmgn.ai','cdn.gmgn.ai','ipfs.io','cf-ipfs.com','cdn.dexscreener.com','dd.dexscreener.com','pump.mypinata.cloud','ipfs.pump.fun'].includes(url.hostname)) return '';
      if (url.hostname === 'gmgn.ai' && !/^\/(external-res[\w-]*|defi\/images|static|images)\//.test(url.pathname)) return '';
      return url.origin + url.pathname;
    } catch { return ''; }
  }

  function monitorTrade(e) {
    if (!e || !['pump','fomo'].includes(e.source) || !['buy','sell'].includes(e.side)) return null;
    const buy = e.side === 'buy';
    const action = buy ? (e.action === 'open' ? 0 : e.action === 'add' ? 1 : 4)
      : (e.action === 'close' ? 3 : e.action === 'reduce' ? 2 : 5);
    const id = tradeId(e.side, String(e.tx || '').slice(0,180), e.key && e.source + ':' + String(e.key).slice(0,180));
    return id ? {chain:e.chain, address:e.address, symbol:e.symbol, name:e.name, at:e.at,
      logo:e.logo, mc:e.mc, fills:[[id,e.at,action]]} : null;
  }

  const trackedWindows = Object.freeze([5, 15, 30, 60, 180, 360, 720, 1440]);
  function trackedMinutes(value) {
    return trackedWindows.includes(Number(value)) ? Number(value) : 60;
  }

  // Merge an observed batch with the previous, already-sanitized index.
  // Never infer a trade from the token's mere presence in a DOM row.
  function mergeTracked(previous, batch, now, limit = 1200, minutes = 60) {
    const ttl = trackedMinutes(minutes)*60000, cutoff = now - ttl, byId = new Map();
    const fresh = at => Number.isSafeInteger(at) && at > cutoff && at <= now + 30000;
    const text = (s,n) => typeof s === 'string' && s.length <= n &&
      !/[\x00-\x1f\u202a-\u202e\u2066-\u2069<>]/.test(s) ? s.trim() : '';
    for (const item of [...previous, ...batch]) {
      if (!item || (item.until && item.until <= now) || (item.at && !fresh(item.at))) continue;
      let chain = text(item.chain,18).toLowerCase(), address = text(item.address,64);
      if (chain === 'solana') chain = 'sol';
      if (chain === 'bnb') chain = 'bsc';
      if (chain === 'ethereum') chain = 'eth';
      if (/^0x/i.test(address)) address = address.toLowerCase();
      const route = tradeToken('https://gmgn.ai/'+chain+'/token/'+address);
      if (!route || !/^[a-z0-9]+$/.test(chain) || route.address !== address) continue;
      const k = route.chain + ':' + address;
      const t = byId.get(k) || {...route, name:'', symbol:'', logo:'', at:0, mc:0, mcAt:0, until:0,
        aliases:new Set(), fills:new Map()};
      const name = text(item.name,64), symbol = text(item.symbol,32);
      // Anchor undated projections once. A settings change or redraw must not renew them.
      const at = fresh(item.at) && item.at > 0 ? item.at : item.until ? 0 : now;
      const logo = trackedLogo(item.logo);
      if (name && (!t.name || at >= t.at)) t.name = name;
      if (symbol && (!t.symbol || at >= t.at)) t.symbol = symbol;
      if (logo && (!t.logo || at >= t.at)) t.logo = logo;
      for (const term of [name,symbol,...(Array.isArray(item.aliases) ? item.aliases.slice(0,8) : [])]) {
        if (text(term,64) && t.aliases.size < 8) t.aliases.add(term.trim());
      }
      const mcAt = item.mcAt ?? at;
      if (fresh(mcAt) && mcAt > 0 && mcAt >= t.mcAt && Number.isFinite(item.mc) && item.mc > 0 && item.mc < 1e17) {
        t.mc = item.mc;
        t.mcAt = mcAt;
      }
      t.at = Math.max(t.at,at);
      t.until = Math.max(t.until, at ? at+ttl : Math.min(now+ttl,Number(item.until)||now+ttl));
      if (Array.isArray(item.fills)) {
        for (const f of item.fills) {
          if (!Array.isArray(f)) continue;
          const [id,ts,action] = f;
          if (!fresh(ts) || typeof id !== 'string' || !/^[bs][a-z0-9]{1,7}\.[a-z0-9]{1,7}$/.test(id) ||
              !(id[0] === 'b' ? [0,1,4] : [2,3,5]).includes(action)) continue;
          const old = t.fills.get(id);
          // A confirmed position upgrades a generic buy/sell, never adds a second fill.
          if (!old || (action < 4 && old[2] >= 4)) t.fills.set(id,[id,ts,action]);
        }
      }
      byId.set(k,t);
    }
    const rows = [...byId.values()].filter(t=>t.name || t.symbol).sort((a,b)=>a.at-b.at).slice(-limit);
    for (const t of rows) {
      t.aliases = [...t.aliases].filter(s=>s!==t.name && s!==t.symbol);
      t.fills = [...t.fills.values()];
      if (t.fills.length > 10000) t.fills = t.fills.sort((a,b)=>b[1]-a[1]).slice(0,10000);
      t.counts = t.fills.length ? [0,0,0,0,0,0] : [];
      t.validTo = t.fills.length ? t.until : 0;
      for (const [,ts,action] of t.fills) {
        ++t.counts[action];
        t.validTo = Math.min(t.validTo,ts+ttl);
      }
    }
    return rows;
  }

  // One whole rule wins. Do not merge a group's mute/floor back into a personal override.
  function walletRules(config) {
    const result = new Map();
    if (!config || config.enabled !== true) return result;
    const canonical = raw => {
      if (typeof raw !== 'string') return '';
      const s = raw.trim();
      return /^0x[\da-f]{40}$/i.test(s) ? s.toLowerCase() : /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s) ? s : '';
    };
    function compile(rule) {
      if (!rule || !Number.isInteger(rule.mask) || rule.mask < 0 || rule.mask > 31) return null;
      const positive = value => Number.isFinite(+value) && +value > 0 ? +value : 0;
      const r = { mask:rule.mask, chains:[] };
      for (const k of ['min','max','mcMin','mcMax','age','cool']) r[k] = positive(rule[k]);
      if ((r.max && r.min > r.max) || (r.mcMax && r.mcMin > r.mcMax)) return null;
      if (Array.isArray(rule.chains)) {
        r.chains = [...new Set(rule.chains.filter(s => typeof s === 'string' && /^[a-z0-9][a-z0-9_-]{0,19}$/i.test(s)).map(s => s.toLowerCase()))];
        if (r.chains.length > 32) return null;
      }
      if (/^#[0-9a-f]{6}$/i.test(rule.color)) r.color = rule.color;
      if (rule.pin === true) r.pin = true;
      if (['beep','bell','chime','rise','radar','alarm'].includes(rule.sound)) r.sound = rule.sound;
      return r;
    }
    for (const [maker,raw] of Object.entries(config.personal || {})) {
      const wallet = canonical(maker), rule = compile(raw);
      if (wallet && rule) result.set(wallet,rule);
    }
    for (const g of Array.isArray(config.groups) ? config.groups : []) {
      const rule = compile(g?.rule);
      if (!rule || !Array.isArray(g.members)) continue;
      for (const member of g.members) {
        const wallet = canonical(member);
        if (wallet && !result.has(wallet)) result.set(wallet,rule);
      }
    }
    return result;
  }

  return { walletRules, trackedWindows, trackedMinutes, monitorTrade, tradeId, mergeTracked, captureChannels, chainOf, allowed, typeShown, accountKey, prepareCards, cardChanged, tradeToken };
});
