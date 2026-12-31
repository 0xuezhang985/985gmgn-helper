/* Shared floating-window control, kept in this existing cross-site UI bundle for updater compatibility. */
(() => {
  if (!globalThis.document || !globalThis.chrome?.storage?.local
    || !['gmgn.ai', 'debot.ai'].includes(globalThis.location?.hostname) || globalThis.GDHPanelTransparency) return;
  const keys = { similar: 'similarTokenPanelTransparency', fomo: 'fomoPanelTransparency' };
  const values = { similar: 0, fomo: 0 };
  const touched = new Set();
  const normalize = value => Number.isFinite(Number(value)) ? Math.max(0, Math.min(80, Math.round(Number(value) / 5) * 5)) : 0;
  let active = null;

  function apply(panel) {
    const value = values[panel.dataset.gdhTransparencyKind];
    const opacity = String((100 - value) / 100);
    if (panel.style.opacity !== opacity) panel.style.opacity = opacity;
    // Blurring the native page defeats the purpose of making it visible.
    const blur = value ? 'none' : '';
    if (panel.style.backdropFilter !== blur) panel.style.backdropFilter = blur;
    const button = panel.querySelector('.gdh-panel-transparency-button');
    if (button) {
      const label = `Transparency / 透明度 (${value}%)`;
      if (button.title !== label) {
        button.title = label;
        button.setAttribute('aria-label', label);
      }
    }
  }
  function sync() {
    document.querySelectorAll('[data-gdh-transparency-kind]').forEach(apply);
    if (active) {
      active.input.value = String(values[active.kind]);
      const text = `${values[active.kind]}%`;
      if (active.output.textContent !== text) active.output.textContent = text;
    }
  }
  function save() {
    if (!active?.dirty) return;
    const editor = active;
    editor.dirty = false;
    try {
      chrome.storage.local.set({ [keys[editor.kind]]: values[editor.kind] }, () => {
        const error = chrome.runtime.lastError;
        if (active === editor) editor.status.textContent = error ? 'Save failed / 保存失败' : 'Saved / 已保存';
      });
    } catch {
      if (active === editor) editor.status.textContent = 'Reload extension / 请重新加载扩展';
    }
  }
  function close(focus = false) {
    if (!active) return;
    save();
    const { button, menu } = active;
    active = null;
    menu.remove();
    button.setAttribute('aria-expanded', 'false');
    if (focus && button.isConnected) button.focus({ preventScroll: true });
  }
  function open(panel, button, kind) {
    if (active?.button === button) return close(true);
    close();
    const menu = document.createElement('div');
    menu.className = 'gdh-panel-transparency-menu';
    menu.setAttribute('role', 'dialog');
    menu.setAttribute('aria-label', 'Window transparency / 浮窗透明度');
    menu.innerHTML = '<header><b>Transparency / 透明度</b><button type="button" aria-label="Close / 关闭">×</button></header><label><span>0% → 80%</span><output>0%</output><input type="range" min="0" max="80" step="5" aria-label="Transparency / 透明度" /></label><footer><button type="button">Reset / 重置</button><small role="status"></small></footer>';
    const input = menu.querySelector('input');
    active = { panel, button, kind, menu, input, output: menu.querySelector('output'), status: menu.querySelector('[role="status"]'), dirty: false };
    input.addEventListener('input', () => {
      touched.add(kind);
      values[kind] = normalize(input.value);
      active.dirty = true;
      active.status.textContent = '';
      sync();
    });
    input.addEventListener('change', save);
    menu.querySelector('header button').addEventListener('click', () => close(true));
    menu.querySelector('footer button').addEventListener('click', () => {
      touched.add(kind); values[kind] = 0; active.dirty = true; sync(); save();
    });
    for (const name of ['pointerdown', 'click']) menu.addEventListener(name, event => event.stopPropagation());
    // Outside the faded/clipped panel: the slider remains opaque and usable even at 80%.
    document.body.append(menu);
    button.setAttribute('aria-expanded', 'true');
    sync();
    const rect = button.getBoundingClientRect();
    menu.style.left = `${Math.max(8, Math.min(innerWidth - menu.offsetWidth - 8, rect.right - menu.offsetWidth))}px`;
    menu.style.top = `${rect.bottom + menu.offsetHeight + 14 <= innerHeight ? rect.bottom + 6 : Math.max(8, rect.top - menu.offsetHeight - 6)}px`;
    input.focus({ preventScroll: true });
  }
  function attach(panel, header, kind, before = header.lastElementChild) {
    if (!keys[kind] || panel.dataset.gdhTransparencyKind) return;
    if (!document.getElementById('gdh-panel-transparency-style')) {
      const style = document.createElement('style');
      style.id = 'gdh-panel-transparency-style';
      style.textContent = `.gdh-panel-transparency-button{flex:0 0 24px;width:24px;height:24px;padding:0;border:0;border-radius:4px;background:transparent;color:inherit;font:17px/24px sans-serif;cursor:pointer}.gdh-panel-transparency-button:hover,.gdh-panel-transparency-button[aria-expanded=true]{background:#b9c5db22;color:#f5b83d}.gdh-panel-transparency-menu{position:fixed;z-index:2147483646;box-sizing:border-box;width:236px;max-width:calc(100vw - 16px);padding:10px;background:#171b22;color:#e5e9f1;border:1px solid #526075;border-radius:8px;box-shadow:0 6px 20px #0008;font:12px/1.4 system-ui,sans-serif}.gdh-panel-transparency-menu header,.gdh-panel-transparency-menu footer{display:flex;align-items:center;justify-content:space-between;gap:8px}.gdh-panel-transparency-menu button{background:transparent;color:inherit;border:1px solid #526075;border-radius:4px;padding:2px 6px;font:inherit;cursor:pointer}.gdh-panel-transparency-menu label{display:grid;grid-template-columns:1fr auto;gap:6px;margin:10px 0}.gdh-panel-transparency-menu input{grid-column:1/-1;width:100%;margin:0;accent-color:#f5b83d;cursor:pointer}.gdh-panel-transparency-menu small{color:#9faabd;font-size:10px}.gdh-panel-transparency-menu :focus-visible,.gdh-panel-transparency-button:focus-visible{outline:2px solid #f5b83d;outline-offset:2px}`;
      document.documentElement.append(style);
    }
    panel.dataset.gdhTransparencyKind = kind;
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'gdh-panel-transparency-button';
    button.textContent = '◐';
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-expanded', 'false');
    button.addEventListener('pointerdown', event => event.stopPropagation());
    button.addEventListener('click', event => { event.preventDefault(); event.stopPropagation(); open(panel, button, kind); });
    header.insertBefore(button, before);
    apply(panel);
  }
  globalThis.GDHPanelTransparency = { attach, detach: panel => { if (active?.panel === panel) close(); } };
  document.addEventListener('pointerdown', event => {
    if (active && !active.menu.contains(event.target) && !active.button.contains(event.target)) close();
  }, true);
  document.addEventListener('keydown', event => {
    if (active && event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(true); }
  }, true);
  window.addEventListener('resize', () => close());
  window.addEventListener('scroll', () => close(), true);
  chrome.storage.local.get({ similarTokenPanelTransparency: 0, fomoPanelTransparency: 0 }, stored => {
    for (const [kind, key] of Object.entries(keys)) if (!touched.has(kind)) values[kind] = normalize(stored[key]);
    sync();
  });
  chrome.storage.onChanged?.addListener((changes, area) => {
    if (area !== 'local') return;
    let changed = false;
    for (const [kind, key] of Object.entries(keys)) {
      if (!changes[key] || (active?.kind === kind && active.dirty)) continue;
      touched.add(kind);
      values[kind] = normalize(changes[key].newValue);
      changed = true;
    }
    if (changed) sync();
  });
})();

