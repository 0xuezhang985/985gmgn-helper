(() => {
  'use strict';

  if (window.__gdhContentStarted) return;
  window.__gdhContentStarted = true;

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


  // 在 fomo.family 上只做一件事：把你已登录的 fomo 访问令牌交给插件，
  // 供 GMGN 代币页的 fomo 浮窗读取该代币的观点/交易（fomo 接口必须带 Bearer）。
  // 令牌只存在浏览器本地，只会发给 fomo 自己的 API，不外传；之后不跑任何 GMGN 逻辑。
  if (location.hostname === 'fomo.family' || location.hostname.endsWith('.fomo.family')) {
    // 独立的 fomo-early.js 只读镜像页面 SDK 会话，不再把旧 refresh 写回网页。
    return;
  }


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
    disableTrackerPersonNavigation: false,
    enableRemindAlert: true,
    enableFomoPanel: false,
    enableFomoTrending: false,
    enableFomoTrendingFooter: false,
    enableChartTrackedHoldings: true,
    fomoPanelFolded: false,
    fomoPanelPos: null,
    fomoTranslate: false,
    fomoPanelOpen: false,
    enableHoldingSurge: true,
    holdingSurgeThreshold: 20,
    holdingSurgeCooldown: 60,
    holdingWatchList: [],
    addWalletStarPref: { on: false, color: '#f5b83d', pin: false },
    hideLightningTrade: false,
    watchedDevs: [],
    blockedCallers: [],
    blockedTokens: [],
    fomoTrendingBlockedTokens: [],
    mergeFomoHolders: false,
    // 持仓者 7 天盈亏：每人要单独打一次 fomo，默认关闭以免账号被风控
    enableFomoHolderPnl: false,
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
    enableFomoShareBadge: true,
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
    similarTokenPanelPin: null,
    syncGmgnTokenBlacklist: true,
    fomoFeedTypes: { buy: true, sell: true, swap: true, thesis: true, transferIn: true, refund: true },
    specialWallets: [],
    priorityBuyStrategies: {},
    highlightColor: '#f5b83d',
    badgeColors: {
      fomo: '#6d4ed4',
      rank: '#7c3aed',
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

  // ---- 用 GMGN 持有者表的持仓量，给 fomo 持仓者标出「链上第几名」----
  // 不往 GMGN 那张表里插行：它是虚拟化的，每行各自绝对定位，插进去必然跟它抢布局。
  // 只读取它已加载行的持仓量，拿来给 fomo 浮窗里的人算排名。
  const HOLDER_ROW_SELECTOR = '[data-testid="token-detail-holders-row"]';
  let onchainBalances = { key: '', list: [], loaded: 0 };

  function refreshOnchainBalances() {
    const route = currentTokenRoute();
    if (!route) return;
    const rows = [...document.querySelectorAll(HOLDER_ROW_SELECTOR)];
    if (!rows.length) return;
    const list = rows
      .map((r) => Number(r.dataset.gdhHolderBalance))
      .filter((n) => Number.isFinite(n) && n > 0)
      .sort((a, b) => b - a);
    if (!list.length) return;
    const key = `${route.chain}|${route.address}`;
    // 表格是虚拟化的，一次只渲染可见的十几行；滚动时并进已知集合，覆盖面才会变大
    const merged = key === onchainBalances.key
      ? [...new Set([...onchainBalances.list, ...list])].sort((a, b) => b - a)
      : list;
    onchainBalances = { key, list: merged, loaded: merged.length };
  }

  /** 某个持仓量在链上持有者里排第几（只按已加载的行估算）。 */
  function onchainRank(amount) {
    if (!Number.isFinite(amount) || amount <= 0) return null;
    const route = currentTokenRoute();
    if (!route || onchainBalances.key !== `${route.chain}|${route.address}`) return null;
    const list = onchainBalances.list;
    if (!list.length) return null;
    let above = 0;
    for (const b of list) { if (b > amount) above += 1; else break; }
    const smallest = list[list.length - 1];
    // 比已加载的最小持仓还少时，只能说"在这些之外"，不能编一个名次
    return { rank: above + 1, exact: amount >= smallest, loaded: list.length };
  }

  function buildRankBadge(amount) {
    const info = onchainRank(amount);
    if (!info) return null;
    const el = document.createElement('span');
    el.className = 'gdh-fomo-rank';
    if (info.exact) {
      el.textContent = `链上#${info.rank}`;
      el.classList.toggle('is-top', info.rank <= 10);
      el.title = `按持仓量，在 GMGN 持有者里排第 ${info.rank} 名（已加载 ${info.loaded} 行）`;
    } else {
      el.textContent = `#${info.loaded}+`;
      el.classList.add('is-out');
      el.title = `持仓量小于已加载的 ${info.loaded} 行，名次在 ${info.loaded} 名之后。多滚动几屏 GMGN 持有者表可让排名更准`;
    }
    return el;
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
    publishTrackerProjection('blocks', settings.enableSpecialWallet === false ? [] : [...blockedTokenSet]);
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

  async function toggleBlockedToken(address, symbol, chain = '') {
    if (!address) return;
    const key = trackingFeedNormalizedAddress(address);
    const list = getBlockedTokens();
    const matches = (item) => trackingFeedNormalizedAddress(item.address) === key
      && (!(item.chain || item.nativeChain) || (item.chain || item.nativeChain) === chain);
    const existing = list.find(matches);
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
        ...(syncNative ? { nativeSynced: true, nativeChain: targetChain } : {}) },
      ...latest.filter((item) => !matches(item))].slice(0, 300),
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
    button.textContent = blocked ? '🔔' : '🚫';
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
  const TRACKER_PERSON_CONTROL_SELECTOR = '.gdh-star-button, .gdh-color-button, .gdh-tokenblock, .gdh-wallet-follow-settings';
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
      const last = row.lastElementChild;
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
    badge.textContent = tableMode ? (relation === 'current' ? '●' : '◆') : relationLabel;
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
    const time = ownFeed ? host.querySelector('.gdh-fomofeed__time') : host.lastElementChild;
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
  const similarTokenMetaCache = new Map();
  const similarTokenMetaPending = new Set();
  const similarTokenRetained = new Map();
  const similarTokenTrackQuotes = new Map();
  let similarTokenActiveRequests = 0;
  let similarTokenPanelEl = null;
  let similarTokenPanelKey = '';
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
      const route = currentTokenRoute();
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
      if (previousList) previousList.replaceWith(list);
      else similarTokenPanelEl.appendChild(list);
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
    const route = currentTokenRoute();
    const routeKey = route ? similarTokenMetaKey(route.chain, route.address) : '';
    if (routeKey && routeKey === similarTokenDismissedRoute) return void clearSimilarTokenPanel();
    if (routeKey) similarTokenDismissedRoute = '';
    const trackerPanel = similarTokenTrackerPanel();
    if (!route || !trackerPanel) return void clearSimilarTokenPanel();
    similarTokenTrackerAnchor = trackerPanel;
    const candidates = [];
    const seen = new Set();
    const quotes = new Map();
    for (const card of trackerCards()) {
      if (!trackerPanel.contains(card)) continue;
      const href = (card.getAttribute('href') || card.querySelector('a[href*="/token/"]')?.getAttribute('href') || '')
        .match(/^\/(\w+)\/token\/([A-Za-z0-9]+)/);
      const chain = String(href?.[1] || card.dataset?.gdhTrackChain || '').trim().toLowerCase();
      const address = trackingFeedNormalizedAddress(href?.[2] || card.dataset?.gdhTrackAddr);
      const key = similarTokenMetaKey(chain, address);
      const ts = Number(card.dataset?.gdhTrackTs);
      const marketCap = Number(card.dataset?.gdhTrackMc);
      const quoteMatchesRow = trackingFeedNormalizedAddress(card.dataset?.gdhTrackAddr) === address
        && String(card.dataset?.gdhTrackChain || '').toLowerCase() === chain;
      if (quoteMatchesRow && chain && address && marketCap > 0 && ts > 0 && (!quotes.has(key) || quotes.get(key).ts < ts)) {
        quotes.set(key, { chain, address, marketCap, ts });
      }
      if (!chain || !address || seen.has(key) || isTokenBlocked(address, chain)) continue;
      seen.add(key);
      candidates.push({ chain, address });
    }
    for (const quote of quotes.values()) {
      rememberSimilarTokenTrackQuote(quote.chain, quote.address, quote.marketCap, quote.ts);
    }
    // 保留历史结果不额外刷新行情；仍在追踪列表中的代币继续沿用原有请求节奏。
    if (candidates.length) requestSimilarTokenMeta([{ chain: route.chain, address: route.address }, ...candidates]);
    const current = similarTokenCachedMeta(route.chain, route.address)
      || similarTokenRetained.get(similarTokenMetaKey(route.chain, route.address))?.data;
    if (!current) return void clearSimilarTokenPanel();
    const rows = retainedSimilarTokenRows(current, candidates
      .map(({ chain, address }) => similarTokenCachedMeta(chain, address))
      .filter(Boolean));
    if (!rows.length) return void clearSimilarTokenPanel();
    renderSimilarTokenPanel(trackerPanel, current, rows);
  }

  function bindSimilarTokenRowActions(row, item) {
    let timer = 0;
    let firedAt = 0;
    const cancel = () => { window.clearTimeout(timer); timer = 0; row.classList.remove('is-holding'); };
    row.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      cancel();
      row.classList.add('is-holding');
      timer = window.setTimeout(() => {
        cancel();
        if (!row.isConnected) return;
        firedAt = Date.now();
        void toggleBlockedToken(item.address, item.symbol, item.chain);
      }, 1000);
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach((type) => row.addEventListener(type, cancel));
    row.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (Date.now() - firedAt < 500) return;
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
        // Outside the native follow target: opening settings never clicks the original heart.
        const anchor = follow.closest('[data-sentry-component="UserFollow"]') || follow.closest('button,[role="button"]') || follow.parentElement;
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
    const title = starred ? '取消特别关注' : '特别关注';
    if (button.title !== title) button.title = title;
    if (button.getAttribute('aria-pressed') !== String(starred)) button.setAttribute('aria-pressed', String(starred));
    const accessible = label ? title + ' · ' + label : title;
    if (button.getAttribute('aria-label') !== accessible) button.setAttribute('aria-label', accessible);

    // 已关注且按钮是行内挂载时，旁边给一个当前色小色块，点开预设色浮层选色。
    let swatch = host.querySelector('.gdh-color-button');
    if (starred && button.classList.contains('gdh-star-button--inline')) {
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

  function applySpecialState(host, address) {
    if (isSpecialWallet(address)) {
      const color = specialWalletColor(address);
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
    applySpecialState(card, address);
    const link = card.classList.contains('gdh-fomofeed') ? card.querySelector('.gdh-fomofeed__name') : rowWalletLink(card);
    const anchor = link || card.querySelector(TRACKER_MAKER_CELL) || findCardActionContainer(card);
    const after = !!link || anchor?.matches('a,button');
    ensureStarButton(card, address, label, anchor, after ? 'after' : 'append');
  }

  function syncFeedStar(card) {
    // A FOMO handle alone is not a wallet. Also clear old controls on reused cards.
    const address = settings.enableSpecialWallet === false ? '' : normalizeWalletAddress(card.dataset.gdhStrategyWallet);
    syncTrackerStar(card, address, card.dataset.gdhStrategyNick || '');
  }

  function scanSpecialWallets() {
    scanWalletFollowSettings();
    if (settings.enableSpecialWallet === false) {
      scanPinnedPush();
      closeColorPalette();
      specialManageOpen = false;
      document
        .querySelectorAll('.gdh-star-button, .gdh-color-button, .gdh-sp-manage-button, .gdh-sp-manage-modal, .gdh-pin-strip, .gdh-addw-row')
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
        markBlockedHosts(card, !card.closest('[data-gdh-native-recycler="1"]') && isTokenBlocked(tokenAddr, (card.getAttribute('href') || '').match(/^\/(\w+)\/token\//)?.[1] || card.dataset.gdhTrackChain || ''));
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

    refreshOnchainBalances();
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
    const text = `★${specialWalletMap.size}`;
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
    if (!modal) {
      modal = document.createElement('section');
      modal.className = 'gdh-sp-manage-modal';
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
      modal.append(head, addRow, list, blocked);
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
      empty.textContent = '还没有屏蔽任何币。长按追踪卡的 🚫 或相似币浮窗中的代币一秒即可。';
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
    clone.querySelectorAll('.gdh-star-button, .gdh-color-button').forEach((n) => n.remove());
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
    const cards = trackerCards().filter((card) => panel.contains(card) && !card.closest('.gdh-pin-strip, .gdh-priority-push'));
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
      } else if (pinnedActive && meta?.pin === true) {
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

  function showRemindCard(info) {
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
    recordNotificationHistory(info);
  }

  // ---- fomo 浮窗：在 GMGN 代币页看该代币在 fomo 的观点/交易 ----
  const FOMO_NETWORK_ID = { bsc: 56, eth: 1, base: 8453, sol: 1399811149, robinhood: 4663, monad: 143, arc: 5042 };
  const FOMO_CHAIN_SLUG = { bsc: 'bnb', eth: 'eth', base: 'base', sol: 'sol', robinhood: 'robinhood', monad: 'monad', arc: 'arc' };
  const FOMO_GMGN_CHAIN = { 1: 'eth', 56: 'bsc', 143: 'monad', 4663: 'robinhood', 5042: 'arc', 8453: 'base', 1399811149: 'sol' };
  const FOMO_REFRESH_MS = 2 * 60 * 1000;
  let fomoPanelEl = null;
  let fomoTab = 'thesis';
  let fomoLoadedKey = '';
  let fomoErrKey = '';
  let fomoErrAt = 0;
  const FOMO_ERR_COOLDOWN = 20000;
  let fomoLastItems = [];
  let fomoTimer = 0;
  let fomoLoading = false;

  function currentTokenRoute() {
    const m = location.pathname.match(/^\/([a-z0-9]+)\/token\/([A-Za-z0-9]+)/);
    if (!m) return null;
    const chain = m[1];
    if (!(chain in FOMO_NETWORK_ID)) return null;
    return { chain, address: m[2], networkId: FOMO_NETWORK_ID[chain] };
  }

  // ---- GMGN 热门面板：fomo 当前热门代币 ----
  // 只在用户主动打开此标签时请求；使用后台已有的 FOMO Bearer 续期链路。
  // 自己挂独立列表，不克隆/改写 GMGN 虚拟列表，切回任一原生标签即可原样恢复。
  const FOMO_TRENDING_REFRESH_MS = 60 * 1000;
  let fomoTrendingActive = false;
  let fomoTrendingLoading = false;
  let fomoTrendingItems = [];
  let fomoTrendingError = '';
  let fomoTrendingFetchedAt = 0;
  let fomoTrendingTabEl = null;
  let fomoTrendingPanelEl = null;
  let fomoTrendingNativeBody = null;
  let fomoTrendingFooterEl = null;
  let fomoTrendingFooterLane = null;

  function fomoTrendingFooterMount() {
    // Verified native footer: scrollable left lane (buttons + prices), with
    // a separate non-shrinking status lane. Never overlay either native lane.
    const anchor = document.querySelector('[data-testid="holding-float-toggle"]')
      || document.querySelector('[data-sentry-source-file="FootButton.tsx"]');
    const footer = anchor?.closest('footer');
    const lane = footer?.firstElementChild;
    return lane instanceof HTMLElement && lane.contains(anchor) ? lane : null;
  }

  function isFomoTrendingFooterActive() {
    return settings.enableFomoTrendingFooter === true && !!fomoTrendingFooterEl?.isConnected;
  }

  function removeFomoTrendingFooter() {
    fomoTrendingFooterLane?.classList.remove('gdh-fomo-footer-lane');
    fomoTrendingFooterLane = null;
    fomoTrendingFooterEl?.remove();
    fomoTrendingFooterEl = null;
  }

  function fomoTrendingTokenHref(item) {
    const chain = FOMO_GMGN_CHAIN[Number(item?.networkId)];
    const address = String(item?.address || '');
    if (!chain || !(chain === 'sol' ? /^[1-9A-HJ-NP-Za-km-z]{32,44}$/ : /^0x[a-fA-F0-9]{40}$/).test(address)) return '';
    return `/${chain}/token/${chain === 'sol' ? address : address.toLowerCase()}`;
  }

  function renderFomoTrendingFooter() {
    if (!isFomoTrendingFooterActive()) return;
    const bar = fomoTrendingFooterEl;
    const items = fomoTrendingItems.filter(item => !isFomoTrendingBlocked(item) && fomoTrendingTokenHref(item));
    const signature = JSON.stringify([items, fomoTrendingError, fomoTrendingLoading, fomoTrendingFetchedAt]);
    if (bar.dataset.renderKey === signature) return;
    const scrollLeft = bar.querySelector('.gdh-fomo-footer__list')?.scrollLeft || 0;
    bar.dataset.renderKey = signature;
    bar.replaceChildren();
    const label = document.createElement('strong');
    label.className = 'gdh-fomo-footer__label';
    label.textContent = 'FOMO Hot';
    label.title = 'FOMO 热门币 · 横向滚动查看更多 · 可在插件设置关闭';
    bar.append(label);
    const list = document.createElement('div');
    list.className = 'gdh-fomo-footer__list';
    list.setAttribute('aria-label', 'FOMO trending tokens');
    list.addEventListener('wheel', (event) => {
      if (event.ctrlKey || event.shiftKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
      const before = list.scrollLeft;
      list.scrollLeft += event.deltaY;
      if (list.scrollLeft !== before) event.preventDefault();
    }, { passive: false });
    if (fomoTrendingError) {
      const state = document.createElement('button');
      state.type = 'button';
      state.className = 'gdh-fomo-footer__state';
      const login = ['no-token', 'expired'].includes(fomoTrendingError);
      state.textContent = items.length ? 'Cached' : login ? 'Sign in to FOMO' : 'Retry';
      state.title = login ? 'FOMO 登录已失效；点击登录，缓存行情不是实时行情' : '暂时无法更新；点击重试';
      state.addEventListener('click', () => {
        if (login) window.open('https://fomo.family/', '_blank', 'noopener,noreferrer');
        else pollFomoTrending(true);
      });
      list.append(state);
    }
    if (!items.length && !fomoTrendingError) {
      const state = document.createElement('span');
      state.className = 'gdh-fomo-footer__state';
      state.textContent = fomoTrendingLoading ? 'Loading…' : fomoTrendingItems.length ? 'All tokens blocked' : 'No trending tokens';
      list.append(state);
    }
    items.forEach((item, index) => {
      const link = document.createElement('a');
      link.className = 'gdh-fomo-footer__token';
      link.href = fomoTrendingTokenHref(item);
      const chain = FOMO_GMGN_CHAIN[item.networkId];
      const cap = item.marketCapUsd == null ? '—' : fomoTrendingMoney(item.marketCapUsd);
      const pct = item.change24Ratio == null ? NaN : Number(item.change24Ratio) * 100;
      const changeText = Number.isFinite(pct) ? `${pct > 0 ? '+' : ''}${pct.toFixed(2)}%` : '—';
      link.title = `#${index + 1} ${item.name || item.symbol} · ${chain.toUpperCase()} · MC ${cap} · Price ${item.priceUsd == null ? '—' : fomoTrendingPrice(item.priceUsd)} · 24h ${changeText}`;
      if (String(item.image || '').toLowerCase().startsWith('https://')) {
        const icon = document.createElement('img');
        icon.src = item.image;
        icon.alt = '';
        icon.loading = 'lazy';
        icon.referrerPolicy = 'no-referrer';
        link.append(icon);
      }
      const symbol = document.createElement('b');
      symbol.textContent = item.symbol;
      const mc = document.createElement('span');
      mc.textContent = cap;
      const change = document.createElement('span');
      change.className = 'gdh-fomo-footer__change';
      change.textContent = changeText;
      if (Number.isFinite(pct)) change.dataset.tone = pct > 0 ? 'up' : pct < 0 ? 'down' : '';
      link.append(symbol, mc, change);
      link.addEventListener('click', (event) => {
        if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        event.stopPropagation();
        gdhSpaNavigate(fomoTrendingTokenHref(item));
      });
      list.append(link);
    });
    bar.append(list);
    list.scrollLeft = scrollLeft;
  }

  function scanFomoTrendingFooter() {
    if (settings.enableFomoTrendingFooter !== true) return void removeFomoTrendingFooter();
    const lane = fomoTrendingFooterMount();
    if (!lane) return void removeFomoTrendingFooter();
    if (!fomoTrendingFooterEl?.isConnected || fomoTrendingFooterEl.parentElement !== lane) {
      removeFomoTrendingFooter();
      fomoTrendingFooterEl = document.createElement('section');
      fomoTrendingFooterEl.className = 'gdh-fomo-footer';
      fomoTrendingFooterEl.setAttribute('aria-label', 'FOMO Hot');
      fomoTrendingFooterLane = lane;
      lane.classList.add('gdh-fomo-footer-lane');
      lane.append(fomoTrendingFooterEl);
    }
    renderFomoTrendingFooter();
    pollFomoTrending();
  }

  function fomoTrendingMount() {
    const candidates = [...document.querySelectorAll('[data-testid="filter-tag-trending"]')];
    const nativeTab = candidates.find((node) => {
      const rect = node.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });
    const tabs = nativeTab?.parentElement;
    if (!(nativeTab instanceof HTMLElement) || !(tabs instanceof HTMLElement)) return null;

    let main = nativeTab.closest('[data-sentry-component="Main"]');
    if (!(main instanceof HTMLElement)) {
      let cursor = tabs.parentElement;
      for (let depth = 0; cursor && depth < 8; depth += 1, cursor = cursor.parentElement) {
        const children = [...cursor.children];
        const header = children.find((child) => child === tabs || child.contains(tabs));
        const body = children.find((child) => child !== header
          && !child.classList.contains('gdh-fomo-trending-panel')
          && child.getBoundingClientRect().height >= 80);
        if (header && body) {
          main = cursor;
          break;
        }
      }
    }
    if (!(main instanceof HTMLElement)) return null;
    const nativeBody = [...main.children].find((child) => !child.contains(tabs)
      && !child.classList.contains('gdh-fomo-trending-panel'));
    if (!(nativeBody instanceof HTMLElement)) return null;
    return { nativeTab, tabs, main, nativeBody };
  }

  function setFomoTrendingTabTone(tab, active) {
    if (!(tab instanceof HTMLElement)) return;
    tab.dataset.active = active ? 'true' : 'false';
    tab.classList.toggle('text-text-100', active);
    tab.classList.toggle('text-text-300', !active);
  }

  function deactivateFomoTrending() {
    fomoTrendingActive = false;
    fomoTrendingPanelEl?.classList.remove('is-active');
    fomoTrendingNativeBody?.classList.remove('gdh-fomo-trending-native-hidden');
    setFomoTrendingTabTone(fomoTrendingTabEl, false);
  }

  function removeFomoTrendingUi() {
    deactivateFomoTrending();
    document.querySelectorAll('[data-testid="gdh-fomo-trending"], .gdh-fomo-trending-panel')
      .forEach((node) => node.remove());
    document.querySelectorAll('.gdh-fomo-trending-native-hidden')
      .forEach((node) => node.classList.remove('gdh-fomo-trending-native-hidden'));
    fomoTrendingTabEl = null;
    fomoTrendingPanelEl = null;
    fomoTrendingNativeBody = null;
  }

  function fomoTrendingMoney(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return '—';
    if (Math.abs(n) >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
    if (Math.abs(n) >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
    if (Math.abs(n) >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
    return `$${n.toFixed(2)}`;
  }

  function fomoTrendingPrice(value) {
    const n = Number(value);
    if (!(n > 0)) return '—';
    if (n >= 1) return `$${n.toLocaleString('en-US', { maximumFractionDigits: 4 })}`;
    if (n >= 0.01) return `$${n.toFixed(4)}`;
    return `$${n.toPrecision(4)}`;
  }

  function fomoTrendingBlockKey(networkId, address) {
    const value = String(address || '').trim();
    if (!value) return '';
    return `${Number(networkId) || 0}:${Number(networkId) === 1399811149 ? value : value.toLowerCase()}`;
  }

  function getFomoTrendingBlockedTokens() {
    return (Array.isArray(settings.fomoTrendingBlockedTokens) ? settings.fomoTrendingBlockedTokens : [])
      .filter((item) => item && typeof item.key === 'string' && item.key);
  }

  function isFomoTrendingBlocked(item) {
    const key = fomoTrendingBlockKey(item?.networkId, item?.address);
    return Boolean(key && getFomoTrendingBlockedTokens().some((blocked) => blocked.key === key));
  }

  function persistFomoTrendingBlockedTokens(next) {
    const previous = getFomoTrendingBlockedTokens();
    settings.fomoTrendingBlockedTokens = next;
    renderFomoTrendingPanel();
    renderFomoTrendingFooter();
    chrome.storage.local.set({ fomoTrendingBlockedTokens: next }, () => {
      if (!chrome.runtime?.lastError) return;
      settings.fomoTrendingBlockedTokens = previous;
      renderFomoTrendingPanel();
      renderFomoTrendingFooter();
    });
  }

  function blockFomoTrendingToken(item) {
    const key = fomoTrendingBlockKey(item?.networkId, item?.address);
    if (!key) return;
    const list = getFomoTrendingBlockedTokens();
    if (list.some((blocked) => blocked.key === key)) return;
    persistFomoTrendingBlockedTokens([
      { key, symbol: String(item?.symbol || '').slice(0, 24), at: Date.now() },
      ...list,
    ].slice(0, 300));
  }

  function renderFomoTrendingPanel() {
    const panel = fomoTrendingPanelEl;
    // Leave a hidden tab untouched; apply its latest data on reactivation.
    if (!panel || !fomoTrendingActive) return;

    const visibleItems = fomoTrendingItems.filter((item) => !isFomoTrendingBlocked(item));
    const blockedCount = fomoTrendingItems.length - visibleItems.length;
    const signature = JSON.stringify([visibleItems, blockedCount, getFomoTrendingBlockedTokens().length,
      fomoTrendingFetchedAt, !fomoTrendingItems.length && fomoTrendingLoading,
      !fomoTrendingItems.length && fomoTrendingError]);
    // Page scans are not data changes; keep the list (and ongoing scrolling) intact.
    if (panel.dataset.renderKey === signature) return;
    panel.dataset.renderKey = signature;

    const meta = document.createElement('div');
    meta.className = 'gdh-fomo-trending__meta';
    const count = document.createElement('span');
    count.textContent = fomoTrendingItems.length
      ? `当前热门 · ${visibleItems.length}${blockedCount ? ` · 已屏蔽 ${blockedCount}` : ''}`
      : 'fomo 当前热门';
    const updated = document.createElement('span');
    updated.textContent = fomoTrendingFetchedAt
      ? `更新 ${new Date(fomoTrendingFetchedAt).toLocaleTimeString('zh-CN', { hour12: false })}` : '';
    const metaActions = document.createElement('span');
    metaActions.className = 'gdh-fomo-trending__meta-actions';
    metaActions.append(updated);
    if (getFomoTrendingBlockedTokens().length) {
      const restore = document.createElement('button');
      restore.type = 'button';
      restore.textContent = '恢复屏蔽';
      restore.title = '恢复 fomo 热门板块中已屏蔽的全部代币';
      restore.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        persistFomoTrendingBlockedTokens([]);
      });
      metaActions.append(restore);
    }
    meta.append(count, metaActions);
    const previousMeta = panel.querySelector('.gdh-fomo-trending__meta');
    if (previousMeta) previousMeta.replaceWith(meta);
    else panel.prepend(meta);

    if (fomoTrendingLoading && !fomoTrendingItems.length) {
      const loading = document.createElement('div');
      loading.className = 'gdh-fomo-trending__state';
      loading.textContent = '正在读取 fomo 热门代币…';
      panel.replaceChildren(meta, loading);
      return;
    }

    if (fomoTrendingError && !fomoTrendingItems.length) {
      const state = document.createElement('div');
      state.className = 'gdh-fomo-trending__state';
      const title = document.createElement('strong');
      const loginRequired = fomoTrendingError === 'no-token' || fomoTrendingError === 'expired';
      title.textContent = loginRequired ? '需要登录 fomo' : 'fomo 热门加载失败';
      const hint = document.createElement('span');
      hint.textContent = loginRequired
        ? '插件会复用你自己的 fomo 登录态，不使用公共账号。'
        : fomoTrendingError === 'budget-limited'
          ? '本小时访问 fomo 的次数已到上限，稍后自动恢复；GMGN 原生热门列表不受影响。'
          : '请稍后重试，GMGN 原生热门列表不受影响。';
      const action = document.createElement('button');
      action.type = 'button';
      action.textContent = loginRequired ? '打开 fomo 并登录 →' : '重试';
      action.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (loginRequired) window.open('https://fomo.family/r/Unipioneer', '_blank', 'noopener,noreferrer');
        else {
          fomoTrendingFetchedAt = 0;
          pollFomoTrending(true);
        }
      });
      state.append(title, hint, action);
      panel.replaceChildren(meta, state);
      return;
    }

    if (fomoTrendingItems.length && !visibleItems.length) {
      const state = document.createElement('div');
      state.className = 'gdh-fomo-trending__state';
      const title = document.createElement('strong');
      title.textContent = '当前热门代币均已屏蔽';
      const hint = document.createElement('span');
      hint.textContent = '可在追踪面板的 🚫 列表中恢复显示。';
      state.append(title, hint);
      panel.replaceChildren(meta, state);
      return;
    }

    const list = panel.querySelector('.gdh-fomo-trending__list') || document.createElement('div');
    list.className = 'gdh-fomo-trending__list';
    const scrollTop = list.scrollTop;
    const rows = document.createDocumentFragment();
    visibleItems.forEach((item, index) => {
      const row = document.createElement('div');
      row.className = 'gdh-fomo-trending__row';
      row.title = `${item.symbol} · 点击打开 GMGN 代币页`;
      row.setAttribute('role', 'link');
      row.tabIndex = 0;

      const rank = document.createElement('span');
      rank.className = 'gdh-fomo-trending__rank';
      rank.textContent = String(index + 1);
      const icon = document.createElement('span');
      icon.className = 'gdh-fomo-trending__icon';
      if (item.image) {
        const image = document.createElement('img');
        image.src = item.image;
        image.alt = '';
        image.loading = 'lazy';
        image.referrerPolicy = 'no-referrer';
        icon.append(image);
      } else {
        icon.textContent = String(item.symbol || '?').slice(0, 1).toUpperCase();
      }
      const identity = document.createElement('span');
      identity.className = 'gdh-fomo-trending__identity';
      const symbol = document.createElement('strong');
      symbol.textContent = item.symbol;
      const sub = document.createElement('span');
      const chain = FOMO_GMGN_CHAIN[item.networkId] || item.chain || '';
      sub.textContent = `${chain} · ${fomoTrendingPrice(item.priceUsd)}`;
      identity.append(symbol, sub);

      const stats = document.createElement('span');
      stats.className = 'gdh-fomo-trending__stats';
      const mc = document.createElement('strong');
      mc.textContent = `${fomoTrendingMoney(item.marketCapUsd)} MC`;
      const change = document.createElement('span');
      const pct = Number(item.change24Ratio) * 100;
      if (Number.isFinite(pct)) {
        change.textContent = `${pct > 0 ? '+' : ''}${pct.toFixed(2)}%`;
        change.dataset.tone = pct > 0 ? 'up' : pct < 0 ? 'down' : '';
      } else change.textContent = '—';
      stats.append(mc, change);

      const block = document.createElement('button');
      block.type = 'button';
      block.className = 'gdh-fomo-trending__block';
      block.textContent = '🚫';
      block.title = `屏蔽并隐藏 ${item.symbol || '该币'}`;
      block.setAttribute('aria-label', block.title);
      block.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        blockFomoTrendingToken(item);
      });

      row.append(rank, icon, identity, stats, block);
      row.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        const targetChain = FOMO_GMGN_CHAIN[item.networkId] || item.chain;
        if (targetChain && item.address) gdhSpaNavigate(`/${targetChain}/token/${item.address}`);
      });
      row.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        row.click();
      });
      rows.append(row);
    });
    panel.querySelector('.gdh-fomo-trending__state')?.remove();
    list.replaceChildren(rows);
    if (list.parentElement !== panel) panel.append(list);
    // Update prices/order without replacing the scroll container; shorter lists clamp naturally.
    list.scrollTop = scrollTop;
  }

  function pollFomoTrending(force = false) {
    if ((!fomoTrendingActive && (!isFomoTrendingFooterActive() || document.visibilityState === 'hidden')) || fomoTrendingLoading) return;
    if (!force && Date.now() - fomoTrendingFetchedAt < FOMO_TRENDING_REFRESH_MS) return;
    fomoTrendingLoading = true;
    renderFomoTrendingPanel();
    renderFomoTrendingFooter();
    chrome.runtime.sendMessage({ type: 'fomo-trending' }, (response) => {
      fomoTrendingLoading = false;
      if (chrome.runtime.lastError || !response?.ok) {
        fomoTrendingError = String(response?.reason || 'request');
        fomoTrendingFetchedAt = Date.now();
      } else {
        fomoTrendingItems = Array.isArray(response.items) ? response.items : [];
        fomoTrendingError = '';
        fomoTrendingFetchedAt = Number(response.at) || Date.now();
      }
      renderFomoTrendingPanel();
      renderFomoTrendingFooter();
    });
  }

  function activateFomoTrending(mount) {
    fomoTrendingActive = true;
    fomoTrendingNativeBody = mount.nativeBody;
    mount.nativeBody.classList.add('gdh-fomo-trending-native-hidden');
    fomoTrendingPanelEl?.classList.add('is-active');
    [...mount.tabs.children].forEach((tab) => setFomoTrendingTabTone(tab, tab === fomoTrendingTabEl));
    renderFomoTrendingPanel();
    pollFomoTrending();
  }

  function scanFomoTrendingTab() {
    if (settings.enableFomoTrending === false) return void removeFomoTrendingUi();
    const mount = fomoTrendingMount();
    if (!mount) return;

    let tab = mount.tabs.querySelector(':scope > [data-testid="gdh-fomo-trending"]');
    if (!(tab instanceof HTMLElement)) {
      tab = document.createElement('div');
      tab.className = mount.nativeTab.className;
      tab.style.cssText = mount.nativeTab.style.cssText;
      tab.dataset.testid = 'gdh-fomo-trending';
      tab.dataset.gdhFomoTrending = '1';
      tab.textContent = 'fomo';
      tab.setAttribute('role', 'tab');
      tab.tabIndex = 0;
      mount.tabs.append(tab);
      tab.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        const current = fomoTrendingMount();
        if (current) activateFomoTrending(current);
      });
      tab.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') tab.click();
      });
    }
    fomoTrendingTabEl = tab;
    setFomoTrendingTabTone(tab, fomoTrendingActive);

    [...mount.tabs.children].filter((native) => native !== tab).forEach((native) => {
      if (native.dataset.gdhFomoTrendingBound === '1') return;
      native.dataset.gdhFomoTrendingBound = '1';
      native.addEventListener('click', deactivateFomoTrending, true);
    });

    let panel = mount.main.querySelector(':scope > .gdh-fomo-trending-panel');
    if (!(panel instanceof HTMLElement)) {
      panel = document.createElement('section');
      panel.className = 'gdh-fomo-trending-panel';
      panel.setAttribute('aria-label', 'fomo 当前热门代币');
      mount.main.append(panel);
    }
    fomoTrendingPanelEl = panel;
    fomoTrendingNativeBody = mount.nativeBody;
    if (fomoTrendingActive) activateFomoTrending(mount);
    else {
      mount.nativeBody.classList.remove('gdh-fomo-trending-native-hidden');
      panel.classList.remove('is-active');
    }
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
    if (!notificationPanelEl) return;
    const count = notificationPanelEl.querySelector('.gdh-notification__count');
    if (count) count.textContent = `最近 ${notificationHistory.length}/100 条`;
    const list = notificationPanelEl.querySelector('.gdh-notification__list');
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
      title.textContent = `${item.bell || '🔔'} ${item.tag || '提醒'} · ${item.symbol || '持仓代币'}`;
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
        row.addEventListener('click', () => {
          notificationPanelOpen = false;
          notificationPanelEl?.remove();
          notificationPanelEl = null;
          gdhSpaNavigate(item.href);
        });
      } else {
        row.disabled = true;
      }
      list.appendChild(row);
    });
  }

  function buildNotificationPanel() {
    const panel = document.createElement('section');
    panel.className = 'gdh-notification-panel';
    const head = document.createElement('div');
    head.className = 'gdh-notification__bar';
    const title = document.createElement('strong');
    title.className = 'gdh-notification__title';
    title.textContent = '推送历史';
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
    close.title = '关闭';
    close.addEventListener('click', () => {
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

  function ensureNotificationLauncher() {
    let btn = document.querySelector('.gdh-notification-launcher');
    if (!currentTokenRoute()) {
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
      btn.textContent = '🔔';
      btn.title = '查看推送历史';
      const badge = document.createElement('span');
      badge.className = 'gdh-notification-launcher__badge';
      btn.appendChild(badge);
      btn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        notificationPanelOpen = !notificationPanelOpen;
        if (notificationPanelOpen) {
          if (settings.fomoPanelOpen === true) setFomoOpen(false);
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

  function fomoAgo(value) {
    const t = Number(new Date(value));
    if (!Number.isFinite(t) || t <= 0) return '';
    return formatRelTime(t);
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

  /** 均价可能很小（0.0000012），不能走 fomoUsd 的两位小数。 */
  function fomoPrice(value) {
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) return '';
    if (n >= 1) return `$${n.toFixed(2)}`;
    return `$${n.toPrecision(3).replace(/0+$/, '').replace(/\.$/, '')}`;
  }

  /** fomo 的 averageHoldTimeSeconds 是秒数，要自己格式化。 */
  function fomoDur(seconds) {
    const s = Number(seconds);
    if (!Number.isFinite(s) || s <= 0) return '';
    if (s < 3600) return `${Math.max(1, Math.round(s / 60))}分`;
    if (s < 86400) return `${(s / 3600).toFixed(1)}时`;
    return `${(s / 86400).toFixed(1)}天`;
  }

  function pick(obj, keys) {
    for (const k of keys) {
      const v = k.split('.').reduce((o, p) => (o == null ? o : o[p]), obj);
      if (v !== undefined && v !== null && v !== '') return v;
    }
    return undefined;
  }

  /**
   * 自适应取值：按「键名正则 + 值类型」在对象里深搜。
   * fomo 的字段名我没法实测确认，硬猜一份清单很容易全落空（0.21.0 就是这么翻车的），
   * 所以改成按语义找，键名怎么拼都能命中。
   */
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

  /**
   * 两个接口的用户信息结构不一样（照 fomo 前端自己的渲染代码）：
   *   持仓者行：holder.user.{userHandle, profilePictureLink, id}
   *   动态条目：item.{userHandle, displayName, profilePictureLink, userId}——扁平，不在 user 下
   * 先按真实字段取，取不到才退回语义猜测。
   */
  function fomoUser(item) {
    return (item && typeof item.user === 'object' && item.user) || item || {};
  }

  function holderName(item) {
    const u = fomoUser(item);
    const handle = typeof u.userHandle === 'string' ? u.userHandle.trim() : '';
    const display = typeof u.displayName === 'string' ? u.displayName.trim() : '';
    return handle || display
      || deepPick(item, /(username|handle|displayname|nickname)/i, 'string')
      || '匿名';
  }

  function holderAvatar(item) {
    const u = fomoUser(item);
    const direct = u.profilePictureLink || item?.profilePictureLink;
    if (typeof direct === 'string' && /^https?:\/\//.test(direct)) return direct;
    return deepPick(item, /(profilepic|profileimage|avatar|picture|image|photo)/i, 'url');
  }

  // ---- fomo 榜单标注 ----
  // 名单由 985monitor 的 24h/7d/30d/总榜 + 聪明钱 Top300 + KOL 名册编译而来。
  // 值形如 "a1s21k"：总榜第 1 / 聪明钱第 21 / 在 KOL 名册。
  const FOMO_BOARD = JSON.parse('{"change":"a1s21kW","frankdegods":"a2s7k","_logjam":"a3s165","chadbchilln":"a4","lesabre":"a5s47","remusofmars":"a6s126","collectible":"a7s102","dystopiansniper":"a8s40","game_for_one":"a9s164","breakingbad":"a10s39","notepad_h":"a11s27k","guavaguy2001":"a12","nfd":"a13","atom_xyz":"a14s38","thebtcgoose":"a15s19k","c1phervoyager":"a16s138","quakerrz":"a17","resellcalendar":"a18s54","vein":"a19s58","nosanityxbt":"a20s9k","billyballs72":"a21","notwashed":"a22s108","0xleo":"a23s17k","xxxfomoxxx":"a24s56","letsdance":"a25","midjetv2":"m13","letsfkingoooo":"m15","hihi33":"m9","runitbackghost":"m39s46","thevilla":"m43","jimbotrading":"m16","avgjoescrypto":"m8","juicycooks":"m18","metaversejoji":"w9s209","surveillor":"m7s193","smol_intern":"m24s188","rafaelonchain":"w14","jotagezin":"m2s41","sandmann":"w16","onmycheck":"w18","mevzoid":"w19s34D","alphacrew23":"w20","aoulss":"w21","letmehelpurmind":"m34","blackgoblin":"w23","traderpow":"w24s163","xventures":"w25","iceslayerman":"w26","xbtpika":"w27","clavtard":"m40","xet":"w29","tendersalt":"w30","gganon44":"w31","warrennakamotox":"m14","maverickdotsol":"w33","openvpp":"w34","kenzo13ro":"w35","trader":"w36s114","ffa888":"w37","jeetergriffin":"w38s271","octoseaa":"w39s6k","0xjiggy":"w40s210","exploit":"w41","moneyman32":"w42","0xdetweiler":"w43s256","0xwives":"w44","crypt0whalex":"w45","eyezenhour":"m31","cryptologykito":"w47","moneymancalls":"w48","just2addicted":"w49","ultimateoldpheasant":"w50","mabon_zsq":"m4","laolu":"m5","dns_err":"m10s287","unnattybrah":"m11","0xuberm":"m12s18k","0x10kliquid":"m17","fathermeme69":"m19","will__price":"m20","hushedlonelybaboon":"m21","cryptogodjohn":"m22","gwei":"m26","staticctrades":"m27","xbrazilzz":"m28s99","iamh3nry":"m29","komorodragon":"m30","fibs":"m32s255","dior100x":"m33","riskit":"m35","hankusun":"m36","riskanonymous":"m37","rtdquant":"m38s214","pxblocito":"m41","jaqs":"m42","randalltrades":"m44","pastlife":"m45","hdegrootvan":"m46","onchainsorcerer":"m47s139","basicexpecteddragon":"m49","wwayfboss":"m50s233","marcellxmarcell":"d6s94","wrld_sol":"d9","0xiamfake":"d13","daumenxyz":"d14s159","astaso1":"d17s121","0xjumpman":"d20","zinceth":"d22s14k","cryptoaeon":"d23","upnext":"d26","dipwheeler":"d27","ineedtowin":"d30","charles_h90":"d31","hp88":"d32","pemp":"d34","goldenchyna":"d41","ckoptimus":"d43","kr_kimkk":"d49","believer12137":"d50","_cr0wbar_":"s1k","spidercrypto0x":"s2k","1947km":"s3k","mystayor":"s4k","nightcore":"s5k","cutie":"s8k","papsio3k1":"s10k","paikcapital":"s11k","_wash3d_":"s12k","wenmoonsolana_":"s13k","onlyz":"s15k","100milly":"s16k","onchainrobber":"s20k","memeinc":"s22k","randomuser123":"s23k","honestregionallungfish":"s24k","0xvantaa":"s25k","thokani":"s26k","careful":"s28k","sized_in":"s29k","kjs16":"s30k","andy":"s31","kingfomo":"s32","nicktesla16":"s33","favel":"s35","flippingprofits":"s36","seyong":"s37","0xforte124":"s42","imim":"s43","moodywsw":"s44","stigstigstig_":"s45","squidward":"s48","eyeamfin":"s49","wealthmaxxer":"s50","seanlippel":"s51","obitouchiha":"s52","_happyk21":"s53","zemirch":"s55","tommy":"s57","kom3thazine":"s59","icemandot":"s60","account":"s61","spiritualscorch":"s62","colby":"s63","pointfarmcap":"s64","sonder_crypto":"s65","theprimegreek":"s66","loopifyyy":"s67","llonchain":"s68","elegantprecisetapir":"s69","igxyffiyofof":"s70","degentodisciple":"s71","mimiardrp":"s72","memeticpower":"s73","hotlneblng":"s74","foreskinnnnn":"s75","real_y22":"s76","0xheme":"s77","0xsneakky":"s78","user_0037":"s79","0xarchitectx0":"s80","kalexbt":"s81","garythegambler":"s82","losteverythingagain":"s83","runecrypto_":"s84","degengigi":"s85","slushie":"s86","adro808":"s87","blitzrun":"s88","mightyegoism":"s89","31337___":"s90","0xkillua_eth":"s91","0x7ama":"s92","spyda":"s93","fullportonly":"s95","jobsnotfinished":"s96","rynzoeth":"s97","parasite_eei":"s98","notanicecat69":"s100","bryptokenneth3":"s101","solswizzle":"s103","rugmeharder":"s104","kekwdjsjnd":"s105","joespina":"s106","mythos":"s107","4pfcoyote":"s109","senzu":"s110","pingucharts":"s111","lucacseth":"s112","horror":"s113","ghostonchain":"s115","samptsd":"s116","hamsa":"s117","guided":"s118","cuttycurryy":"s119","zimmwho":"s120","scalps":"s122","noahknowstrades":"s123","mnds":"s124","bulgugi":"s125","dragossden":"s127","imviriofficial":"s128","notsuavizim":"s129","growingdisabledgerbil":"s130","kidski":"s131","kongkapital":"s132","navalneutralhalibut":"s133","degnsol":"s134","paik_michael":"s135","choppeduncx":"s136","royalbelligerentplatypus":"s137","joeburrow246":"s140","jstacks___":"s141","onchainstudent":"s142","binkieee":"s143W","leftcurvemaxing":"s144","virtualbacon":"s145","halibutcrypto":"s146","graycandol":"s147","crip":"s148","samflintstone":"s149","privateneighbor":"s150","grampsxbt":"s151","77777777777777":"s152","woooooohooooo":"s153","gera_eth":"s154","bobius":"s155","airtightfish":"s156","lacostetn26":"s157","jxck_eth":"s158","ericceth":"s160","mispriced":"s161","kikaka10000":"s162","maximusfab1us":"s166","dumb_ape":"s167","wardsy0x":"s168","winnerx":"s169","x1x2":"s170","maisonghost":"s171","basedbroker":"s172","prewealthy":"s173","aurah":"s174","stinkysasha":"s175","kbz1":"s176","gr3gor14n":"s177","brox":"s178","10xjdog":"s179","rodotfun":"s180","muddy":"s181","thebiglong":"s182","exuro":"s183","shockedjs":"s184","legionyeni":"s185","good":"s186","mistystrictantelope":"s187","_veigarcrypto_xd":"s189","books":"s190","tassolago":"s191","teepanddestroy":"s192","manofwar":"s194","koyla_sol":"s195","takeiteasy":"s196","spicyperuvian_":"s197","t26x":"s198","ferbsol":"s199","tonyovo":"s200","captain_al_80":"s201","stoploss":"s202","hbutspecial":"s203","insentos":"s204","pius":"s205","ohmprovement":"s206","printgod":"s207","cryptojohnnyfap":"s208","deadass":"s211","quanterty":"s212","gnocity_":"s213","px_721":"s215","seikux":"s216","hehe":"s217","nervousfuzzylizard":"s218","cryptodjip":"s219","poorclick":"s220","aaabbbccc":"s221","osideus":"s222","newlowscore677777":"s223","downhorrndously":"s224","________________":"s225","0xforgivable":"s226","quotes":"s227","ocrxa":"s228","patrick33":"s229","vexrex23":"s230","999999999999999":"s231","chimpfone":"s232","katsucurryxbt":"s234","feanor_crypt":"s235","palequietherring":"s236","mino":"s237","scrooge":"s238","bigslime":"s239","toptickcrypto":"s240","xmediumrare":"s241","lay2000lbs":"s242","yogurt_eth":"s243","carlwheezor":"s244","frankneedsabeer":"s245","judee":"s246","charles":"s247","dictator":"s248","devilslayer1802":"s249","hasntpumpedyet":"s250","jikksol":"s251","zackory":"s252","ilillllliliilii":"s253","jlcryptohh":"s254","don999z":"s257","magica_conch":"s258","rebuild":"s259","zoomeroracle":"s260","finalearc":"s261","brrrgrrrz":"s262","lucasw99":"s263","arbiter":"s264","kusanagiyo_00":"s265","bleachsolana":"s266","degensaw":"s267","kobe":"s268","itackld":"s269","6foot4honda":"s270","0xsnibbler":"s272","brazen":"s273","altanxayan":"s274","maxxbiid":"s275","runitback":"s276","krazz":"s277","wizardcat":"s278","mickeymouse":"s279","quinn":"s280","nigayahu":"s281","casino1":"s282","jambalaya":"s283","allidoiswin":"s284","acetto":"s285","heiss_7":"s286","gluttony":"s288","jackson":"s289","theetherista":"s290","wildwilly":"s291","ashegan":"s292","macdegods":"s293","spyzer":"s294","qtags":"s295","shroom_daddy":"s296","paul":"s297","ishowmemecoins":"s298","basedshillbh":"s299","shownuniform08":"s300","zinc":"D","missoralways":"S","logjam":"W","killua":"F","sencrazy":"S","solo":"F","poorgoat🐂🀄️💛🐈":"W","rowdy":"S","rc":"D","solkcrow":"D","0xsun":"S","nobi":"S","lana":"S","smokξy":"F","frank":"D","pow🧲":"F","rune":"D","ozzy":"F","blknoiz06":"D","unipcs":"W","avast":"D","mr.mystery":"S","冷静冷静再冷静":"S","logan lim":"D"}');
  const FOMO_BOARD_LABEL = { a: '总榜', m: '30天', w: '7天', d: '24h' };
  const FOMO_FEED_RANK_BOARD = {
    all: { label: '总榜', short: '总' },
    '30d': { label: '30天', short: '30天' },
    '7d': { label: '7天', short: '7天' },
    '24h': { label: '24h', short: '24h' },
  };
  const FOMO_TIER_ICON = { W: '🐳', D: '🐬', F: '🐟', S: '🦐' };
  const FOMO_TIER_NAME = { W: '鲸', D: '海豚', F: '鱼', S: '虾' };

  function fomoBoardMark(handle) {
    const key = String(handle || '').trim().toLowerCase();
    if (!key) return null;
    const raw = FOMO_BOARD[key];
    if (!raw) return null;
    const board = raw.match(/^([awmd])(\d+)/);
    const smart = raw.match(/s(\d+)/);
    const kol = /k/.test(raw);
    const tier = (raw.match(/[WDFS]/) || [])[0];
    const text = [];
    const tip = [];
    if (tier) {
      text.push(FOMO_TIER_ICON[tier]);
      tip.push(`资金档 ${FOMO_TIER_NAME[tier]}`);
    }
    if (board) {
      text.push(`🏆${FOMO_BOARD_LABEL[board[1]]}#${board[2]}`);
      tip.push(`fomo ${FOMO_BOARD_LABEL[board[1]]}盈利榜第 ${board[2]} 名`);
    }
    if (smart) {
      if (!board) text.push(`🧠#${smart[1]}`);
      tip.push(`聪明钱榜第 ${smart[1]} 名`);
    }
    if (kol) {
      text.push('⭐');
      tip.push('在 KOL 名册');
    }
    if (!text.length) return null;
    return { text: text.join(''), title: tip.join(' · '), top: !!(board && Number(board[2]) <= 10) };
  }

  function attachFomoBoard(container, handle) {
    const mark = fomoBoardMark(handle);
    if (!mark) return;
    const chip = document.createElement('span');
    chip.className = `gdh-fomo__board${mark.top ? ' is-top' : ''}`;
    chip.textContent = mark.text;
    chip.title = mark.title;
    container.appendChild(chip);
  }

  /** 追踪流空间较窄，只显示优先级最高的名次：总榜 > 30天 > 7天 > 24h > 聪明钱。 */
  function fomoFeedRankMark(handle, liveBoard = '', liveRank = 0) {
    const liveMeta = FOMO_FEED_RANK_BOARD[String(liveBoard || '')];
    const liveValue = Math.trunc(Number(liveRank) || 0);
    if (liveMeta && liveValue > 0) {
      return {
        text: `${liveMeta.short}#${liveValue}`,
        title: `fomo ${liveMeta.label}盈利榜第 ${liveValue} 名`,
        top: liveValue <= 10,
      };
    }
    const key = String(handle || '').trim().replace(/^@/, '').toLowerCase();
    const raw = FOMO_BOARD[key];
    if (!raw) return null;
    const boardPriority = { a: 0, m: 1, w: 2, d: 3 };
    const boards = Array.from(raw.matchAll(/([awmd])(\d+)/g))
      .sort((left, right) => boardPriority[left[1]] - boardPriority[right[1]]);
    if (boards.length) {
      const [, type, value] = boards[0];
      const label = FOMO_BOARD_LABEL[type];
      return {
        text: `${type === 'a' ? '总' : label}#${value}`,
        title: `fomo ${label}盈利榜第 ${value} 名`,
        top: Number(value) <= 10,
      };
    }
    const smart = raw.match(/s(\d+)/);
    if (!smart) return null;
    return {
      text: `聪#${smart[1]}`,
      title: `聪明钱榜第 ${smart[1]} 名`,
      top: Number(smart[1]) <= 10,
    };
  }

  function attachFomoFeedRank(container, event) {
    const mark = fomoFeedRankMark(
      event?.handle || event?.name,
      event?.fomoRankBoard,
      event?.fomoRank,
    );
    if (!mark) return;
    const chip = document.createElement('span');
    chip.className = `gdh-fomofeed__rank${mark.top ? ' is-top' : ''}`;
    chip.textContent = mark.text;
    chip.title = mark.title;
    container.classList.add('has-rank');
    container.appendChild(chip);
  }

  function applyFomoFeedRankRows(rows) {
    const ranks = new Map();
    for (const row of (Array.isArray(rows) ? rows : []).slice(0, 500)) {
      if (!Array.isArray(row)) continue;
      const handle = String(row[0] || '').trim().replace(/^@+/, '').toLowerCase();
      const board = String(row[1] || '');
      const rank = Math.trunc(Number(row[2]) || 0);
      if (handle && FOMO_FEED_RANK_BOARD[board] && rank > 0) ranks.set(handle, { board, rank });
    }
    fomoFeedEvents = fomoFeedEvents.map((event) => {
      const handle = String(event?.handle || '').trim().replace(/^@+/, '').toLowerCase();
      const mark = ranks.get(handle);
      const { fomoRankBoard, fomoRank, fomoRankUpdatedAt, ...clean } = event;
      return mark ? { ...clean, fomoRankBoard: mark.board, fomoRank: mark.rank } : clean;
    });
    teardownFomoFeed();
    scheduleScan();
  }

  // ---- 观点翻译（Chrome 138+ 内置本地翻译，与 985monitor 同一套 API，全程在本机跑）----
  const fomoTrCache = new Map();
  const FOMO_TR_CACHE_MAX = 300;
  const fomoTranslators = new Map();
  let fomoDetector = null;
  let fomoTrQueue = [];
  let fomoTrRunning = false;
  let fomoTrGesture = false;
  let fomoTrNeedsGesture = false;
  let fomoTrStuck = false;
  let fomoTrProgress = 0;
  const fomoTrPendingLangs = new Set();
  const FOMO_TR_STUCK_MS = 15000;

  /** 浏览器分支：Edge 与 Chrome 的接口一样，但可用性和设置入口不同，提示要分开写。 */
  function browserKind() {
    try {
      const brands = navigator.userAgentData?.brands || [];
      if (brands.some((b) => /Microsoft Edge/i.test(b.brand))) return 'edge';
    } catch {
      // 老浏览器没有 userAgentData
    }
    return / Edg\//.test(navigator.userAgent) ? 'edge' : 'chrome';
  }

  /** 把「译」按钮的样子和当前状态对齐（含"需要点一下下载语言包"这种中间态）。 */
  function syncFomoTrButton() {
    const btn = fomoPanelEl && fomoPanelEl.querySelector('.gdh-fomo__tr');
    if (!btn) return;
    const supported = !!fomoTrApi();
    const edge = browserKind() === 'edge';
    const downloading = fomoTrProgress > 0 && fomoTrProgress < 100;
    btn.classList.toggle('is-on', supported && settings.fomoTranslate && !fomoTrNeedsGesture && !fomoTrStuck);
    btn.classList.toggle('is-off', !supported || fomoTrStuck);
    btn.classList.toggle('is-wait', supported && settings.fomoTranslate && (fomoTrNeedsGesture || downloading));
    btn.textContent = downloading ? `${fomoTrProgress}%` : '译';

    if (!supported) {
      btn.title = edge
        ? '当前 Edge 没有提供内置本地翻译接口（需较新版本的 Edge）'
        : '当前浏览器不支持内置本地翻译（需 Chrome 138+）';
    } else if (fomoTrStuck) {
      // Edge 实测会出现「说能下、但一直不动」的情况，如实说明而不是让按钮空转
      btn.title = edge
        ? 'Edge 的内置翻译接口有响应，但语言包迟迟没就绪（多为本机翻译模型未启用/未下载）。'
          + '可在 Edge 设置里检查翻译相关开关后点这里重试；也可以直接关掉翻译。'
        : '语言包一直没下下来，点这里重试；多次不行可先关掉翻译。';
    } else if (downloading) {
      btn.title = `正在下载中文语言包 ${fomoTrProgress}%（只需一次）`;
    } else if (fomoTrNeedsGesture && settings.fomoTranslate) {
      btn.title = '点一下开始下载中文语言包（只需一次，之后自动翻译）';
    } else if (settings.fomoTranslate) {
      btn.title = '关闭翻译（原文下方的译文会移除）';
    } else {
      btn.title = '在原文下方补上中文翻译（本机翻译，内容不外传）';
    }
  }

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

  /** 必须在点击事件的同步调用栈里执行 create()，否则首次下载语言包会被浏览器拒绝。 */
  function primeFomoTranslatorFromGesture(lang) {
    const api = fomoTrApi();
    if (!api || !lang || lang === 'zh' || fomoTranslators.has(lang)) return;
    try {
      const pending = api.create({ sourceLanguage: lang, targetLanguage: 'zh' })
        .then((instance) => {
          fomoTranslators.set(lang, instance);
          fomoTrPendingLangs.delete(lang);
          fomoTrNeedsGesture = false;
          syncFomoTrButton();
          return instance;
        })
        .catch(() => {
          fomoTranslators.delete(lang);
          fomoTrPendingLangs.add(lang);
          fomoTrNeedsGesture = true;
          syncFomoTrButton();
          return null;
        });
      fomoTranslators.set(lang, pending);
    } catch {
      fomoTrPendingLangs.add(lang);
      fomoTrNeedsGesture = true;
      syncFomoTrButton();
    }
  }

  function primeVisibleFomoTranslators() {
    const nodes = fomoPanelEl?.querySelectorAll('.gdh-fomo__text, .gdh-fomo__htext') || [];
    const langs = new Set(['en', ...fomoTrPendingLangs]);
    nodes.forEach((node) => {
      const lang = fomoFallbackLang(fomoForeignProbe(node.textContent));
      if (lang) langs.add(lang);
    });
    langs.forEach(primeFomoTranslatorFromGesture);
  }

  async function fomoTranslatorFor(lang) {
    if (fomoTranslators.has(lang)) return fomoTranslators.get(lang);
    const api = fomoTrApi();
    if (!api) return null;
    // 语言包没下过时，create() 必须发生在用户手势里，否则浏览器直接拒绝。
    // 默认开启的情况下首屏拿不到手势，所以先探可用性，缺包就等用户点一下「译」。
    let availability = 'available';
    try {
      if (typeof api.availability === 'function') {
        availability = String(await api.availability({ sourceLanguage: lang, targetLanguage: 'zh' }) || 'available');
      }
    } catch {
      availability = 'available';
    }
    if (availability === 'unavailable') {
      fomoTranslators.set(lang, null);
      return null;
    }
    if (availability !== 'available' && !fomoTrGesture) {
      fomoTrPendingLangs.add(lang);
      fomoTrNeedsGesture = true;
      syncFomoTrButton();
      return null;
    }
    // Edge 实测：availability() 会说 downloadable，但 create() 可能一直挂着——
    // 不返回、不报错、也不发任何 downloadprogress。没有超时的话「译」会永远停在待点状态。
    // 用「有没有收到下载进度」来区分「真在下载」和「悄悄卡住」：收到进度就耐心等，
    // 一直没进度就判定为卡住并按浏览器给出对应说明。
    let sawProgress = false;
    let create;
    try {
      create = api.create({
        sourceLanguage: lang,
        targetLanguage: 'zh',
        monitor(m) {
          try {
            m.addEventListener('downloadprogress', (event) => {
              sawProgress = true;
              fomoTrProgress = Math.round((Number(event.loaded) || 0) * 100);
              syncFomoTrButton();
            });
          } catch {
            // 该浏览器不支持进度回调
          }
        },
      });
    } catch {
      fomoTrPendingLangs.add(lang);
      fomoTrNeedsGesture = true;
      syncFomoTrButton();
      return null;
    }
    const stuck = new Promise((resolve) => {
      const tick = () => {
        if (sawProgress) return void window.setTimeout(tick, 5000);
        resolve('stuck');
      };
      window.setTimeout(tick, FOMO_TR_STUCK_MS);
    });
    let translator;
    try {
      translator = await Promise.race([create, stuck]);
    } catch {
      fomoTrPendingLangs.add(lang);
      fomoTrNeedsGesture = true;
      syncFomoTrButton();
      return null;
    }
    if (translator === 'stuck') {
      fomoTrPendingLangs.add(lang);
      fomoTrStuck = true;
      fomoTrNeedsGesture = false;
      syncFomoTrButton();
      return null;
    }
    fomoTrStuck = false;
    fomoTrProgress = 0;
    fomoTranslators.set(lang, translator);
    fomoTrPendingLangs.delete(lang);
    fomoTrNeedsGesture = false;
    syncFomoTrButton();
    return translator;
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

  /** 开关切换后重刷当前列表：开则翻译，关则还原原文。 */
  function refreshFomoTranslations() {
    if (!fomoPanelEl) return;
    const nodes = fomoPanelEl.querySelectorAll('.gdh-fomo__text, .gdh-fomo__htext');
    if (!settings.fomoTranslate) {
      fomoTrQueue = [];
      fomoPanelEl.querySelectorAll('.gdh-fomo__zh').forEach((el) => el.remove());
      return;
    }
    nodes.forEach((el) => queueFomoTranslate(el, el.textContent));
  }

  // ---- 持仓者的 7 天盈亏标记 ----
  // 分档同时看金额和收益率，取较低的一档：大户小赚不算高手，小号翻倍也不算大神。
  const FOMO_TIERS = [
    { icon: '💀', label: '重亏' },
    { icon: '🔴', label: '亏损' },
    { icon: '⚪', label: '持平' },
    { icon: '🟢', label: '盈利' },
    { icon: '🔥', label: '顶级' },
  ];

  function fomoTier(pnl, equity) {
    const abs = pnl >= 5e4 ? 4 : pnl >= 5e3 ? 3 : pnl > -5e3 ? 2 : pnl > -5e4 ? 1 : 0;
    // 仓位太小时比例噪音大（几百美元的号能刷出夸张百分比），只按金额定档
    if (!(equity > 100)) return abs;
    const rate = (pnl / equity) * 100;
    const pct = rate >= 30 ? 4 : rate >= 5 ? 3 : rate > -5 ? 2 : rate > -30 ? 1 : 0;
    return Math.min(abs, pct);
  }

  // fomo 的盈亏快照逐小时一份，成功结果缓存 1 小时；失败只压 2 分钟，免得一次抖动挂一小时「—」
  const FOMO_PNL_TTL = 60 * 60 * 1000;
  const FOMO_PNL_FAIL_TTL = 2 * 60 * 1000;
  const FOMO_PNL_TOP = 10;
  const FOMO_PNL_CACHE_MAX = 300;
  const fomoPnlCache = new Map();
  let fomoPnlQueue = [];
  let fomoPnlActive = 0;
  let fomoPnlObserver = null;

  function paintFomoTag(el, data) {
    const pnl = Number(data?.pnl);
    if (!data?.ok || !Number.isFinite(pnl)) {
      el.className = 'gdh-fomo__tag is-none';
      el.textContent = '—';
      el.title = data?.reason === 'expired' ? 'fomo 登录态已过期'
        : data?.reason === 'budget-limited' ? '本小时访问 fomo 的次数已到上限，稍后再查'
        : '暂无 7 天盈亏数据';
      return;
    }
    const equity = Number(data.equity) || 0;
    const tier = fomoTier(pnl, equity);
    const meta = FOMO_TIERS[tier];
    const rate = equity > 100 ? (pnl / equity) * 100 : NaN;
    el.className = `gdh-fomo__tag is-t${tier}`;
    el.textContent = `${meta.icon} ${pnl >= 0 ? '+' : ''}${fomoUsd(pnl) || '$0'}`;
    el.title = Number.isFinite(rate)
      ? `${meta.label} · 7天盈亏 ${pnl >= 0 ? '+' : ''}${fomoUsd(pnl)}（${rate > 0 ? '+' : ''}${rate.toFixed(1)}%）· 组合 ${fomoUsd(equity)}`
      : `${meta.label} · 7天盈亏 ${pnl >= 0 ? '+' : ''}${fomoUsd(pnl)}`;
  }

  function pumpFomoPnl() {
    while (fomoPnlActive < 4 && fomoPnlQueue.length) {
      const job = fomoPnlQueue.shift();
      if (!job.el.isConnected) continue;
      fomoPnlActive += 1;
      chrome.runtime.sendMessage({ type: 'fomo-user-pnl', payload: { userId: job.userId } })
        .then((res) => {
          setBoundedMap(fomoPnlCache, job.userId, { at: Date.now(), data: res }, FOMO_PNL_CACHE_MAX);
          if (job.el.isConnected) paintFomoTag(job.el, res);
        })
        .catch(() => {})
        .finally(() => { fomoPnlActive -= 1; pumpFomoPnl(); });
    }
  }

  /** 持仓金额最大的前 N 人（自己排序，不依赖接口返回顺序）。 */
  function fomoPnlTopUids(items) {
    return new Set(items
      .map((item) => ({
        uid: fomoUser(item)?.id,
        value: Number(item?.value ?? deepPick(item, /(position|value|balance)(usd)?$/i, 'number')) || 0,
      }))
      .filter((row) => row.uid)
      .sort((a, b) => b.value - a.value)
      .slice(0, FOMO_PNL_TOP)
      .map((row) => String(row.uid)));
  }

  /** 只给滚到可见的行取数，同一用户 1 小时内不重复请求。 */
  function watchFomoTag(el, userId) {
    const hit = fomoPnlCache.get(userId);
    if (hit && Date.now() - hit.at < (hit.data?.ok ? FOMO_PNL_TTL : FOMO_PNL_FAIL_TTL)) return void paintFomoTag(el, hit.data);
    if (!fomoPnlObserver) return;
    el.dataset.gdhUid = userId;
    fomoPnlObserver.observe(el);
  }

  function resetFomoTagObserver(root) {
    if (fomoPnlObserver) fomoPnlObserver.disconnect();
    fomoPnlQueue = [];
    fomoPnlObserver = new IntersectionObserver((entries, obs) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        obs.unobserve(e.target);
        const userId = e.target.dataset.gdhUid;
        if (userId) fomoPnlQueue.push({ el: e.target, userId });
      }
      pumpFomoPnl();
    }, { root, rootMargin: '120px' });
  }

  /** Holders 表：交易者 / 持仓 / 盈亏 / 平均入场 / 观点 */
  function renderFomoHolders(list, items) {
    list.replaceChildren();
    if (!items.length) {
      const empty = document.createElement('div');
      empty.className = 'gdh-fomo__empty';
      empty.textContent = '暂无持仓者';
      return void list.appendChild(empty);
    }
    resetFomoTagObserver(list);
    const shown = items.slice(0, 60);
    // 7 天盈亏每人要单独打一次 fomo：默认关闭，打开后也只查持仓最大的 10 人
    const pnlUids = settings.enableFomoHolderPnl === true ? fomoPnlTopUids(shown) : new Set();
    for (const item of shown) {
      const row = document.createElement('div');
      row.className = 'gdh-fomo__hrow';

      const who = document.createElement('div');
      who.className = 'gdh-fomo__hwho';
      const avatarUrl = holderAvatar(item);
      if (avatarUrl) {
        const img = document.createElement('img');
        img.className = 'gdh-fomo__avatar';
        img.src = avatarUrl;
        img.alt = '';
        img.referrerPolicy = 'no-referrer';
        who.appendChild(img);
      }
      const name = document.createElement('strong');
      name.className = 'gdh-fomo__name';
      name.textContent = holderName(item);
      who.appendChild(name);
      attachFomoBoard(who, fomoUser(item)?.userHandle);

      if (settings.mergeFomoHolders !== false) {
        const rankEl = buildRankBadge(holderTokenAmount(item));
        if (rankEl) who.appendChild(rankEl);
      }

      const uid = fomoUser(item)?.id;
      if (uid && pnlUids.has(String(uid))) {
        const tag = document.createElement('span');
        tag.className = 'gdh-fomo__tag is-loading';
        tag.textContent = '…';
        tag.title = '7 天盈亏加载中';
        who.appendChild(tag);
        watchFomoTag(tag, String(uid));
      }

      const hold = fomoDur(item?.averageHoldTimeSeconds)
        || deepPick(item, /hold(ing)?(time|duration|period)|avghold/i, 'string');
      if (hold) {
        const h = document.createElement('span');
        h.className = 'gdh-fomo__hhold';
        h.textContent = String(hold).slice(0, 14);
        who.appendChild(h);
      }
      row.appendChild(who);

      const nums = document.createElement('div');
      nums.className = 'gdh-fomo__hnums';

      // fomo 的口径：有实时价就用 humanAmount×价格，否则用 value（这里没有价格，直接取 value）
      const posUsd = Number(item?.value ?? deepPick(item, /(position|value|balance)(usd)?$/i, 'number'));
      const posEl = document.createElement('span');
      posEl.className = 'gdh-fomo__hpos';
      posEl.textContent = Number.isFinite(posUsd) && posUsd > 0 ? fomoUsd(posUsd) : '—';
      nums.appendChild(posEl);

      const pnl = Number(item?.pnl ?? item?.realizedPnl ?? deepPick(item, /(pnl|profit)(usd)?$/i, 'number'));
      const pnlEl = document.createElement('span');
      pnlEl.className = 'gdh-fomo__hpnl';
      if (Number.isFinite(pnl) && pnl !== 0) {
        pnlEl.classList.add(pnl >= 0 ? 'is-up' : 'is-down');
        // fomo 没有现成的百分比字段，是用 pnl / costBasis 算出来的
        const basis = Number(item?.costBasis);
        const pct = Number.isFinite(basis) && basis > 0 ? (pnl / basis) * 100 : NaN;
        pnlEl.textContent = Number.isFinite(pct) && pct !== 0
          ? `${pnl >= 0 ? '+' : ''}${fomoUsd(pnl)} (${pct > 0 ? '+' : ''}${pct.toFixed(1)}%)`
          : `${pnl >= 0 ? '+' : ''}${fomoUsd(pnl)}`;
      } else {
        pnlEl.textContent = '—';
      }
      nums.appendChild(pnlEl);

      // fomo 的 Avg. entry 列是「均价×总供应量」的市值，这里拿不到总供应量，直接显示均价
      const entryEl = document.createElement('span');
      entryEl.className = 'gdh-fomo__hentry';
      entryEl.textContent = fomoPrice(item?.averageEntryPrice)
        || fomoPrice(deepPick(item, /(entry|average).*(price)/i, 'number')) || '—';
      nums.appendChild(entryEl);
      row.appendChild(nums);

      const thesis = String(item?.comment?.comment
        || deepPick(item, /(thesis|content|message|note|comment)/i, 'string') || '').trim();
      if (thesis) {
        const t = document.createElement('div');
        t.className = 'gdh-fomo__htext';
        t.textContent = thesis;
        row.appendChild(t);
        queueFomoTranslate(t, thesis);
      }
      list.appendChild(row);
    }
  }

  function renderFomoItems(list, items, kind) {
    if (kind === 'holders') return renderFomoHolders(list, items);
    list.replaceChildren();
    if (!items.length) {
      const empty = document.createElement('div');
      empty.className = 'gdh-fomo__empty';
      empty.textContent = kind === 'thesis' ? '还没有人发表观点' : '暂无交易';
      list.appendChild(empty);
      return;
    }
    for (const item of items.slice(0, 50)) {
      const row = document.createElement('div');
      row.className = 'gdh-fomo__item';

      const head = document.createElement('div');
      head.className = 'gdh-fomo__head';
      const avatarUrl = holderAvatar(item);
      if (avatarUrl) {
        const img = document.createElement('img');
        img.className = 'gdh-fomo__avatar';
        img.src = avatarUrl;
        img.alt = '';
        img.referrerPolicy = 'no-referrer';
        head.appendChild(img);
      }
      const name = document.createElement('strong');
      name.className = 'gdh-fomo__name';
      name.textContent = holderName(item);
      head.appendChild(name);
      attachFomoBoard(head, fomoUser(item)?.userHandle);

      // fomo 口径：已平仓看已实现，未平仓看已实现+未实现
      const trade = item?.authorTrade;
      const pnl = Number(trade
        ? (trade.closedAt ? trade.realizedPnlUsd : (trade.realizedPnlUsd || 0) + (trade.unrealizedPnlUsd || 0))
        : (item?.pnlChange ?? deepPick(item, /(pnl|profit)(usd)?$/i, 'number')));
      if (Number.isFinite(pnl) && pnl !== 0) {
        const pnlEl = document.createElement('span');
        pnlEl.className = `gdh-fomo__pnl ${pnl >= 0 ? 'is-up' : 'is-down'}`;
        pnlEl.textContent = fomoUsd(pnl);
        head.appendChild(pnlEl);
      }
      const sizeUsd = Number(trade?.usdValue
        ?? item?.positionUsd ?? deepPick(item, /(amount|size|value|position)(usd)?$/i, 'number'));
      if (Number.isFinite(sizeUsd) && sizeUsd > 0) {
        const sz = document.createElement('span');
        sz.className = 'gdh-fomo__size';
        sz.textContent = fomoUsd(sizeUsd);
        head.appendChild(sz);
      }
      const time = document.createElement('span');
      time.className = 'gdh-fomo__time';
      time.textContent = fomoAgo(pick(item, ['createdAt', 'timestamp', 'createdTime', 'time'])
        || deepPick(item, /(createdat|created_at|timestamp|time)$/i, 'number'));
      head.appendChild(time);
      row.appendChild(head);

      // 观点正文在 item.comment.comment
      const text = String(item?.comment?.comment
        || deepPick(item, /(thesis|content|text|body|message|note)/i, 'string') || '').trim();
      if (text) {
        const body = document.createElement('div');
        body.className = 'gdh-fomo__text';
        body.textContent = text;
        row.appendChild(body);
        queueFomoTranslate(body, text);
      }
      list.appendChild(row);
    }
  }

  /** 令牌状态一句话：没有 / 还有多久过期 / 过期多久了。 */
  function describeFomoToken(stored) {
    if (!stored?.token) return { cls: 'is-bad', text: '尚未取到登录态' };
    const exp = Number(stored.exp) || 0;
    const got = formatRelTime(stored.at || Date.now());
    if (!exp) return { cls: 'is-ok', text: `已取到（${got}）` };
    const left = exp - Date.now();
    if (left <= 0) return { cls: 'is-bad', text: `已过期（${formatRelTime(exp)}过期，${got}取到）` };
    const mins = Math.round(left / 60000);
    return {
      cls: 'is-ok',
      text: `有效，约 ${mins >= 60 ? `${Math.round(mins / 60)} 小时` : `${mins} 分钟`}后过期${stored.renewed ? '（自动续期）' : ''}`,
    };
  }

  /** 拿不到数据时给一份能照着做完的引导，而不是只报一句错。 */
  async function buildFomoErrorBox(res) {
    const box = document.createElement('div');
    box.className = 'gdh-fomo__guide';
    let stored = null;
    try {
      const got = await chrome.storage.local.get('fomoToken');
      stored = got?.fomoToken || null;
    } catch {
      // 扩展上下文失效
    }
    const reason = res?.reason || 'unknown';
    // 令牌过期先自救：让后台用 refresh 换一张新的，成了就重载，别急着叫人重新登录。
    // 每个面板会话只自救一次，避免续不动时反复打接口。
    if (reason === 'expired' && !fomoSelfHealTried) {
      fomoSelfHealTried = true;
      chrome.runtime.sendMessage({ type: 'fomo-force-refresh' })
        .then((r) => { if (r?.ok) { fomoLoadedKey = ''; fomoErrKey = ''; loadFomoData(true); } })
        .catch(() => {});
    }
    const needLogin = reason === 'no-token' || reason === 'expired';

    const title = document.createElement('div');
    title.className = 'gdh-fomo__gtitle';
    const why = document.createElement('div');
    why.className = 'gdh-fomo__gwhy';

    if (reason === 'no-token') {
      title.textContent = '差一步：需要你的 fomo 登录态';
      why.textContent = 'fomo 的持仓者和观点接口必须带登录令牌。插件会自己去你已登录的 fomo 页面读，你不用复制粘贴任何东西。';
    } else if (reason === 'expired') {
      title.textContent = 'fomo 登录态过期了';
      why.textContent = stored?.refresh
        ? '尚未取得页面 SDK 的新令牌；不代表账号被退出。请先打开 FOMO 应用页确认登录，插件会自动重新同步。'
        : '请打开 FOMO 应用页确认登录状态，插件只读取页面 SDK 续出的令牌，不需要手动复制。';
    } else if (reason === 'rate-limited') {
      const minutes = Math.max(1, Math.ceil(Number(res?.retryAfterMs || 0) / 60000));
      title.textContent = 'fomo 暂时限流，插件已停止请求';
      why.textContent = `约 ${minutes} 分钟后会自动恢复；冷却期间点重试也不会继续访问 fomo，避免把限流时间越拖越长。`;
    } else if (reason === 'budget-limited') {
      const minutes = Math.max(1, Math.ceil(Number(res?.retryAfterMs || 0) / 60000));
      title.textContent = '本小时访问 fomo 的次数已到上限';
      why.textContent = `插件给每小时的 fomo 请求设了上限，免得账号被风控；约 ${minutes} 分钟后自动恢复，期间点重试也不会访问 fomo。`;
    } else if (reason === 'blocked') {
      title.textContent = '被 fomo 的风控挡了';
      why.textContent = `请求返回 ${res?.status || 403}（Cloudflare）。多半是短时间请求太密，等一会儿再点重试；一直这样就截图发我。`;
    } else if (reason === 'network') {
      title.textContent = '网络没通';
      why.textContent = `${String(res?.message || '请求失败').slice(0, 60)}。检查代理/网络后点重试。`;
    } else {
      title.textContent = `加载失败（${reason}${res?.status ? ' / ' + res.status : ''}）`;
      why.textContent = String(res?.message || '把这一行截图发我即可定位。').slice(0, 90);
    }
    box.append(title, why);

    if (needLogin) {
      const steps = document.createElement('ol');
      steps.className = 'gdh-fomo__steps';
      [
        ['点下面的按钮打开 fomo', '会在新标签页打开 fomo.family'],
        ['确认已登录', '没登录就先登录；已登录的话按一次 F5 刷新'],
        ['点右上角头像进自己的主页', '也就是持仓那一页，令牌在这页最稳定'],
        ['切回这个标签页', '插件会自动接上，不用手动点重试'],
      ].forEach(([main, sub]) => {
        const li = document.createElement('li');
        const b = document.createElement('b');
        b.textContent = main;
        const s = document.createElement('span');
        s.textContent = sub;
        li.append(b, s);
        steps.appendChild(li);
      });
      box.appendChild(steps);
    }

    const state = document.createElement('div');
    const desc = describeFomoToken(stored);
    state.className = `gdh-fomo__gstate ${desc.cls}`;
    state.textContent = `登录态：${desc.text}`;
    box.appendChild(state);

    const actions = document.createElement('div');
    actions.className = 'gdh-fomo__gacts';

    if (needLogin) {
      const link = document.createElement('a');
      link.className = 'gdh-fomo__gopen';
      link.href = 'https://fomo.family/';
      link.target = '_blank';
      link.rel = 'noreferrer';
      link.textContent = '打开 fomo 并登录 →';
      link.addEventListener('click', (event) => {
        event.preventDefault();
        window.open('https://fomo.family/r/Unipioneer', '_blank', 'noopener,noreferrer');
      });
      actions.appendChild(link);
    }

    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'gdh-fomo__retry';
    retry.textContent = '重试';
    retry.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      fomoLoadedKey = '';
      fomoErrKey = '';
      loadFomoData(true);
    });
    actions.appendChild(retry);
    box.appendChild(actions);
    return box;
  }

  // ---- 浮窗顶部的 fomo 数据统计 ----
  // 持有人数 / thesis 条数来自两个接口的总数；持仓占比 = 已加载持仓量之和 ÷ 链上总供应量。
  // 只能看到前 N 名持仓者，所以占比标「≥」——这是下界，不是精确值。
  let fomoStats = { key: '', holders: null, thesisCount: null, supply: 0, updatedAt: 0 };
  let fomoSupplyLoadingKey = '';
  let fomoHeaderRequest = { key: '', at: 0, loading: false };
  let fomoSelfHealTried = false;

  function fomoStatBlock(label, value, sub, accent) {
    const box = document.createElement('div');
    box.className = 'gdh-fomo__stat';
    const l = document.createElement('div');
    l.className = 'gdh-fomo__stat-label';
    l.textContent = label;
    const v = document.createElement('div');
    v.className = `gdh-fomo__stat-value${accent ? ' is-accent' : ''}`;
    v.textContent = value;
    const sEl = document.createElement('div');
    sEl.className = 'gdh-fomo__stat-sub';
    sEl.textContent = sub;
    box.append(l, v, sEl);
    return box;
  }

  /**
   * 一个持仓者持有的代币数量（人类可读口径）。
   * 之前只裸取 humanAmount —— fomo 换个字段名或多包一层，这里就是 undefined，
   * 于是分子归零、占比整个算不出来（"很多币没有持仓占比"就是这么来的）。
   * 现在三级兜底：本名 → 深度找同义字段 → 用持仓金额÷单价反推。
   */
  function holderTokenAmount(item) {
    const direct = Number(item?.humanAmount);
    if (Number.isFinite(direct) && direct > 0) return direct;

    const found = deepPick(item, /^(human_?amount|token_?amount|amount|balance|quantity|qty|size)$/i, 'number');
    if (Number.isFinite(found) && found > 0) return found;

    // 金额 ÷ 单价：两者都是 fomo 自己给的，口径一致
    const usd = Number(item?.value ?? deepPick(item, /(position|value|balance)(usd)?$/i, 'number'));
    const price = Number(item?.priceUsd ?? item?.price
      ?? deepPick(item, /^(price|price_?usd|token_?price)$/i, 'number'));
    if (Number.isFinite(usd) && usd > 0 && Number.isFinite(price) && price > 0) return usd / price;
    return 0;
  }

  function fomoHoldingSummary() {
    const h = fomoStats.holders;
    if (!h) return null;

    const loaded = h.items.length;
    const total = Number.isFinite(h.total) && h.total > 0 ? h.total : loaded;
    const sumUsd = h.items.reduce((a, x) => a + (Number(x?.value) || 0), 0);
    const sumAmt = h.items.reduce((a, x) => a + holderTokenAmount(x), 0);
    const pct = fomoStats.supply > 0 ? (sumAmt / fomoStats.supply) * 100 : NaN;
    return { loaded, total, sumUsd, sumAmt, pct, lowerBound: loaded < total };
  }

  function renderFomoStats() {
    if (!fomoPanelEl) return;
    const box = fomoPanelEl.querySelector('.gdh-fomo__stats');
    if (!box) return;
    const summary = fomoHoldingSummary();
    if (!summary) return void box.replaceChildren();

    const thesis = Number.isFinite(fomoStats.thesisCount)
      ? `${fomoStats.thesisCount} 条观点` : '—';
    const pctText = holdingShareText(summary.pct, summary.lowerBound) || '—';
    const sub = `合计 ${fomoUsd(summary.sumUsd) || '$0'} · ${summary.loaded}/${summary.total}`;

    box.replaceChildren(
      fomoStatBlock('Fomo 持有人数', summary.total.toLocaleString('en-US'), thesis, false),
      fomoStatBlock('Fomo 持仓占比', pctText, sub, true),
    );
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

  function renderTokenHeaderBadges() {
    renderTokenMarkedBadge();
    const route = currentTokenRoute();
    // fomo 占比徽章改挂到底池徽章那一行（BaseInfoBar 下面那条 .gdh-token-detail-badges），
    // 不再塞进标题行——标题行是横向 flex，徽章一多就把币名挤没了。
    let detail = tokenDetailBadgeRow(false);
    document.querySelectorAll('.gdh-token-header-badges').forEach((node) => {
      if (node.parentElement !== detail) node.remove();
    });
    if (!route) return;

    const statKey = `${route.chain}|${route.address}`;
    const summary = fomoStats.key === statKey ? fomoHoldingSummary() : null;
    const fomoShare = settings.enableFomoShareBadge !== false && summary
      ? holdingShareText(summary.pct, summary.lowerBound) : '';
    if (!fomoShare) return void detail?.querySelector(':scope > .gdh-token-header-badges')?.remove();
    detail ||= tokenDetailBadgeRow();
    if (!detail) return;
    let host = detail.querySelector(':scope > .gdh-token-header-badges');
    if (!host) {
      host = document.createElement('span');
      host.className = 'gdh-token-header-badges';
      detail.appendChild(host);
    }

    let fomoBadge = host.querySelector(':scope > .gdh-token-header-fomo');
    if (!fomoBadge) {
      fomoBadge = document.createElement('span');
      fomoBadge.className = 'gdh-token-header-stat gdh-token-header-fomo';
      host.prepend(fomoBadge);
    }
    const text = `fomo ${fomoShare}`;
    if (fomoBadge.textContent !== text) fomoBadge.textContent = text;
    const title = [
      `Fomo 持仓占比：${fomoShare}`,
      `已加载 ${summary.loaded}/${summary.total} 位持仓者，合计 ${fomoUsd(summary.sumUsd) || '$0'}`,
      summary.lowerBound ? '当前只取得前排持仓者，因此该值是下界。' : '',
    ].filter(Boolean).join('\n');
    if (fomoBadge.title !== title) fomoBadge.title = title;
  }

  async function loadFomoHeaderStats(route) {
    if (!route || settings.enableFomoShareBadge === false) return;
    const statKey = `${route.chain}|${route.address}`;
    if (fomoStats.key !== statKey) {
      fomoStats = { key: statKey, holders: null, thesisCount: null, supply: 0, updatedAt: 0 };
      fomoSelfHealTried = false;
    }
    const now = Date.now();
    if (fomoHeaderRequest.loading && fomoHeaderRequest.key === statKey) return;
    if (fomoStats.holders && now - fomoStats.updatedAt < FOMO_REFRESH_MS) return;
    if (fomoHeaderRequest.key === statKey && now - fomoHeaderRequest.at < FOMO_REFRESH_MS) return;
    if (fomoLoading && fomoTab === 'holders') return;

    fomoHeaderRequest = { key: statKey, at: now, loading: true };
    try {
      const res = await chrome.runtime.sendMessage({
        type: 'fomo-token-feed',
        payload: { tokenAddress: route.address, networkId: route.networkId, kind: 'holders' },
      }).catch(() => null);
      if (!res?.ok || fomoStats.key !== statKey) return;
      fomoStats.holders = { items: res.items || [], total: Number(res.total) };
      fomoStats.updatedAt = Date.now();
      loadFomoSupply(route);
      renderFomoStats();
      renderTokenHeaderBadges();
    } finally {
      if (fomoHeaderRequest.key === statKey) fomoHeaderRequest.loading = false;
    }
  }

  function scanTokenHeaderBadges() {
    const route = currentTokenRoute();
    if (!route) {
      document.querySelectorAll('.gdh-token-header-badges').forEach((node) => node.remove());
      clearNativePoolBadge();
      tokenDetailBadgeRow(false);
      return;
    }
    renderTokenHeaderBadges();
    renderNativePoolBadge(route);
    loadFomoHeaderStats(route);
  }

  async function loadFomoSupply(route) {
    const statKey = `${route.chain}|${route.address}`;
    if (fomoStats.supply > 0 || fomoSupplyLoadingKey === statKey) return;
    fomoSupplyLoadingKey = statKey;
    try {
      let supply = 0;
      const apiQuery = gmgnApiQuery();
      if (apiQuery) {
        try {
          // 必须在 gmgn.ai 页面上下文请求：同一接口从扩展后台跨源访问会被
          // Cloudflare 拦截，Robinhood / Solana 又没有可用的 RPC 总量兜底。
          const res = await fetch(`https://gmgn.ai/api/v1/mutil_window_token_info?${apiQuery}`, {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chain: route.chain, addresses: [route.address] }),
          });
          const body = await res.json().catch(() => null);
          const item = body?.data?.[0];
          const raw = item?.total_supply ?? item?.max_supply ?? item?.circulating_supply;
          const value = Number(raw);
          if (res.ok && body?.code === 0 && Number.isFinite(value) && value > 0) supply = value;
        } catch {
          // 交给后台 RPC 兜底
        }
      }

      if (!supply) {
        const fallback = await chrome.runtime.sendMessage({
          type: 'token-supply',
          payload: { chain: route.chain, address: route.address, rpc: settings.flapRpc || '', apiQuery },
        }).catch(() => null);
        if (fallback?.ok && fallback.supply > 0) supply = Number(fallback.supply);
      }

      // SPA 可能已切到另一枚代币，旧请求不能回写新面板。
      if (supply > 0 && fomoStats.key === statKey) {
        fomoStats.supply = supply;
        renderFomoStats();
        renderTokenHeaderBadges();
      }
    } finally {
      if (fomoSupplyLoadingKey === statKey) fomoSupplyLoadingKey = '';
    }
  }

  async function loadFomoData(force) {
    const route = currentTokenRoute();
    if (!route || !fomoPanelEl) return;
    // 折叠态只显示持有人数 / 持仓占比：只拉持仓者，不再定时拉观点或交易列表。
    // 看面板自己的 class 而不是设置值——别的标签页切换折叠时，本页面板不会跟着变。
    const folded = fomoPanelEl.classList.contains('is-folded');
    const kind = folded ? 'holders' : fomoTab;
    const key = `${kind}|${route.chain}|${route.address}`;
    if (!force && key === fomoLoadedKey) return;
    // 出错时不设 fomoLoadedKey，于是每个扫描周期都会重来一遍「清空→加载中→错误框」，
    // 看起来就是整块一直在闪。失败后压一段冷却，期间只有手动重试/换页/令牌到位才再打。
    if (!force && key === fomoErrKey && Date.now() - fomoErrAt < FOMO_ERR_COOLDOWN) return;
    if (fomoLoading) return;
    fomoLoading = true;
    const list = fomoPanelEl.querySelector('.gdh-fomo__list');
    const keepingGuide = key === fomoErrKey && list.querySelector('.gdh-fomo__guide');
    if (key !== fomoLoadedKey && !keepingGuide) {
      list.replaceChildren();
      const loading = document.createElement('div');
      loading.className = 'gdh-fomo__empty';
      loading.textContent = '加载中…';
      list.appendChild(loading);
    }
    try {
      const res = await chrome.runtime.sendMessage({
        type: 'fomo-token-feed',
        payload: { tokenAddress: route.address, networkId: route.networkId, kind },
      });
      if (!fomoPanelEl) return;
      if (res?.ok) {
        fomoLoadedKey = key;
        fomoErrKey = '';
        if (!folded) fomoLastItems = res.items || [];
        const statKey = `${route.chain}|${route.address}`;
        if (fomoStats.key !== statKey) {
          fomoStats = { key: statKey, holders: null, thesisCount: null, supply: 0, updatedAt: 0 };
          fomoSelfHealTried = false;
        }
        if (kind === 'holders') {
          fomoStats.holders = { items: res.items || [], total: Number(res.total) };
          fomoStats.updatedAt = Date.now();
        }
        if (kind === 'thesis') fomoStats.thesisCount = (res.items || []).length;
        loadFomoSupply(route);
        renderFomoStats();
        renderTokenHeaderBadges();
        // 折叠时列表收起，不渲染行；展开时按当前页签重拉
        if (folded) list.replaceChildren();
        else renderFomoItems(list, fomoLastItems, fomoTab);
        fomoPanelEl.classList.remove('has-error');
      } else {
        fomoErrKey = key;
        fomoErrAt = Date.now();
        const box = await buildFomoErrorBox(res);
        list.replaceChildren(box);
        // 折叠态本来会把列表整个 display:none —— 引导和「打开 fomo」按钮全被藏掉，
        // 折叠着遇到登录态过期就成了一条空白横条：既没提示也没法修。出错时标记面板，
        // 让样式把列表放出来，不动用户存的折叠偏好。
        fomoPanelEl.classList.add('has-error');
      }
    } catch {
      // 扩展上下文失效
    }
    fomoLoading = false;
  }

  function positionFomoPanel(panel) {
    const pos = settings.fomoPanelPos;
    if (pos && Number.isFinite(pos.x) && Number.isFinite(pos.y)) {
      panel.style.left = `${Math.max(0, Math.min(window.innerWidth - 120, pos.x))}px`;
      panel.style.top = `${Math.max(0, Math.min(window.innerHeight - 60, pos.y))}px`;
      panel.style.right = 'auto';
    } else {
      panel.style.right = '16px';
      panel.style.top = '110px';
      panel.style.left = 'auto';
    }
  }

  function makeFomoDraggable(panel, handle) {
    let sx = 0; let sy = 0; let ox = 0; let oy = 0; let dragging = false;
    handle.addEventListener('pointerdown', (event) => {
      if (event.target.closest('button, a')) return;
      dragging = true;
      const r = panel.getBoundingClientRect();
      sx = event.clientX; sy = event.clientY; ox = r.left; oy = r.top;
      handle.setPointerCapture(event.pointerId);
      event.preventDefault();
    });
    handle.addEventListener('pointermove', (event) => {
      if (!dragging) return;
      const x = Math.max(0, Math.min(window.innerWidth - 120, ox + event.clientX - sx));
      const y = Math.max(0, Math.min(window.innerHeight - 60, oy + event.clientY - sy));
      panel.style.left = `${x}px`;
      panel.style.top = `${y}px`;
      panel.style.right = 'auto';
    });
    handle.addEventListener('pointerup', () => {
      if (!dragging) return;
      dragging = false;
      const r = panel.getBoundingClientRect();
      settings.fomoPanelPos = { x: Math.round(r.left), y: Math.round(r.top) };
      try {
        chrome.storage.local.set({ fomoPanelPos: settings.fomoPanelPos });
      } catch {
        // ignore
      }
    });
  }

  function setFomoOpen(open) {
    settings.fomoPanelOpen = open;
    try {
      chrome.storage.local.set({ fomoPanelOpen: open });
    } catch {
      // ignore
    }
  }

  function buildFomoPanel() {
    const panel = document.createElement('section');
    panel.className = 'gdh-fomo-panel';

    const head = document.createElement('div');
    head.className = 'gdh-fomo__bar';
    const title = document.createElement('strong');
    title.className = 'gdh-fomo__title';
    title.textContent = 'fomo';
    const tabs = document.createElement('div');
    tabs.className = 'gdh-fomo__tabs';
    [['holders', '持仓者'], ['thesis', '观点'], ['swaps', '交易']].forEach(([id, label]) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'gdh-fomo__tab';
      btn.dataset.tab = id;
      btn.textContent = label;
      btn.classList.toggle('is-active', fomoTab === id);
      btn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        fomoTab = id;
        panel.querySelectorAll('.gdh-fomo__tab').forEach((t) => {
          t.classList.toggle('is-active', t.dataset.tab === id);
        });
        loadFomoData(true);
      });
      tabs.appendChild(btn);
    });
    const open = document.createElement('a');
    open.className = 'gdh-fomo__ext';
    open.target = '_blank';
    open.rel = 'noreferrer';
    open.textContent = '↗';
    open.title = '在 fomo.family 打开';
    // 字段没认出来时用它看原始返回，一眼能定位（不需要开 DevTools）
    const dbg = document.createElement('button');
    dbg.type = 'button';
    dbg.className = 'gdh-fomo__dbg';
    dbg.textContent = '{}';
    dbg.title = '显示原始数据（排查字段用）';
    dbg.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      const list = panel.querySelector('.gdh-fomo__list');
      const existing = list.querySelector('.gdh-fomo__raw');
      if (existing) {
        existing.remove();
        return;
      }
      const pre = document.createElement('pre');
      pre.className = 'gdh-fomo__raw';
      const first = fomoLastItems[0];
      pre.textContent = first
        ? `共 ${fomoLastItems.length} 条 · 首条字段：\n${JSON.stringify(first, null, 1).slice(0, 1500)}`
        : '当前没有数据（items 为空）';
      list.prepend(pre);
    });

    // 首次下载语言包需要用户手势，所以做成按钮而不是自动开
    const tr = document.createElement('button');
    tr.type = 'button';
    tr.className = 'gdh-fomo__tr';
    tr.textContent = '译';
    tr.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      // 缺语言包时这一下点击就是那个"用户手势"，此时不该顺手把翻译关掉
      if (settings.fomoTranslate && fomoTrStuck) {
        fomoTrStuck = false;
        fomoTrGesture = true;
        fomoTranslators.clear();
        primeVisibleFomoTranslators();
        syncFomoTrButton();
        refreshFomoTranslations();
        return;
      }
      if (settings.fomoTranslate && fomoTrNeedsGesture) {
        fomoTrGesture = true;
        fomoTrNeedsGesture = false;
        primeVisibleFomoTranslators();
        syncFomoTrButton();
        refreshFomoTranslations();
        return;
      }
      settings.fomoTranslate = !settings.fomoTranslate;
      if (settings.fomoTranslate) {
        fomoTrGesture = true;
        primeVisibleFomoTranslators();
      }
      chrome.storage.local.set({ fomoTranslate: settings.fomoTranslate });
      syncFomoTrButton();
      refreshFomoTranslations();
    });

    // 折叠：只留「持有人数 / 持仓占比」两块统计，列表和标签栏收起。
    // 与右上角的 × 不同——× 是整个面板收走，这个是留一条概览。
    const fold = document.createElement('button');
    fold.type = 'button';
    fold.className = 'gdh-fomo__fold';
    fold.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      settings.fomoPanelFolded = !settings.fomoPanelFolded;
      chrome.storage.local.set({ fomoPanelFolded: settings.fomoPanelFolded });
      applyFomoFold();
      // 折叠期间只拉了持仓者；展开时按当前页签把列表补回来
      if (!settings.fomoPanelFolded) {
        fomoLoadedKey = '';
        loadFomoData(true);
      }
    });

    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'gdh-fomo__close';
    close.textContent = '×';
    close.title = '收起（点右下角 fomo 按钮再打开）';
    close.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      setFomoOpen(false);
      scheduleScan();
    });
    head.append(title, tabs, tr, dbg, open, fold, close);
    globalThis.GDHPanelTransparency?.attach(panel, head, 'fomo', fold);

    const stats = document.createElement('div');
    stats.className = 'gdh-fomo__stats';

    const list = document.createElement('div');
    list.className = 'gdh-fomo__list';
    panel.append(head, stats, list);
    makeFomoDraggable(panel, head);
    applyFomoFold(panel);
    return panel;
  }

  /** 折叠态：面板只显示两块统计，其余收起。按钮图标与提示同步。 */
  function applyFomoFold(target) {
    const panel = target || fomoPanelEl;
    if (!panel) return;
    const folded = settings.fomoPanelFolded === true;
    panel.classList.toggle('is-folded', folded);
    const btn = panel.querySelector('.gdh-fomo__fold');
    if (btn) {
      btn.textContent = folded ? '▣' : '▤';
      btn.title = folded ? '展开完整面板' : '折叠：只看持有人数与持仓占比';
    }
  }

  function ensureFomoLauncher() {
    let btn = document.querySelector('.gdh-fomo-launcher');
    if (settings.enableFomoPanel === false || !currentTokenRoute()) {
      btn?.remove();
      return;
    }
    if (!btn) {
      btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'gdh-fomo-launcher';
      btn.textContent = 'fomo';
      btn.title = '查看该代币在 fomo 的观点';
      btn.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        notificationPanelOpen = false;
        notificationPanelEl?.remove();
        notificationPanelEl = null;
        setFomoOpen(!settings.fomoPanelOpen);
        scheduleScan();
      });
      document.body.appendChild(btn);
    }
    btn.classList.toggle('is-active', settings.fomoPanelOpen === true);
  }

  function scanFomoPanel() {
    ensureNotificationLauncher();
    const route = currentTokenRoute();
    if (settings.enableFomoPanel === false || !route || settings.fomoPanelOpen !== true) {
      if (fomoPanelEl) {
        globalThis.GDHPanelTransparency?.detach(fomoPanelEl);
        fomoPanelEl.remove();
        fomoPanelEl = null;
        fomoLoadedKey = '';
      }
      if (fomoTimer) {
        window.clearInterval(fomoTimer);
        fomoTimer = 0;
      }
      ensureFomoLauncher();
      return;
    }
    ensureFomoLauncher();
    if (!fomoPanelEl || !document.contains(fomoPanelEl)) {
      fomoPanelEl = buildFomoPanel();
      document.body.appendChild(fomoPanelEl);
      positionFomoPanel(fomoPanelEl);
      syncFomoTrButton();
      fomoLoadedKey = '';
    }
    const slug = FOMO_CHAIN_SLUG[route.chain] || route.chain;
    const ext = fomoPanelEl.querySelector('.gdh-fomo__ext');
    if (ext) ext.href = `https://fomo.family/tokens/${slug}/${route.address}`;
    loadFomoData(false);
    if (!fomoTimer) {
      fomoTimer = window.setInterval(() => {
        if (document.visibilityState === 'visible') loadFomoData(true);
      }, FOMO_REFRESH_MS);
    }
  }

  // ---- 持仓暴涨提醒 ----
  // 清单：持仓面板开着时从行上读 {chain,address,symbol} 缓存下来（面板只显示当前链，
  // 切链再开一次就把那条链也收进来），之后面板关掉也在。
  // 行情：实时复用 GMGN 页面/App 自己的 token_stat WebSocket；30 秒 REST 轮询仅兜底。
  // 两条路径都按「现价 vs 当前持仓实际平均成本」算涨幅；成本缺失时宁可不报，也不猜基准。
  const HOLDING_ROW_SELECTOR = '[data-sentry-component="SmToken"]';
  // 判断「持仓面板确实在页面上」用的锚点：testid 是 GMGN 自己的稳定标记，
  // 另外两个是持仓表所在文件名，部分构建里没有 testid 时兜底。
  const HOLDING_PANEL_PRESENT = '[data-testid="position-table-floating"], [data-sentry-source-file^="PositionTable"], [data-sentry-source-file="Holding.tsx"]';
  const HOLDING_WATCH_PER_CHAIN_MAX = 100;
  const HOLDING_POLL_MS = 30000;
  const HOLDING_API_TTL_MS = 30000;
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
  const HOLDING_BATCH = 40;
  const holdingAlertedAt = new Map();
  // 已播报到的持仓收益档位（pct / 阈值 取整）。首轮只建基准不弹。
  const holdingAlertLevel = new Map();
  let holdingWatchMap = new Map();
  let holdingSaveTimer = 0;
  const holdingPendingWrites = new Map();
  const holdingApiSyncedAt = new Map();
  const holdingApiInflight = new Map();
  const holdingAlertConfirming = new Set();
  let holdingPollTimer = 0;
  let holdingPolling = false;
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
    if (!gmgnHoldingSignalConfig.loaded) return true;
    return gmgnHoldingSignalConfig.byChain.get(String(chain || '').toLowerCase()) === true;
  }

  function saveGmgnHoldingSignalSyncState(state) {
    try {
      chrome.storage.local.set({ gmgnHoldingSignalSyncState: state });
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
        11000,
      );
      document.addEventListener(GMGN_HOLDING_CONFIG_RESULT_EVENT, onResult);
      document.dispatchEvent(new Event(GMGN_HOLDING_CONFIG_REQUEST_EVENT));
    });
  }

  async function syncGmgnHoldingSignalConfig(force = false) {
    if (gmgnHoldingSignalInflight) return gmgnHoldingSignalInflight;
    if (settings.enableHoldingSurge === false || !isTabVisibleForHolding()) return null;
    const now = Date.now();
    const waitMs = gmgnHoldingSignalConfig.loaded
      ? GMGN_HOLDING_SIGNAL_SYNC_MS : GMGN_HOLDING_SIGNAL_RETRY_MS;
    if (!force && now - gmgnHoldingSignalAttemptAt < waitMs) return null;
    gmgnHoldingSignalAttemptAt = now;
    gmgnHoldingSignalInflight = (async () => {
      try {
        const result = await requestGmgnHoldingSignalConfig();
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

  function rebuildHoldingWatch() {
    const previous = holdingWatchMap;
    const next = new Map(
      (Array.isArray(settings.holdingWatchList) ? settings.holdingWatchList : [])
        .map((item) => {
          const chain = String(item?.chain || '').trim().toLowerCase();
          const address = normalizeWalletAddress(String(item?.address || ''));
          const key = holdingKey(chain, address);
          return key ? [key, {
            chain,
            address,
            symbol: String(item?.symbol || ''),
            cost: Number(item?.cost) > 0 ? Number(item.cost) : 0,
            at: Number(item?.at) || 0,
          }] : null;
        })
        .filter(Boolean),
    );
    for (const [key, item] of next) {
      const old = previous.get(key);
      if (!old || holdingCostMateriallyChanged(old.cost, item.cost)) {
        holdingAlertedAt.delete(key);
        holdingAlertLevel.delete(key);
      }
    }
    for (const key of previous.keys()) {
      if (next.has(key)) continue;
      holdingAlertedAt.delete(key);
      holdingAlertLevel.delete(key);
    }
    holdingWatchMap = next;
  }

  function scheduleHoldingSave(chain, replace = false) {
    const normalizedChain = String(chain || '').trim().toLowerCase();
    if (!normalizedChain) return;
    const pending = holdingPendingWrites.get(normalizedChain);
    holdingPendingWrites.set(normalizedChain, { replace: replace || pending?.replace === true });
    if (holdingSaveTimer) return;
    holdingSaveTimer = window.setTimeout(() => {
      holdingSaveTimer = 0;
      const writes = [...holdingPendingWrites.entries()];
      holdingPendingWrites.clear();
      for (const [writeChain, options] of writes) {
        const items = [...holdingWatchMap.values()]
          .filter((item) => item.chain === writeChain)
          .sort((a, b) => b.at - a.at)
          .slice(0, HOLDING_WATCH_PER_CHAIN_MAX);
        try {
          chrome.runtime.sendMessage({
            type: 'holding-watch-update',
            payload: { chain: writeChain, items, replace: options.replace === true },
          }, () => void chrome.runtime.lastError);
        } catch {
          // context invalidated
        }
      }
    }, 800);
  }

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
    if (!balance || !amount || !cost) return { balance, average: 0 };
    return { balance, average: (cost + nonNegative(hit?.accu_fee)) / amount };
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
    const fallback = Number(update?.pct5m ?? update?.pcp5m ?? update?.price_change_percent5m);
    return Number.isFinite(fallback) ? fallback : NaN;
  }

  function holdingCostMateriallyChanged(previous, next) {
    const before = Number(previous);
    const after = Number(next);
    if (!(after > 0)) return false;
    if (!(before > 0)) return true;
    return Math.abs(after - before) / before >= 0.001;
  }

  function putHolding(item) {
    const key = holdingKey(item?.chain, item?.address);
    if (!key) return false;
    const prev = holdingWatchMap.get(key);
    const next = {
      chain: String(item.chain).toLowerCase(),
      address: normalizeWalletAddress(String(item.address)),
      symbol: String(item.symbol || '').slice(0, 24),
      cost: Number(item.cost) > 0 ? Number(item.cost) : (Number(prev?.cost) || 0),
      at: Number(item.at) || Date.now(),
    };
    // 新买、加仓或减仓后平均成本会变化。旧档位属于上一仓，必须清掉；
    // 下一包行情只按新成本建立静默基准，不能刚成交就继承旧档位误报。
    if (!prev || holdingCostMateriallyChanged(prev.cost, next.cost)) {
      holdingAlertedAt.delete(key);
      holdingAlertLevel.delete(key);
    }
    holdingWatchMap.set(key, next);
    return !prev || prev.symbol !== next.symbol || prev.cost !== next.cost;
  }

  function latestHoldingApiUrl(chain) {
    try {
      const entries = performance.getEntriesByType('resource');
      for (let i = entries.length - 1; i >= 0; i -= 1) {
        const raw = String(entries[i]?.name || '');
        if (!raw.includes('/td/api/v1/wallets/holdings?')) continue;
        const url = new URL(raw);
        if (url.origin !== location.origin || url.pathname !== '/td/api/v1/wallets/holdings') continue;
        if (String(url.searchParams.get('chain') || '').toLowerCase() !== chain) continue;
        if (!url.searchParams.getAll('wallet_addresses').length) continue;
        return url;
      }
    } catch {
      // resource timing 不可用
    }
    return null;
  }

  async function syncHoldingWatchFromApi(targetChain = '', force = false, expectedKey = '') {
    if (!isTabVisibleForHolding()) return;
    const chain = String(targetChain || currentChain() || '').trim().toLowerCase();
    if (!chain) return { ok: false, reason: 'missing-chain', present: false };
    if (holdingApiInflight.has(chain)) {
      const inflight = await holdingApiInflight.get(chain);
      return { ...inflight, present: expectedKey ? inflight?.seen?.has(expectedKey) === true : null };
    }
    if (!force && Date.now() - (holdingApiSyncedAt.get(chain) || 0) < HOLDING_API_TTL_MS) {
      return { ok: true, reason: 'fresh', present: expectedKey ? holdingWatchMap.has(expectedKey) : null };
    }
    const url = latestHoldingApiUrl(chain);
    const token = gmgnAccessToken();
    if (!url || !token) return { ok: false, reason: !url ? 'missing-url' : 'missing-token', present: false };
    holdingApiSyncedAt.set(chain, Date.now());
    const task = (async () => {
      try {
        const response = await fetch(url.toString(), {
          credentials: 'include',
          headers: { Authorization: `Bearer ${token}`, 'Cache-Control': 'no-cache' },
        });
        const body = await response.json().catch(() => null);
        const rows = body?.data?.holdings;
        if (!response.ok || body?.code !== 0 || !Array.isArray(rows)) {
          return { ok: false, reason: 'bad-response', seen: new Set(), authoritative: false };
        }
        const grouped = new Map();
        for (const row of rows) {
          const address = normalizeWalletAddress(String(row?.token_address || row?.token_basic_stats?.address || ''));
          if (!address) continue;
          const { balance, average } = holdingCostFromApi(row);
          if (!(balance > 0)) continue;
          const key = holdingKey(chain, address);
          const hit = grouped.get(key) || { chain, address, symbol: '', weightedCost: 0, balance: 0 };
          hit.symbol = hit.symbol || String(row?.token_basic_stats?.symbol || row?.symbol || '').slice(0, 24);
          hit.balance += balance;
          if (average > 0) hit.weightedCost += average * balance;
          grouped.set(key, hit);
        }
        const seen = new Set();
        for (const hit of grouped.values()) {
          const cost = hit.balance > 0 && hit.weightedCost > 0 ? hit.weightedCost / hit.balance : 0;
          putHolding({ chain, address: hit.address, symbol: hit.symbol, cost, at: Date.now() });
          seen.add(holdingKey(chain, hit.address));
        }
        // GMGN 当前把 limit 硬顶在 100。少于 100 才能证明响应完整、允许删除已清仓；
        // 刚好 100 时只合并，绝不把服务端截断误判成卖出。
        const authoritative = rows.length < 100;
        if (authoritative) {
          for (const [key, item] of [...holdingWatchMap]) {
            if (item.chain !== chain || seen.has(key)) continue;
            holdingWatchMap.delete(key);
            holdingAlertedAt.delete(key);
            holdingAlertLevel.delete(key);
          }
        }
        scheduleHoldingSave(chain, authoritative);
        return { ok: true, seen, authoritative };
      } catch {
        return { ok: false, reason: 'fetch-failed', seen: new Set(), authoritative: false };
      }
    })().finally(() => holdingApiInflight.delete(chain));
    holdingApiInflight.set(chain, task);
    const result = await task;
    return { ...result, present: expectedKey ? result.seen?.has(expectedKey) === true : null };
  }

  /** 从持仓面板行收集当前链的持仓，合并进缓存清单。 */
  function collectHoldingRows() {
    if (!isTabVisibleForHolding()) return;
    let changed = false;
    // page-bridge 会给持仓行打 data-gdh-hold-*，这里直接按属性找，
    // 不再依赖构建期的 sentry 标记（那个在部分用户页面上根本不存在）。
    const rows = [...document.querySelectorAll('[data-gdh-hold-addr]')];
    const changedChains = new Set();
    rows.forEach((row) => {
      const chain = String(row.getAttribute('data-gdh-hold-chain') || '').toLowerCase();
      const address = normalizeWalletAddress(row.getAttribute('data-gdh-hold-addr') || '');
      if (!chain || !address) return;
      const symbol = row.getAttribute('data-gdh-hold-symbol') || '';
      // 这一仓的每币平均成本（page-bridge 从持仓行的 React props 里读的）。
      // 读不到就保留上一轮的值，别被面板某一帧的空数据擦掉。
      const cost = Number(row.getAttribute('data-gdh-hold-cost')) || 0;
      if (putHolding({ chain, address, symbol, cost, at: Date.now() })) changed = true;
      changedChains.add(chain);
    });
    // GMGN 是虚拟列表：DOM 只含当前可见的几行，绝不能拿“没渲染”推导“已卖出”。
    // 完整删除只由上面的 holdings API 成功且未触顶时执行；DOM 路径永远只增量合并。
    if (changed) changedChains.forEach((chain) => scheduleHoldingSave(chain, false));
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
    // 成本收益已达标但最近 5 分钟没涨时不推送，也不消耗新档位；
    // 之后重新转涨且仍在该档位，才允许补发一次。
    if (!fiveMinuteRising) return { nextLevel: previous, alert: false };
    if (level <= previous || !cooldownReady) return { nextLevel: previous, alert: false };
    return { nextLevel: level, alert: true };
  }

  async function confirmHoldingStillOwned(chain, key) {
    if (!key || holdingAlertConfirming.has(key)) return false;
    holdingAlertConfirming.add(key);
    try {
      const result = await syncHoldingWatchFromApi(chain, true, key);
      return result?.ok === true && result.present === true && holdingWatchMap.has(key);
    } finally {
      holdingAlertConfirming.delete(key);
    }
  }

  async function handleHoldingPriceUpdate(update, fallbackSymbol = '') {
    if (settings.enableHoldingSurge === false || !isTabVisibleForHolding()) return;
    const chain = String(update?.chain || '').trim().toLowerCase();
    if (!holdingSignalAllowed(chain)) return;
    const address = normalizeWalletAddress(String(update?.address || ''));
    const key = holdingKey(chain, address);
    const meta = holdingWatchMap.get(key);
    const price = Number(update?.price ?? update?.p);
    const pct = holdingCostChange(price, meta?.cost);
    const pct5m = holdingFiveMinuteChange(update, price);
    if (!meta || !(price > 0) || !Number.isFinite(pct) || !Number.isFinite(pct5m)) return;
    const threshold = Math.max(5, Number(settings.holdingSurgeThreshold) || 20);
    const last = holdingAlertedAt.get(key) || 0;
    const decision = holdingSurgeDecision(
      holdingAlertLevel.has(key) ? holdingAlertLevel.get(key) : null,
      pct,
      threshold,
      Date.now() - last >= holdingCooldownMs(),
      pct5m > 0,
    );
    if (!decision.alert) {
      holdingAlertLevel.set(key, decision.nextLevel);
      return;
    }
    // 行情只能证明价格变化，不能证明仓位还在。真正弹窗前必须强制刷新 GMGN
    // 持仓接口，并确认这一 CA 的合并余额仍大于 0；接口失败时宁可漏报也不误报。
    if (!(await confirmHoldingStillOwned(chain, key))) return;
    const confirmedMeta = holdingWatchMap.get(key);
    const confirmedPct = holdingCostChange(price, confirmedMeta?.cost);
    const confirmedDecision = holdingSurgeDecision(
      holdingAlertLevel.has(key) ? holdingAlertLevel.get(key) : null,
      confirmedPct,
      threshold,
      Date.now() - (holdingAlertedAt.get(key) || 0) >= holdingCooldownMs(),
      pct5m > 0,
    );
    holdingAlertLevel.set(key, confirmedDecision.nextLevel);
    if (!confirmedDecision.alert || !confirmedMeta) return;
    holdingAlertedAt.set(key, Date.now());
    showRemindCard({
      href: `/${chain}/token/${address}`,
      dir: 'up',
      bell: '🚀',
      tagText: '持仓暴涨',
      symbol: confirmedMeta.symbol || fallbackSymbol || '持仓代币',
      label: '成本 / 5分钟',
      value: `成本 ${confirmedPct >= 0 ? '+' : ''}${confirmedPct.toFixed(1)}% · 5m +${pct5m.toFixed(1)}%  ${formatPriceShort(price)}`,
      raw: '',
    });
  }

  document.addEventListener('gdh-token-stat', () => {
    const raw = document.documentElement?.getAttribute('data-gdh-token-stat') || '';
    if (!raw) return;
    try {
      const items = JSON.parse(raw);
      if (Array.isArray(items)) items.forEach((item) => handleHoldingPriceUpdate(item));
    } catch {
      // 主世界桥接只会写 JSON；单条异常不影响 REST 兜底
    }
  });

  async function pollHoldingSurge() {
    if (holdingPolling) return;
    if (settings.enableHoldingSurge === false) return;
    if (!isTabVisibleForHolding()) return;
    const entries = [...holdingWatchMap.values()]
      .filter((item) => holdingSignalAllowed(item.chain));
    if (!entries.length) return;

    holdingPolling = true;
    const byChain = new Map();
    entries.forEach((item) => {
      if (!byChain.has(item.chain)) byChain.set(item.chain, []);
      byChain.get(item.chain).push(item);
    });

    for (const [chain, items] of byChain) {
      for (let i = 0; i < items.length; i += HOLDING_BATCH) {
        const slice = items.slice(i, i + HOLDING_BATCH);
        try {
          // 参数与登录态对齐页面自身请求：GMGN 的接口受 Cloudflare 盯防，
          // 空 device_id/app_ver 的裸请求随时可能被 403（👤 徽章就栽过这个）。
          const res = await fetch(`https://gmgn.ai/api/v1/mutil_window_token_info?${gmgnApiQuery() || DEV_ATH_QS}`, {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ chain, addresses: slice.map((s) => s.address) }),
          });
          const body = await res.json().catch(() => null);
          if (!res.ok || body?.code !== 0 || !Array.isArray(body.data)) continue;
          body.data.forEach((token) => {
            const p = token?.price;
            if (!p) return;
            const now = Number(p.price);
            if (!(now > 0)) return;
            const address = normalizeWalletAddress(String(token.address || p.address || ''));
            handleHoldingPriceUpdate({
              chain,
              address,
              price: now,
              price5m: Number(p.price_5m),
              pct5m: Number(p.price_change_percent5m),
            }, token.symbol);
          });
        } catch {
          // 网络失败静默跳过，下轮再试
        }
      }
    }
    holdingPolling = false;
  }

  function isTabVisibleForHolding() {
    return document.visibilityState === 'visible';
  }

  function startHoldingPoll() {
    if (holdingPollTimer) return;
    holdingPollTimer = window.setInterval(async () => {
      syncGmgnHoldingSignalConfig().catch(() => {});
      // 面板关闭后也继续对账当前链，及时把已清仓代币从持仓缓存移除。
      await syncHoldingWatchFromApi().catch(() => {});
      pollHoldingSurge().catch(() => {});
    }, HOLDING_POLL_MS);
  }

  function scanHoldingSurge() {
    if (settings.enableHoldingSurge === false) {
      if (holdingPollTimer) {
        window.clearInterval(holdingPollTimer);
        holdingPollTimer = 0;
      }
      return;
    }
    if (!isTabVisibleForHolding()) return;
    syncGmgnHoldingSignalConfig().catch(() => {});
    collectHoldingRows();
    syncHoldingWatchFromApi().catch(() => {});
    startHoldingPoll();
  }

  function scanRemindToasts() {
    if (settings.enableRemindAlert === false) {
      document.querySelectorAll('[data-gdh-remind-taken="1"]').forEach(restoreRemindToast);
      remindContainer?.remove();
      remindContainer = null;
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
      ['fomo', '--gdh-fomo-accent'],
      ['rank', '--gdh-rank-accent'],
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

  /** 表格模式的一行:列结构与 GMGN 对齐(时间 | 名称 | 币种 | 金额 | 市值)。 */
  function buildFomoFeedTableRow(ev, card, tag) {
    const profile = trackingFeedProfileMeta(ev);
    const row = document.createElement('div');
    row.className = 'gdh-fomofeed__trow';

    const time = document.createElement('span');
    time.className = 'gdh-fomofeed__tcell gdh-fomofeed__ttime';
    time.textContent = fomoFeedRelTime(ev.ts);

    // 名称列：头像 + 交易员名 + [fomo] 来源标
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
    const src = document.createElement('span');
    src.className = 'gdh-fomofeed__src';
    src.textContent = profile.source;
    who.append(av, name);
    attachFeedSoundButton(who, ev);
    if (ev.source !== 'pump') attachFomoFeedRank(who, ev);
    who.appendChild(src);

    // 币种列：币 logo + 符号 + 动作词（买入/卖出，代替 GMGN 的持币时长）
    const sym = document.createElement('span');
    sym.className = 'gdh-fomofeed__tcell gdh-fomofeed__tsym';
    if (ev.img) {
      const logo = document.createElement('span');
      logo.className = 'gdh-fomofeed__logo';
      const img = document.createElement('img');
      img.src = ev.img; img.loading = 'lazy'; img.decoding = 'async';
      img.onerror = function () { this.parentElement?.remove(); };
      logo.appendChild(img);
      sym.appendChild(logo);
    }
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
    // 行1 = 头像 名字 动作 [fomo] ……时间；行2 = 金额 币logo 币名/观点 ……MC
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

    const src = document.createElement('span');
    src.className = 'gdh-fomofeed__src';
    src.textContent = profile.source;

    const time = document.createElement('span');
    time.className = 'gdh-fomofeed__time';
    time.textContent = fomoFeedRelTime(ev.ts);

    r1.append(av, name);
    attachFeedSoundButton(r1, ev);
    if (ev.source !== 'pump') attachFomoFeedRank(r1, ev);
    r1.append(tagEl, src, time);
    card.appendChild(r1);

    const r2 = document.createElement('div');
    r2.className = 'gdh-fomofeed__r2';

    if (ev.usd > 0) {
      const usd = document.createElement('span');
      usd.className = 'gdh-fomofeed__usd';
      usd.textContent = fomoUsd(ev.usd);
      r2.appendChild(usd);
    }

    if (ev.img) {
      const logo = document.createElement('span');
      logo.className = 'gdh-fomofeed__logo';
      const img = document.createElement('img');
      img.src = ev.img;
      img.loading = 'lazy';
      img.decoding = 'async';
      img.onerror = function () { this.parentElement?.remove(); };
      logo.appendChild(img);
      r2.appendChild(logo);
    }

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

  function fomoFeedCardFor(ev, cache = fomoFeedCards) {
    let el = cache.get(ev.key);
    if (!(el instanceof HTMLElement) || GdhMonitorFeedFilters.cardChanged(el, ev)) {
      const previous = el;
      el = buildFomoFeedCard(ev);
      previous?.remove();
      cache.set(ev.key, el);
    }
    el.gdhRenderedEvent = ev;
    globalThis.GdhBuyStrategies?.tagFeed(el, ev);
    if (el.dataset.gdhStrategyWallet || el.dataset.gdhStarHost) syncFeedStar(el);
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
    if (!document.querySelector('.gdh-fomofeed.is-abs, [data-gdh-token-blocked="1"]')) return;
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
    for (const el of fomoFeedCards.values()) el.remove();
    fomoFeedCards.clear();
    for (const cache of nativeTrackerFeedCards.values()) for (const el of cache.values()) el.remove();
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
      if (!panel.isConnected) { nativeTrackerFeedCards.delete(panel); continue; }
      for (const [key, card] of cache) if (!nativeTrackerFeeds.has(key)) { card.remove(); cache.delete(key); }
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
    if (settings.enableFomoFeed === false && settings.enablePumpFeed === false) {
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
      const events = visibleTrackingFeedEvents();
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
    const events = visibleTrackingFeedEvents(nativeTrackingFeedRows(cards));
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
      timed('fomoPanel', scanFomoPanel);
      timed('fomoTrending', scanFomoTrendingTab);
      timed('fomoTrendingFooter', scanFomoTrendingFooter);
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
  const GDH_SELF_SELECTOR = '[data-gdh-xxw-view], [data-gdh-xx-part], [data-gdh-xxyy-switch], .gdh-panel-transparency-menu, .gdh-fomofeed-details, .gdh-buy-native-shell, .gdh-buy-monitor-root, .gdh-buy-monitor-tab, .gdh-sp-manage-modal, .gdh-priority-push, [data-gdh-fomo-key], [data-gdh-fomo-trending], .gdh-fomo-trending-panel, .gdh-similar-token-panel, .gdh-monitor-aggregate, .gdh-flap-row, .gdh-flap, .gdh-robinhood-row, .gdh-robinhood-chip, .gdh-robinhood-rwa-link, .gdh-robinhood-rwa-popover, .gdh-marked, .gdh-token-header-badges, .gdh-token-detail-badges, .gdh-token-marked-badges, .gdh-remind-card, .gdh-notification-launcher, .gdh-notification-panel, .gdh-fomo, .gdh-tooltip, .gdh-tokenblock';
  const observer = new MutationObserver((records) => {
    scheduleNativeTrackerFeedMutations(records);
    for (const record of records) {
      const target = record.target instanceof Element ? record.target : record.target?.parentElement;
      if (record.attributeName === 'data-gdh-native-feed-key') continue;
      if (target && (target.closest(GDH_SELF_SELECTOR) || target.closest('.gdh-fomo-footer'))) continue;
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
    rebuildWatchedMap();
    rebuildBlockedCallerIndex();
    rebuildBlockedTokenIndex();
    rebuildSpecialWalletSet();
    rebuildHoldingWatch();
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

  // 0.43~0.44.1 的持仓兜底识别过宽,把战壕/搜索里别人的币也攒进了暴涨监控清单
  // （报"自己没有的持仓"）。识别已收紧，存量脏清单一次性清空——开一次持仓面板
  // 就会按新规则重新攒起来。
  chrome.storage.local.get({ holdingWatchPurgedV1: false }, (stored) => {
    if (stored.holdingWatchPurgedV1) return;
    settings.holdingWatchList = [];
    holdingWatchMap = new Map();
    chrome.storage.local.set({ holdingWatchList: [], holdingWatchPurgedV1: true });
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
      && !key.startsWith('fomoRankCollector') && key !== 'enableFomoRankContribution' && key !== 'fomoSessionRecoveryV1'));
    if (!Object.keys(changes).length) return;
    let fomoTokenArrived = false;
    let monitorAggregateChanged = false;
    let fomoTrendingBlocksChanged = false;
    for (const [key, change] of Object.entries(changes)) {
      if (key === MANI_SEEN_STORE_KEY) {
        mergeManiSeenKeys(change.newValue);
        continue;
      }
      // 令牌不是设置项，别塞进 settings；它一到位就把浮窗接上，省得用户回来手动点重试
      if (key === 'fomoToken') {
        fomoTokenArrived = !!change.newValue?.token;
        fomoTrendingFetchedAt = 0;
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
      if (key === 'markedListMigratedV2') continue; // 迁移标记不是设置项
      if (key === 'holdingWatchPurgedV1') continue; // 清洗标记不是设置项
      if (key === 'similarTokenPanelDefaultOnV1') continue; // 迁移标记不是设置项
      if (key === 'fomoDefaultsPausedV1') continue; // 迁移标记不是设置项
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
      settings[key] = change.newValue;
      // 7 天盈亏开关：用已加载的持仓者重绘，不额外请求
      if (key === 'enableFomoHolderPnl' && fomoPanelEl && fomoLoadedKey.startsWith('holders|')
        && !fomoPanelEl.classList.contains('is-folded')) {
        const list = fomoPanelEl.querySelector('.gdh-fomo__list');
        if (list) renderFomoHolders(list, fomoLastItems);
      }
      if (key === 'enableFomoTrendingFooter') scanFomoTrendingFooter();
      if (key === 'enableMonitorAggregate' || key === 'enableChartTrackedHoldings') monitorAggregateChanged = true;
      if (key === 'fomoTrendingBlockedTokens') fomoTrendingBlocksChanged = true;
    }
    if (fomoTokenArrived && fomoPanelEl) {
      fomoLoadedKey = '';
      fomoErrKey = '';
      loadFomoData(true);
    }
    if (fomoTokenArrived && (fomoTrendingActive || isFomoTrendingFooterActive())) pollFomoTrending(true);
    rebuildWatchedMap();
    rebuildBlockedCallerIndex();
    rebuildBlockedTokenIndex();
    if (fomoTrendingBlocksChanged && fomoTrendingActive) renderFomoTrendingPanel();
    if (fomoTrendingBlocksChanged) renderFomoTrendingFooter();
    rebuildSpecialWalletSet();
    rebuildHoldingWatch();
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
      if (msg?.type === 'gdh-fomo-ranks') applyFomoFeedRankRows(msg.ranks);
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
