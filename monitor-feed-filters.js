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

  return { captureChannels, chainOf, allowed, typeShown, accountKey, prepareCards, cardChanged, tradeToken };
});