/* Persistent, local-only priority alerts. No network requests or native row mutation. */
(() => {
  'use strict';
  const PREFIX = 'gdhPriorityPushV1:';
  const sites = new Set(['gmgn.ai', 'debot.ai']);
  const clean = (value, max) => String(value || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
  const siteOf = (url) => {
    try { const u = new URL(url); return u.protocol === 'https:' && sites.has(u.hostname) ? u.hostname : ''; }
    catch { return ''; }
  };
  const imageUrl = (value, site) => {
    if (!value) return '';
    try { const u = new URL(String(value).slice(0, 1000), `https://${site}`); return u.protocol === 'https:' && !u.username && !u.password ? u.href : ''; }
    catch { return ''; }
  };
  const visualData = (value, site) => {
    if (!value || typeof value !== 'object') return null;
    const v = {};
    for (const key of ['name', 'symbol', 'action', 'amount', 'mc']) v[key] = clean(value[key], 64);
    v.chain = /^[a-z][a-z0-9]{1,23}$/.test(value.chain) ? value.chain : '';
    v.side = ['buy', 'sell'].includes(value.side) ? value.side : '';
    v.source = ['fomo', 'pump'].includes(value.source) ? value.source : '';
    for (const key of ['avatar', 'tokenImage', 'amountImage']) v[key] = imageUrl(value[key], site);
    v.color = /^(?:#[a-f0-9]{3,8}|rgba?\([\d.,%\s]+\))$/i.test(value.color) ? value.color : '';
    v.ts = Number.isFinite(Number(value.ts)) && Number(value.ts) > 0 && Number(value.ts) <= 8.64e15 ? Number(value.ts) : 0;
    return v;
  };
  // Persist explicit strategy evidence instead of presenting the last buyer as the whole signal.
  const matchData = value => {
    if (!value || typeof value !== 'object') return null;
    const kinds = [...new Set((Array.isArray(value.kinds) ? value.kinds : []).filter(k => ['group', 'amount', 'window', 'single'].includes(k)))];
    if (!kinds.length) return null;
    const out = { kinds, strategyName: clean(value.strategyName, 40), symbol: clean(value.symbol, 64),
      chain: /^[a-z][a-z0-9_-]{0,23}$/.test(value.chain) ? value.chain : '',
      participants: (Array.isArray(value.participants) ? value.participants : []).slice(0, 20).map(n => clean(n, 64)).filter(Boolean),
      partialUsd: value.partialUsd === true };
    for (const [key, max] of [['buyers', 10000], ['required', 10000], ['selected', 20], ['windowSeconds', 3600]]) {
      if (Number.isInteger(value[key]) && value[key] >= 0 && value[key] <= max) out[key] = value[key];
    }
    for (const key of ['totalUsd', 'triggerUsd', 'thresholdUsd']) {
      if (Number.isFinite(value[key]) && value[key] >= 0) out[key] = value[key];
    }
    return out;
  };

  if (typeof document === 'undefined') {
    // A single worker queue makes add/dismiss atomic across tabs. A dismissed event
    // keeps a small tombstone, so later scans cannot resurrect it.
    let queue = Promise.resolve();
    async function siteRecords(prefix) {
      const local = chrome.storage.local;
      // getKeys avoids deserializing the rest of the extension (large market caches).
      if (typeof local.getKeys !== 'function') return local.get(null);
      const keys = (await local.getKeys()).filter(key => key.startsWith(prefix));
      return keys.length ? local.get(keys) : {};
    }
    chrome.runtime.onMessage.addListener((message, sender, respond) => {
      if (!['priority-push-list', 'priority-push-add', 'priority-push-dismiss', 'priority-push-clear'].includes(message?.type)) return;
      const site = sender.id === chrome.runtime.id && siteOf(sender.url);
      if (!site) { respond({ ok: false, error: '无效的提醒来源' }); return; }
      const operation = queue.then(async () => {
        const prefix = `${PREFIX}${site}:`;
        if (message.type === 'priority-push-clear') {
          // Same serialized queue as add/dismiss. Keep tombstones, never delete settings
          // or clear a new event queued after this operation.
          const stored = await siteRecords(prefix);
          const values = {}, ids = [];
          for (const [key, value] of Object.entries(stored)) {
            if (!key.startsWith(prefix) || !value || value.dismissed) continue;
            const id = key.slice(prefix.length);
            values[key] = { id, dismissed: true }; ids.push(id);
          }
          if (ids.length) await chrome.storage.local.set(values);
          return { ok: true, ids };
        }
        if (message.type === 'priority-push-list') {
          const stored = await siteRecords(prefix);
          return { ok: true, records: Object.entries(stored)
            .filter(([key, value]) => key.startsWith(prefix) && value && !value.dismissed)
            .map(([, value]) => value) };
        }
        const id = clean(message.id, 500);
        if (!id || id !== message.id) throw new Error('无效的推送标识');
        const key = prefix + id;
        const old = (await chrome.storage.local.get(key))[key];
        if (message.type === 'priority-push-dismiss') {
          await chrome.storage.local.set({ [key]: { id, dismissed: true } });
          return { ok: true };
        }
        if (old) return { ok: true, record: old };
        // Before v128 wallet pins did not distinguish legs. Honor old records and
        // tombstones after upgrade, without scanning unrelated settings.
        const leg = id.lastIndexOf('|leg:');
        if (leg > 0 && id.includes('|tx:')) {
          const legacyKey = prefix + id.slice(0, leg);
          const legacy = (await chrome.storage.local.get(legacyKey))[legacyKey];
          if (legacy) return { ok: true, record: legacy };
        }
        const data = message.record || {};
        const href = new URL(String(data.href || ''), `https://${site}`);
        if (href.origin !== `https://${site}` || !href.pathname.includes('/token/')) throw new Error('无效的代币链接');
        const wallet = clean(data.wallet, 64);
        if (!/^(?:0x[a-fA-F0-9]{40}|[1-9A-HJ-NP-Za-km-z]{32,44})$/.test(wallet)
          && !(wallet === '' && data.strategy === true && data.strategyGlobal === true)) throw new Error('无效的钱包地址');
        const record = { id, wallet, strategy: data.strategy === true, href: href.pathname + href.search, name: clean(data.name, 64),
          detail: clean(data.detail, 500), at: Date.now() };
        const visual = visualData(data.visual, site);
        if (visual) record.visual = visual;
        if (record.strategy && /^[a-zA-Z0-9_-]{1,64}$/.test(String(data.strategyGroup || ''))) record.strategyGroup = data.strategyGroup;
        if (record.strategy && data.strategyGlobal === true) record.strategyGlobal = true;
        const match = record.strategy && matchData(data.strategyMatch);
        if (match) record.strategyMatch = match;
        await chrome.storage.local.set({ [key]: record });
        return { ok: true, record };
      });
      // A tab can disappear after its write. Its response channel must never
      // reject the next tab's operation or prevent it from running.
      queue = operation.catch(() => {});
      operation.then(respond, (error) => respond({ ok: false, error: String(error?.message || error) }))
        .catch(() => {}); // Receiver already disconnected.
      return true;
    });
    return;
  }

  if (!sites.has(location.hostname) || globalThis.GdhPriorityPush) return;
  const usd = value => {
    const n = Number(value);
    if (!(n > 0) || !Number.isFinite(n)) return '';
    for (const [unit, suffix] of [[1e9, 'B'], [1e6, 'M'], [1e3, 'K']]) if (n >= unit) return `$${+(n / unit).toFixed(2)}${suffix}`;
    return `$${+n.toFixed(2)}`;
  };
  function describe(row) {
    const d = row.dataset, own = d.gdhStrategyWallet !== undefined;
    const prefix = own ? 'gdhStrategy' : location.hostname === 'debot.ai' ? 'gdhDebotTrack' : 'gdhTrack';
    const get = key => d[prefix + key];
    const who = row.querySelector('[data-testid="follow-tracking-row-maker"], .gdh-fomofeed__twho, .gdh-fomofeed__r1, .gdh-debot-feed__who, .gdh-debot-sidefeed__who')
      || row.querySelector('a[href*="/address/"]')?.parentElement;
    const token = row.querySelector('[data-testid="follow-tracking-row-symbol"], .gdh-fomofeed__tsym, .gdh-fomofeed__r2, .gdh-debot-feed__token, .gdh-debot-sidefeed__token')
      || row.querySelector('a[href*="/token/"]');
    const amount = row.querySelector('[data-testid="follow-tracking-row-amount"], .gdh-fomofeed__tamt, .gdh-fomofeed__usd, .gdh-debot-feed__amount, .gdh-debot-sidefeed__amount');
    const name = who?.querySelector('a[href*="/address/"], .gdh-fomofeed__name, .gdh-debot-feed__name, .gdh-debot-sidefeed__name');
    const stripe = row.querySelector('.gdh-fomofeed__stripe, .gdh-debot-feed__stripe, .gdh-debot-sidefeed__stripe, :scope > span[style*="background"]');
    let ts = Number(get('Ts')) || 0; if (ts && ts < 1e11) ts *= 1000;
    return visualData({ name: get('Nick') || name?.textContent, symbol: get('Symbol'), chain: get('Chain'), side: get('Side'), ts,
      action: row.querySelector('[data-testid="follow-tracking-row-side"], .gdh-fomofeed__tag, .gdh-debot-feed__action')?.textContent,
      amount: amount?.textContent || usd(get('Usd')), amountImage: amount?.querySelector('img')?.getAttribute('src'),
      mc: usd(get('Mc')) || row.querySelector('.gdh-fomofeed__mc, .gdh-fomofeed__tmc, .gdh-debot-feed__mc, .gdh-debot-sidefeed__mc')?.textContent?.replace(/^MC:\s*/i, ''),
      avatar: who?.querySelector('img')?.getAttribute('src'), tokenImage: token?.querySelector('img')?.getAttribute('src'),
      source: d.gdhFeedSource || (row.matches('[data-gdh-debot-fomo-key]') ? 'fomo' : ''), color: stripe?.style.backgroundColor,
    }, location.hostname);
  }
  function renderCard(link, record, language = 'en') {
    const v = visualData(record.visual, location.hostname) || {};
    const cell = (cls, value = '', tag = 'span') => { const e = document.createElement(tag); e.className = `gdh-priority-${cls}`; e.textContent = value; return e; };
    const image = (src, cls, fallback = '') => {
      const wrap = cell(cls, fallback);
      if (src) {
        const img = document.createElement('img'); img.src = src; img.alt = ''; img.loading = 'lazy'; img.referrerPolicy = 'no-referrer';
        img.addEventListener('error', () => { img.remove(); wrap.textContent = fallback; }, { once: true });
        wrap.replaceChildren(img);
      }
      return wrap;
    };
    if (record.strategy) {
      const m = matchData(record.strategyMatch), t = (en, zh) => language === 'zh' ? zh : en;
      const group = m?.kinds.includes('group'), window = m?.kinds.includes('window');
      const cluster = group || (window && m.buyers >= 2);
      link.className = `gdh-priority-card is-strategy${cluster ? ' is-cluster' : ''}`;
      link.dataset.strategyKind = group ? 'group' : window ? 'window' : m?.kinds[0] || 'legacy';
      const heading = cell('signal-head');
      heading.append(cell('signal-type', group ? t('GROUP BUY', '共同买入') : window ? t('WINDOW BUY', '窗口聚合买入') : m ? t('LARGE BUY', '大额买入') : t('STRATEGY', '策略提醒')));
      if (m?.kinds.includes('amount') && group) heading.append(cell('signal-extra', t('+ Large buy', '+ 大额条件')));
      const at = record.at || v.ts, age = Math.max(0, Math.floor((Date.now() - at) / 1000));
      const time = cell('time', age < 60 ? `${age}s` : age < 3600 ? `${Math.floor(age / 60)}m` : `${Math.floor(age / 3600)}h`, 'time');
      time.dateTime = new Date(at).toISOString(); time.title = new Date(at).toLocaleString(); heading.append(time);
      const title = cell('signal-title');
      if (v.tokenImage) title.append(image(v.tokenImage, 'avatar'));
      const ca = record.href.split('?')[0].split('/').pop() || '';
      title.append(cell('symbol', m?.symbol || v.symbol || `${ca.slice(0, 6)}…${ca.slice(-4)}`, 'b'));
      if (m?.chain || v.chain) title.append(cell('signal-chain', (m?.chain || v.chain).toUpperCase()));
      const strategy = cell('signal-strategy', m?.strategyName || (record.strategyGlobal ? t('Global rule', '全局策略') : record.name));
      const facts = cell('signal-facts');
      if (m && (group || window)) {
        const buyers = cell('signal-buyers', t(`${m.buyers ?? '—'} buyers`, `${m.buyers ?? '—'} 位买家`), 'b');
        buyers.title = t('Distinct wallets / verified accounts', '按不同钱包 / 已核实账号去重'); facts.append(buyers);
        if (m.windowSeconds) facts.append(cell('signal-window', t(`within ${m.windowSeconds}s`, `${m.windowSeconds} 秒内`)));
        if (m.required > 0) facts.append(cell('signal-threshold', group && m.selected ? t(`Required ${m.required} of ${m.selected}`, `门槛 ${m.required} / ${m.selected} 人`) : t(`Required ≥ ${m.required}`, `门槛 ≥ ${m.required} 人`)));
        if (window && m.totalUsd > 0) facts.append(cell('signal-amount', t(`${m.partialUsd ? 'Known' : 'Total'} ${usd(m.totalUsd)}`, `${m.partialUsd ? '已知金额' : '累计'} ${usd(m.totalUsd)}`)));
      if (group && m.kinds.includes('amount')) facts.append(cell('signal-amount', t(`Large buy ${usd(m.triggerUsd)} > ${usd(m.thresholdUsd)}`, `大额 ${usd(m.triggerUsd)} > ${usd(m.thresholdUsd)}`)));
      } else if (m) {
        facts.append(cell('signal-amount', usd(m.triggerUsd || m.totalUsd) || v.amount || '—'));
        if (m.thresholdUsd > 0) facts.append(cell('signal-threshold', t(`Threshold > ${usd(m.thresholdUsd)}`, `门槛 > ${usd(m.thresholdUsd)}`)));
      }
      link.append(heading, title, strategy, facts);
      if (m?.participants.length) {
        const people = cell('signal-people');
        for (const name of m.participants) people.append(cell('signal-person', name));
        if (m.buyers > m.participants.length) people.append(cell('signal-person', `+${m.buyers - m.participants.length}`));
        link.append(people);
      }
      if (!m) link.append(cell('detail', record.detail));
      return;
    }
    link.className = `gdh-priority-card${v.side ? ` is-${v.side}` : ''}`;
    if (v.color) link.style.setProperty('--gdh-priority-chain', v.color);
    const name = (record.strategy ? v.name || record.name : record.name || v.name) || record.wallet;
    const who = cell('who'); who.append(image(v.avatar, 'avatar', name.slice(0, 1)), cell('name', name, 'b'));
    if (v.source) who.append(cell('source', v.source === 'pump' ? 'Pump' : 'fomo'));
    const action = cell('action', v.action || ({ buy: '买入', sell: '卖出' }[v.side] || ''));
    who.append(action);
    const at = v.ts || record.at, seconds = Math.max(0, Math.floor((Date.now() - at) / 1000));
    const time = cell('time', seconds < 60 ? `${seconds}s` : seconds < 3600 ? `${Math.floor(seconds / 60)}m` : seconds < 86400 ? `${Math.floor(seconds / 3600)}h` : `${Math.floor(seconds / 86400)}d`, 'time');
    time.dateTime = new Date(at).toISOString(); time.title = new Date(at).toLocaleString('zh-CN');
    const amount = cell('amount'); if (v.amountImage) amount.append(image(v.amountImage, 'quote')); amount.append(document.createTextNode(v.amount || '—'));
    const token = cell('token');
    if (v.tokenImage) token.append(image(v.tokenImage, 'avatar'));
    const ca = record.href.split('?')[0].split('/').pop() || '';
    token.append(cell('symbol', v.symbol || `${ca.slice(0, 6)}…${ca.slice(-4)}`));
    const mc = cell('mc', v.mc || '—'); mc.title = '市值';
    link.append(time, who, amount, token, mc);
    if (record.strategy || !record.visual) {
      const detail = cell('detail', record.strategy ? `${record.name} · ${record.detail}` : record.detail);
      link.append(detail);
    }
  }
  globalThis.GdhPriorityPush = {
    create(navigate, options = {}) {
      const records = new Map();
      const sent = new Set();
      const pending = new Set();
      const failedCaptures = new Map();
      const failedDismissals = new Map();
      let failedClear = null;
      const runtimeId = chrome.runtime?.id;
      let stale = false;
      const disconnected = cause => /receiving end does not exist|could not establish connection|message (?:port|channel) closed|port (?:is )?disconnected|后台未响应/i.test(cause?.message || '');
      const failure = (action, cause) => {
        const message = String(cause?.message || '');
        if (/NO_SPACE|disk full|no space left|磁盘空间/i.test(message)) return action + '：请释放系统盘空间后重试';
        if (/quota|QUOTA_BYTES|配额/i.test(message)) return action + '：扩展存储配额不足';
        if (disconnected(cause)) return action + '：后台暂未连接';
        return action + '，请重试';
      };
      let root = null, box = null, wallets = new Map(), dirty = true, page = 0, walletKey = '', strategyError = '', offsetTop = '0px';
      const strategies = globalThis.GdhBuyStrategies?.create();
      const strategyPending = new Map();
      let strategyActive = false;
      let globalActive = false;
      let strategyGroups = new Set();
      let clearing = null, view = {}, viewKey = '', minute = 0, language = 'en';
      function expired(cause) {
        if (!stale && (/context invalidated/i.test(cause?.message || '') || (runtimeId && !chrome.runtime?.id))) {
          stale = true; dirty = true;
          strategyPending.clear();
        }
        return stale;
      }
      Promise.resolve().then(() => chrome.storage.local.get({ priorityStrategyLanguageV1: 'en' })).then(saved => {
        language = saved.priorityStrategyLanguageV1 === 'zh' ? 'zh' : 'en'; dirty = true; render();
      }).catch(() => {});
      const request = async (type, extra = {}) => {
        // Adds are idempotent by event ID; never replay a clear across newer trades.
        const delays = type === 'priority-push-clear' ? [] : [250, 800];
        for (let attempt = 0; ; attempt++) {
          if (expired()) throw Error('Extension context invalidated');
          if (type === 'priority-push-add' && sent.has(extra.id)) return { ok: true };
          if (type === 'priority-push-add' && (clearing?.has(extra.id) || failedClear?.queued?.has(extra.id))) throw Error('清除中');
          let result;
          try {
            result = await chrome.runtime.sendMessage({ type, ...extra });
            if (typeof result?.ok !== 'boolean') throw Error('后台未响应');
          } catch (cause) {
            if (type === 'priority-push-add' && sent.has(extra.id)) return { ok: true };
            if (expired(cause) || !disconnected(cause) || attempt >= delays.length) throw cause;
            await new Promise(resolve => setTimeout(resolve, delays[attempt]));
            continue;
          }
          if (!result.ok) throw Error(result.error || '本地操作失败');
          return result;
        }
      };
      function cancelQueued(ids) {
        // These captures predate the user's clear. Never cancel newer arrivals.
        for (const id of ids) { sent.add(id); failedCaptures.delete(id); }
      }
      const remember = (record) => {
        if (!record?.id) return;
        failedCaptures.delete(record.id);
        sent.add(record.id);
        if (record.dismissed) {
          records.delete(record.id);
          failedDismissals.delete(record.id);
          if (failedClear?.ids.delete(record.id) && !failedClear.ids.size) {
            if (failedClear.queued) cancelQueued(failedClear.queued);
            failedClear = null;
          }
        } else records.set(record.id, record);
        dirty = true;
      };
      let readFailed = '', retrying = false;
      async function loadRecords() {
        try {
          const { records: list } = await request('priority-push-list');
          for (const record of list || []) if (!sent.has(record.id)) remember(record);
          readFailed = '';
        } catch (cause) {
          readFailed = failure('读取本地提醒失败', cause);
        } finally { dirty = true; render(); }
      }
      let ready = loadRecords();

      function render() {
        if (!root?.isConnected) { box?.remove(); box = null; return; }
        if (!dirty && (!box || box.isConnected)) return;
        const active = [...records.values()].filter((record) => record.strategy ? (record.strategyGlobal ? globalActive : strategyGroups.has(record.strategyGroup || 'legacy')) : wallets.get(record.wallet)?.persistentPin === true)
          .sort((a, b) => b.at - a.at || a.id.localeCompare(b.id));
        const error = failedClear?.reason || failedDismissals.values().next().value || strategyError;
        if (!active.length && ((!stale && !error && !failedCaptures.size && !readFailed) || (!walletKey && !strategyActive))) { box?.remove(); box = null; dirty = false; return; }
        if (!box?.isConnected) {
          box = document.createElement('section');
          box.className = 'gdh-priority-push';
          box.style.top = offsetTop;
          box.setAttribute('aria-label', '重点提醒');
          root.appendChild(box);
          dirty = true;
        }
        if (!dirty) return;
        dirty = false;
        box.classList.toggle('is-table', view.table === true);
        for (const key of ['--gdh-feed-table-columns', '--gdh-feed-table-left', '--gdh-feed-table-right']) {
          const value = view.columns?.[key] || '';
          if (box.style.getPropertyValue(key) !== value) box.style.setProperty(key, value);
        }
        const lastPage = Math.max(0, Math.ceil(active.length / 20) - 1);
        page = Math.min(page, lastPage);
        const header = document.createElement('header');
        const title = document.createElement('strong');
        title.textContent = stale ? '本页重点提醒已暂停' : error || readFailed ||
          failedCaptures.values().next().value?.reason || `重点提醒 · ${active.length} 条`;
        header.appendChild(title);
        if (stale) {
          const refresh = document.createElement('button');
          refresh.type = 'button'; refresh.textContent = '刷新本页';
          refresh.title = '扩展已重载，请先确认没有待处理交易或需要保留的输入';
          refresh.addEventListener('click', event => {
            event.preventDefault(); event.stopPropagation();
            if (event.isTrusted && window.confirm('扩展已重载，本页重点提醒已暂停。刷新会丢失未保存的输入和未写入的提醒。请确认没有待处理交易，刷新本页？')) location.reload();
          });
          header.appendChild(refresh);
        } else if (readFailed || failedCaptures.size) {
          const retry = document.createElement('button');
          retry.type = 'button'; retry.className = 'gdh-priority-retry'; retry.textContent = '重试';
          retry.disabled = retrying || clearing;
          retry.addEventListener('click', async event => {
            event.preventDefault(); event.stopPropagation();
            if (retrying || clearing) return;
            retrying = true; retry.disabled = true;
            try {
              if (readFailed) await (ready = loadRecords());
              for (const [id, { record, alert }] of [...failedCaptures]) {
                if (!failedCaptures.has(id)) continue;
                if (!await api.capture(id, record, alert)) break; // Do not flood a failing storage backend.
              }
            } finally { retrying = false; dirty = true; render(); }
          });
          header.appendChild(retry);
        }
        const hint = document.createElement('small');
        hint.textContent = '点 × 关闭';
        if (!stale && active.length && !failedCaptures.size && !readFailed && !error) header.appendChild(hint);
        const clear = document.createElement('button'); clear.type = 'button';
        clear.className = 'gdh-priority-clear'; clear.textContent = clearing ? '清除中…' : '全部清除';
        clear.title = '清除本站已保存的重点提醒和本页待重试提醒，不删除人物或策略；新提醒仍会出现';
        clear.disabled = clearing || retrying || !records.size;
        clear.addEventListener('click', async (event) => {
          event.preventDefault(); event.stopPropagation(); if (clearing || retrying) return;
          clearing = new Set([...pending, ...failedCaptures.keys()]); dirty = true; render();
          const prior = new Set(records.keys());
          try {
            await ready;
            const result = await request('priority-push-clear');
            for (const id of result.ids || []) remember({ id, dismissed: true });
            cancelQueued(clearing);
            failedClear = null; page = 0;
          } catch (cause) {
            // onChanged may arrive on either side of a dropped reply. Track only
            // the original IDs; another clear would also dismiss new alerts.
            for (const id of prior) if (!records.has(id)) prior.delete(id);
            if (prior.size) failedClear = { ids: prior, queued: disconnected(cause) ? clearing : null, reason: failure('全部清除未保存', cause) };
            else if (disconnected(cause)) cancelQueued(clearing);
          }
          finally { clearing = null; dirty = true; render(); }
        });
        if (!stale && records.size) header.appendChild(clear);
        if (lastPage) {
          for (const [label, step] of [['上一页', -1], ['下一页', 1]]) {
            const button = document.createElement('button');
            button.type = 'button'; button.textContent = label;
            button.disabled = step < 0 ? page === 0 : page === lastPage;
            button.addEventListener('click', () => { page += step; dirty = true; render(); });
            header.appendChild(button);
          }
        }
        const list = document.createElement('div');
        list.className = 'gdh-priority-push__list';
        for (const record of active.slice(page * 20, page * 20 + 20)) {
          const row = document.createElement('article');
          row.dataset.priorityId = record.id;
          const link = document.createElement('a');
          link.href = record.href;
          renderCard(link, record, language);
          link.addEventListener('click', (event) => {
            if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
            event.preventDefault(); event.stopPropagation(); navigate(record.href);
          });
          const close = document.createElement('button'); close.type = 'button'; close.textContent = '×';
          close.disabled = stale;
          close.title = '关闭这条重点提醒'; close.setAttribute('aria-label', `关闭 ${record.name || '钱包'} 的重点提醒`);
          close.addEventListener('click', async (event) => {
            event.preventDefault(); event.stopPropagation(); close.disabled = true;
            try {
              await request('priority-push-dismiss', { id: record.id });
              remember({ id: record.id, dismissed: true });
            } catch (cause) {
              if (records.has(record.id)) failedDismissals.set(record.id, failure('关闭未保存', cause));
            }
            dirty = true; render();
          });
          row.append(link, close); list.appendChild(row);
        }
        const previousList = box.querySelector('.gdh-priority-push__list');
        const previousTop = previousList?.scrollTop || 0;
        const samePage = previousList?.dataset.page === String(page);
        list.dataset.page = String(page);
        box.replaceChildren(header, list);
        if (samePage && previousTop) list.scrollTop = previousTop;
      }

      chrome.storage.onChanged.addListener((changes, area) => {
        if (area !== 'local') return;
        if (changes.priorityStrategyLanguageV1) {
          language = changes.priorityStrategyLanguageV1.newValue === 'zh' ? 'zh' : 'en'; dirty = true;
        }
        const prefix = `${PREFIX}${location.hostname}:`;
        let changed = false;
        for (const [key, change] of Object.entries(changes)) {
          if (!key.startsWith(prefix)) continue;
          remember(change.newValue || { id: key.slice(prefix.length), dismissed: true }); changed = true;
        }
        if (changed || changes.priorityStrategyLanguageV1) render();
      });

      const api = {
        setContext(panel, top, map, strategyConfig) {
          expired();
          const nextView = options.view?.() || {}, nextViewKey = JSON.stringify(nextView);
          const nextMinute = Math.floor(Date.now() / 60000);
          if (nextViewKey !== viewKey || nextMinute !== minute) dirty = true;
          view = nextView; viewKey = nextViewKey; minute = nextMinute;
          const nextStrategyActive = globalThis.GdhBuyStrategies?.enabled(strategyConfig) === true;
          globalActive = globalThis.GdhBuyStrategies?.normalizeGlobal(strategyConfig?.global).enabled === true;
          if (strategies?.configure(strategyConfig)) {
            for (const [key, alert] of strategyPending) if (!strategies.current(alert)) strategyPending.delete(key);
            for (const [id, entry] of failedCaptures) if (entry.alert && !strategies.current(entry.alert)) failedCaptures.delete(id);
            dirty = true;
          }
          strategyGroups = new Set((globalThis.GdhBuyStrategies?.normalizeGroups(strategyConfig).groups || [])
            .filter(g => g.enabled && (g.conditions.group.enabled || g.conditions.amount.enabled)).map(g => g.id));
          strategyActive = nextStrategyActive;
          const nextKey = [...map].filter(([, meta]) => meta.persistentPin === true).map(([address]) => address).sort().join('|');
          if (root !== panel || walletKey !== nextKey) dirty = true;
          if (root !== panel) { box?.remove(); box = null; }
          root = panel; wallets = map; walletKey = nextKey;
          offsetTop = `${Math.max(0, Math.round(top || 0))}px`;
          render();
          if (box && box.style.top !== offsetTop) box.style.top = offsetTop;
        },
        async capture(id, record, alert) {
          if (expired()) { render(); return false; }
          if (!id || pending.has(id)) return false;
          if (sent.has(id)) return true;
          pending.add(id);
          try {
            await ready;
            if (sent.has(id)) return true;
            const result = await request('priority-push-add', { id, record });
            // A later onChanged dismissal may have arrived while the add reply was in flight.
            if (!sent.has(result.record?.id)) remember(result.record);
            sent.add(id); failedCaptures.delete(id); dirty = true; render(); return true;
          } catch (cause) {
            if (sent.has(id)) return true;
            // Keep failures attached to the event. A late onChanged removes only that error.
            if (!expired(cause) && (!alert || strategies.current(alert))) {
              failedCaptures.set(id, { record, alert, reason: failure('本地保存失败', cause) });
            }
            dirty = true; render(); return false;
          }
          finally { pending.delete(id); }
        },
        scanBuys(rows) {
          if (expired() || !strategyActive || !root?.isConnected || !strategies) return;
          const events = rows.map(row => {
            const event = globalThis.GdhBuyStrategies.fromRow(row, location.hostname);
            return event && { ...event, visual: describe(row) };
          }).filter(Boolean);
          for (const alert of strategies.ingest(events)) if (!strategyPending.has(alert.key)) strategyPending.set(alert.key, alert);
          for (const alert of strategyPending.values()) {
            if (alert.sending) continue;
            alert.sending = true;
            (async () => {
              const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(alert.key));
              if (!strategyActive || strategyPending.get(alert.key) !== alert) return;
              const id = 'buy-strategy:' + [...new Uint8Array(digest)].map(n=>n.toString(16).padStart(2,'0')).join('');
              strategyError = '';
              await api.capture(id, alert.record, alert);
              if (strategyPending.get(alert.key) === alert) strategyPending.delete(alert.key);
            })().catch(() => { strategyError = '策略提醒保存失败，请重试'; dirty = true; render(); })
              .finally(() => { alert.sending = false; });
          }
        },
      };
      return api;
    },
    describe,
    snapshot(row) {
      const copy = row.cloneNode(true);
      copy.querySelectorAll('button, .gdh-color-button, .gdh-debot-special-swatch').forEach((node) => node.remove());
      const walker = document.createTreeWalker(copy, NodeFilter.SHOW_TEXT);
      const parts = [];
      while (walker.nextNode()) parts.push(walker.currentNode.textContent);
      return clean(parts.join(' ').replace(/\s+/g, ' '), 500);
    },
  };
  const style = document.createElement('style');
  style.textContent = `
    .gdh-priority-push{position:absolute;z-index:98;left:0;right:0;max-height:48%;display:flex;flex-direction:column;background:rgb(var(--color-bg,18 18 18));color:rgb(var(--color-text-100,245 245 245));border:1px solid rgb(var(--color-line-100,36 36 36));border-radius:4px;box-shadow:0 4px 12px #0003;font-family:inherit;font-size:13px;line-height:18px;overflow:hidden}
    .gdh-priority-push>header{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;padding:5px 8px;border-bottom:1px solid rgb(var(--color-line-100,36 36 36));flex-shrink:0}
    .gdh-priority-push>header strong{flex:1;min-width:0}.gdh-priority-push small,.gdh-priority-push time{color:rgb(var(--color-text-300,128 128 128));font-size:11px}
    .gdh-priority-retry{cursor:pointer;color:#f5b83d;background:transparent;border:1px solid currentColor;border-radius:4px;padding:1px 6px;font:inherit}
    .gdh-priority-push__list{overflow:auto;overscroll-behavior:contain;min-height:0}
    .gdh-priority-push article{position:relative;background:rgba(250,204,21,.18);border-bottom:1px solid rgb(var(--color-line-100,36 36 36))}
    .gdh-priority-push a.gdh-priority-card{position:relative;display:grid;grid-template-columns:auto minmax(0,1fr) auto;grid-template-areas:'who who time' 'amount token mc';align-items:center;gap:4px 6px;box-sizing:border-box;min-height:64.5px;padding:10px 28px 10px 12px;color:inherit;text-decoration:none;font-size:13px;line-height:18px}
    .gdh-priority-card::before{content:'';position:absolute;left:0;top:0;bottom:0;width:5px;background:var(--gdh-priority-chain,transparent);pointer-events:none}
    .gdh-priority-who{grid-area:who;display:flex;align-items:center;gap:4px;min-width:0}
    .gdh-priority-name,.gdh-priority-symbol{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:500}
    .gdh-priority-action{flex:none;font-size:12px}
    .gdh-priority-time{grid-area:time;white-space:nowrap}.gdh-priority-amount{grid-area:amount;display:flex;align-items:center;gap:2px;font-size:14px;white-space:nowrap}
    .gdh-priority-token{grid-area:token;display:flex;align-items:center;gap:4px;min-width:0}.gdh-priority-mc{grid-area:mc;white-space:nowrap;text-align:right}
    .gdh-priority-push:not(.is-table) .gdh-priority-mc::before{content:'MC:';color:rgb(var(--color-text-300,128 128 128))}
    .gdh-priority-avatar{display:inline-flex;align-items:center;justify-content:center;flex:none;width:16px;height:16px;border-radius:50%;overflow:hidden;font-size:10px;background:rgb(var(--color-card-100,23 23 23))}
    .gdh-priority-avatar img,.gdh-priority-quote img{width:100%;height:100%;object-fit:cover;display:block}.gdh-priority-quote{width:12px;height:12px;flex:none}
    .gdh-priority-source{font-size:9px;line-height:12px;border:1px solid currentColor;border-radius:2px;padding:0 2px;color:rgb(var(--color-text-300,128 128 128));flex:none}
    .gdh-priority-card.is-buy .gdh-priority-amount,.gdh-priority-card.is-buy .gdh-priority-action{color:rgb(var(--color-increase-200,70 184 125))}
    .gdh-priority-card.is-sell .gdh-priority-amount,.gdh-priority-card.is-sell .gdh-priority-action{color:rgb(var(--color-decrease-200,222 87 89))}
    .gdh-priority-detail{grid-column:1/-1;font-size:11px;color:rgb(var(--color-text-300,128 128 128));overflow-wrap:anywhere}
    .gdh-priority-push.is-table a.gdh-priority-card{grid-template-areas:none;grid-template-columns:var(--gdh-feed-table-columns,8% 1% 29% 1% 25% 1% 18% 1% 16%);gap:0;min-height:40px;padding:8px 24px 8px max(6px,var(--gdh-feed-table-left,6px));font-size:12px;line-height:16px}
    .gdh-priority-push.is-table .gdh-priority-time{grid-area:auto;grid-column:1}.gdh-priority-push.is-table .gdh-priority-who{grid-area:auto;grid-column:3;padding-right:3px}
    .gdh-priority-push.is-table .gdh-priority-token{grid-area:auto;grid-column:5}.gdh-priority-push.is-table .gdh-priority-amount{grid-area:auto;grid-column:7;font-size:12px;overflow:hidden;text-overflow:ellipsis}
    .gdh-priority-push.is-table .gdh-priority-mc{grid-area:auto;grid-column:9;overflow:hidden;text-overflow:ellipsis}.gdh-priority-push.is-table .gdh-priority-action{display:none}
    .gdh-priority-push.is-table .gdh-priority-card>:not(.gdh-priority-detail){grid-row:1}
    .gdh-priority-push.is-table .gdh-priority-detail{grid-row:2;padding-top:4px}
    .gdh-priority-push button{background:transparent;border:0;color:inherit;cursor:pointer;padding:4px 6px;flex-shrink:0;font:inherit}
    .gdh-priority-push article>button{position:absolute;right:0;top:5px;font-size:18px;width:24px;min-height:28px;padding:0}
    .gdh-priority-push button:disabled{opacity:.4;cursor:default}.gdh-priority-push a:hover,.gdh-priority-push button:hover{background:#ffffff0d}
    .gdh-priority-push :focus-visible{outline:2px solid #f2ce81;outline-offset:-2px}
  `;
  document.documentElement.appendChild(style);
})();
