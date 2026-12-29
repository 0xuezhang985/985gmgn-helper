'use strict';

let buyStrategyEditor = null, buyStrategyConfig = {}, buyStrategyWallets = [];

const ADDRESS_RE = /^0x[a-fA-F0-9]{40}$/;
const DEFAULTS = {
  enabled: true,
  showDevPerformance: true,
  showDevTooltip: true,
  enableDevBookmark: true,
  enableCalloutBlacklist: true,
  enableManifestoToast: true,
  enableManifestoTab: true,
  enableSpecialWallet: true,
  specialWallets: [],
  priorityBuyStrategies: { group: { enabled: false, wallets: [], windowSeconds: 300 }, amount: { enabled: false, wallets: [], minUsd: 1000 } },
  disableTrackerPersonNavigation: false,
  enableRemindAlert: true,
  enableChartTrackedHoldings: true,
  similarTokenPanelTransparency: 0,
  graduateFour: false,
  graduateFlap: false,
  graduatePump: false,
  graduatePumpFilter: true, graduatePumpBundle: 40, graduatePumpMinSeconds: 5,
  graduatePumpMinHolders: 30, graduatePumpTop10: 50,
  holdingSurgeFollowApp: false,
  holdingSurge5mThreshold: 5,
  alertDurationSec: 15,
  holdingSurgeHidePanel: false,
  enableHoldingSurge: true,
  holdingSurgeThreshold: 20,
  holdingSurgeCooldown: 60,
  enableMarkedHolders: true,
  enableFlapTax: true,
  enableFlapTaxBadge: true,
  enableGeniusBadge: true,
  enableBrewFeeBadge: true,
  enableRhPoolBadge: true,
  enableRhDividendBadge: true,
  enableNativePoolBadge: true,
  enableTrackerSideColor: true,
  feedSound: { on: false, kind: 'beep', volume: 70 },
  enableAllPools: true,
  enableBrewPanel: true,
  flapRpc: '',
  enableFomoFeed: false,
  enablePumpFeed: true,
  trackedCaMinutes: 60,
  fomoFeedChainOnly: false,
  enableMonitorAggregate: true,
  enableXxyyStyle: false,
  xxyyChart: true,
  xxyyDashboard: true,
  xxyyWallet: true,
  enableSimilarTokenPanel: true,
  similarTokenCacheMinutes: 5,
  syncGmgnTokenBlacklist: true,
  fomoFeedTypes: { buy: true, sell: true, swap: true, thesis: true, transferIn: true, refund: true },
  addWalletStarPref: { on: false, color: '#f5b83d', pin: false },
  markedHolders: [
    { address: '0x38e47fece3ea323e864c65410f6458c820eaa897', name: '奶牛' },
    { address: '0xbf004bff64725914ee36d03b87d6965b0ced4903', name: '阿峰大号1' },
    { address: '0xbd28edf53231cd121a963b4b119d3cc4cb3a368a', name: '阿峰大号2' },
    { address: '0x92deb73329794a517f1a8be4925446300f159400', name: '阿峰小号1' },
    { address: '0xb9c970411d72584649c2a41c9d5996df582fcc06', name: '阿峰小号2' },
    { address: '0x2ce9d43d1cba6ae31d7f07bfe0098dfa2d833373', name: '枯坐' },
  ],
  hideLightningTrade: false,
  watchedDevs: [],
  highlightColor: '#f5b83d',
  badgeColors: {
    marked: '#0f766e',
  },
};

const featureInputs = {
  enabled: document.querySelector('#enabled'),
  showDevPerformance: document.querySelector('#show-dev-performance'),
  showDevTooltip: document.querySelector('#show-dev-tooltip'),
  enableDevBookmark: document.querySelector('#enable-dev-bookmark'),
  enableCalloutBlacklist: document.querySelector('#enable-callout-blacklist'),
  enableManifestoToast: document.querySelector('#enable-manifesto-toast'),
  enableManifestoTab: document.querySelector('#enable-manifesto-tab'),
  enableSpecialWallet: document.querySelector('#enable-special-wallet'),
  disableTrackerPersonNavigation: document.querySelector('#disable-tracker-person-navigation'),
  enableRemindAlert: document.querySelector('#enable-remind-alert'),
  enableChartTrackedHoldings: document.querySelector('#enable-chart-tracked-holdings'),
  graduateFour: document.querySelector('#graduate-four'),
  graduateFlap: document.querySelector('#graduate-flap'),
  graduatePump: document.querySelector('#graduate-pump'),
  graduatePumpFilter: document.querySelector('#graduate-pump-filter'),
  holdingSurgeFollowApp: document.querySelector('#holding-follow-app'),
  holdingSurgeHidePanel: document.querySelector('#holding-hide-panel'),
  enableHoldingSurge: document.querySelector('#enable-holding-surge'),
  enableMarkedHolders: document.querySelector('#enable-marked-holders'),
  enableFlapTax: document.querySelector('#enable-flap-tax'),
  enableFlapTaxBadge: document.querySelector('#enable-flap-tax-badge'),
  enableGeniusBadge: document.querySelector('#enable-genius-badge'),
  enableBrewFeeBadge: document.querySelector('#enable-brew-fee-badge'),
  enableRhPoolBadge: document.querySelector('#enable-rh-pool-badge'),
  enableRhDividendBadge: document.querySelector('#enable-rh-dividend-badge'),
  enableNativePoolBadge: document.querySelector('#enable-native-pool-badge'),
  enableTrackerSideColor: document.querySelector('#enable-tracker-side-color'),
  enableAllPools: document.querySelector('#enable-all-pools'),
  enableBrewPanel: document.querySelector('#enable-brew-panel'),
  enableFomoFeed: document.querySelector('#enable-fomo-feed'),
  enablePumpFeed: document.querySelector('#enable-pump-feed'),
  fomoFeedChainOnly: document.querySelector('#fomo-feed-chain-only'),
  enableMonitorAggregate: document.querySelector('#enable-monitor-aggregate'),
  enableXxyyStyle: document.querySelector('#enable-xxyy-style'),
  xxyyChart: document.querySelector('#xxyy-chart'),
  xxyyDashboard: document.querySelector('#xxyy-dashboard'),
  xxyyWallet: document.querySelector('#xxyy-wallet'),
  enableSimilarTokenPanel: document.querySelector('#enable-similar-token-panel'),
  syncGmgnTokenBlacklist: document.querySelector('#sync-gmgn-token-blacklist'),
  hideLightningTrade: document.querySelector('#hide-lightning-trade'),
};
const devListInput = document.querySelector('#dev-list');
const colorInput = document.querySelector('#highlight-color');
const badgeColorInputs = {
  marked: document.querySelector('#marked-badge-color'),
};
const surgeThresholdInput = document.querySelector('#holding-surge-threshold');
// Keep all settings and drafts mounted when jumping between sections.
const sectionLinks = [...document.querySelectorAll('.settings-nav a')];
function syncSectionLink() {
  const active = sectionLinks.findLast(link => document.querySelector(link.hash).getBoundingClientRect().top <= 60) || sectionLinks[0];
  for (const link of sectionLinks) {
    if (link === active) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  }
}
if (sectionLinks.length) {
  document.addEventListener('scroll', syncSectionLink, { passive: true });
  syncSectionLink();
}

const surge5mInput = document.querySelector('#holding-surge-5m');
const durationInput = document.querySelector('#alert-duration-sec');
const surgeCooldownInput = document.querySelector('#holding-surge-cooldown');
const similarTokenCacheInput = document.querySelector('#similar-token-cache-minutes');
const trackedCaMinutesInput = document.querySelector('#tracked-ca-minutes');
function normalizeTrackedCaMinutes(value) {
  const minutes = Number(value);
  return [5, 15, 30, 60, 180, 360, 720, 1440].includes(minutes) ? minutes : DEFAULTS.trackedCaMinutes;
}
const transparencyInputs = {
  similarTokenPanelTransparency: document.querySelector('#similar-token-panel-transparency'),
};
function setTransparencyInput(key, value) {
  const input = transparencyInputs[key];
  input.value = String(Number.isFinite(Number(value)) ? Math.max(0, Math.min(80, Math.round(Number(value) / 5) * 5)) : 0);
  input.nextElementSibling.textContent = `${input.value}%`;
}
for (const [key, input] of Object.entries(transparencyInputs)) {
  input.addEventListener('input', () => setTransparencyInput(key, input.value));
}
const gmgnHoldingSyncStatus = document.querySelector('#gmgn-holding-sync-status');
const monitor985SyncStatus = document.querySelector('#monitor-985-sync-status');
const flapRpcInput = document.querySelector('#flap-rpc');
// 声音是一个对象（开关 + 音效 + 音量），没法走 featureInputs 那套布尔批处理。
const feedSoundOnInput = document.querySelector('#feed-sound-on');
const feedSoundKindInput = document.querySelector('#feed-sound-kind');
const feedSoundVolumeInput = document.querySelector('#feed-sound-volume');
const FEED_SOUND_KINDS = ['beep', 'bell', 'chime', 'rise', 'radar', 'alarm'];
const specialWalletDefaultHighlightInput = document.querySelector('#special-wallet-default-highlight');
const specialWalletDefaultPinInput = document.querySelector('#special-wallet-default-pin');
const specialWalletDefaultColorInput = document.querySelector('#special-wallet-default-color');
const fomoFeedTypeInputs = {
  buy: document.querySelector('#fomo-feed-buy'),
  sell: document.querySelector('#fomo-feed-sell'),
  swap: document.querySelector('#fomo-feed-swap'),
  thesis: document.querySelector('#fomo-feed-thesis'),
  transferIn: document.querySelector('#fomo-feed-transfer-in'),
  refund: document.querySelector('#fomo-feed-refund'),
};

// 自定义 RPC 不写进固定权限（那等于索取全站访问），改为填了才当场申请该域名
async function ensureRpcPermission(url) {
  const raw = String(url || '').trim();
  if (!raw) return true;
  let origin;
  try { origin = new URL(raw).origin + '/*'; } catch { return false; }
  try {
    if (await chrome.permissions.contains({ origins: [origin] })) return true;
    return await chrome.permissions.request({ origins: [origin] });
  } catch { return false; }
}
const markedListInput = document.querySelector('#marked-list');

function markedToText(list) {
  return (Array.isArray(list) ? list : [])
    .map((x) => `${x.address} ${x.name || ''}`.trim())
    .join('\n');
}

function markedFromText(text) {
  return String(text || '').split('\n')
    .map((line) => line.trim()).filter(Boolean)
    .map((line) => {
      const m = line.match(/^(0x[a-fA-F0-9]{40})\s*(.*)$/);
      return m ? { address: m[1].toLowerCase(), name: m[2].trim() || m[1].slice(0, 8) } : null;
    })
    .filter(Boolean);
}

const status = document.querySelector('#status');
const saveButton = document.querySelector('#save');
const updateStatus = document.querySelector('#update-status');
const checkUpdateButton = document.querySelector('#check-update');
const updateCard = document.querySelector('.update-card');
const releaseLink = document.querySelector('#release-link');
const updateSummary = document.querySelector('#update-summary');
const skipUpdateButton = document.querySelector('#skip-update');
const updateHistory = document.querySelector('#update-history');
const historyStatus = document.querySelector('#history-status');
const rollbackVersion = document.querySelector('#rollback-version');
const rollbackButton = document.querySelector('#rollback-update');
const rollbackSummary = document.querySelector('#rollback-summary');
const updaterSetup = document.querySelector('#updater-setup');
const macUpdater = /^mac/i.test(globalThis.navigator?.userAgentData?.platform || globalThis.navigator?.platform || '');
if (macUpdater) {
  updaterSetup.href = 'https://www.985monitor.xyz/bgm#mac';
  updaterSetup.textContent = 'macOS 安装与修复说明';
}
let historyVersions = [];
let historyLoading = false;
let updateBusy = false;
const DEFAULT_RELEASE_URL = 'https://github.com/0xuezhang985/985gmgn-helper/releases/latest';

let currentUpdateState = null;

document.querySelector('#version').textContent = `v${chrome.runtime.getManifest().version}`;

function setStatus(message, type = '') {
  status.textContent = message;
  status.className = type;
}

let lastHoldingAppState;
function isAlertSetting(key) {
  return /^(graduate|holdingSurge|enableHoldingSurge)/.test(key);
}

function holdingChainStatus(row) {
  if (row.muted) return 'App 已静音';
  if (row.stale) return '数据已过期';
  if (row.partial) return '仅部分数据';
  if (!row.watched) return '无持仓';
  const waiting = row.watched - row.priceReady - (row.missingCost || 0);
  const reasons = [];
  if (row.missingCost > 0) reasons.push('缺成本 ' + row.missingCost);
  if (waiting > 0) reasons.push('待行情 ' + waiting);
  return reasons.join('\n') || '就绪';
}

function renderHoldingCoverage(data) {
  const panel = document.querySelector('#holding-coverage');
  // Older tabs only return a hint. Never convert a missing report into a zero count.
  panel.hidden = !Array.isArray(data?.chains) || data.status === 'off'
    || ![data.wallets, data.watched, data.priceReady].every(Number.isInteger);
  if (panel.hidden) return;
  document.querySelector('#holding-wallets').textContent = data.wallets;
  document.querySelector('#holding-positions').textContent = data.watched;
  document.querySelector('#holding-ready').textContent = data.priceReady;
  const tbody = document.querySelector('#holding-chains');
  tbody.closest('.surge-breakdown').hidden = !data.chains.length;
  const rows = data.chains.map(row => {
    const tr = document.createElement('tr');
    const name = document.createElement('th');
    name.scope = 'row';
    name.textContent = row.chain.toUpperCase();
    tr.appendChild(name);
    for (const value of [row.wallets, row.watched, row.priceReady]) tr.insertCell().textContent = value;
    const state = tr.insertCell();
    state.textContent = holdingChainStatus(row);
    if (state.textContent !== '无持仓') state.className = state.textContent === '就绪' ? 'is-ok' : 'is-warn';
    return tr;
  });
  tbody.replaceChildren(...rows);
}

let healthRequest = 0;
async function refreshAlertHealth() {
  const id = ++healthRequest;
  const graduate = document.querySelector('#graduate-status');
  const holding = document.querySelector('#holding-surge-health');
  const selected = ['graduateFour', 'graduateFlap', 'graduatePump'].some(key => featureInputs[key].checked);
  const gradDirty = [...settingEdits.keys()].some(key => key.startsWith('graduate'));
  const holdDirty = [...settingEdits.keys()].some(key => key.startsWith('holdingSurge') || key === 'enableHoldingSurge');
  function status(el, text, state = '') {
    if (el.textContent !== text) el.textContent = text;
    el.className = 'sync-status ' + state;
  }
  const showGrad = selected && !gradDirty;
  const showHold = featureInputs.enableHoldingSurge.checked && !settingEdits.has('enableHoldingSurge');
  if (!showGrad) status(graduate, gradDirty ? '保存后应用提醒设置' : '未开启 · 勾选平台后保存');
  if (!showHold) {
    renderHoldingCoverage(null);
    status(holding, holdDirty ? '保存后应用提醒设置' : '监控已关闭');
  }
  if (!showGrad && !showHold) return;
  let tab;
  try {
    const tabs = await chrome.tabs.query({ url: 'https://gmgn.ai/*', currentWindow: true });
    tab = tabs?.find(t => t.active && !t.discarded) || tabs?.find(t => !t.discarded);
  } catch {}
  if (id !== healthRequest) return;
  async function ask(type, el) {
    let res;
    if (tab?.id != null) {
      try { res = await chrome.tabs.sendMessage(tab.id, { type }); } catch {}
    }
    if (id !== healthRequest) return;
    if (el === holding) renderHoldingCoverage(res?.ok ? res : null);
    if (tab?.id == null) return status(el, '请打开 GMGN 页面查看监控状态');
    if (!res?.ok || !res.hint) return status(el, 'GMGN 页面未连接，请刷新该页后再试', 'is-warn');
    const scope = !tab.active ? '后台 GMGN 页 · ' : '';
    const draft = el === holding && holdDirty ? '（按已保存设置统计）' : '';
    status(el, scope + res.hint + draft, res.status === 'ready' && !res.partial ? 'is-ok' : 'is-warn');
  }
  await Promise.all([showGrad && ask('graduation-health', graduate), showHold && ask('holding-surge-health', holding)]);
}

function renderGmgnHoldingSyncState(state) {
  lastHoldingAppState = state;
  if (!featureInputs.holdingSurgeFollowApp.checked) {
    gmgnHoldingSyncStatus.textContent = '独立监控，不受 App 开关影响';
    gmgnHoldingSyncStatus.className = 'sync-status';
    return;
  }
  if (!state?.synced) {
    gmgnHoldingSyncStatus.textContent = state?.reason === 'login-required'
      ? '未同步：请先在 GMGN 网页登录同一账号'
      : '暂未同步；读取失败时沿用插件开关，不会误关提醒';
    gmgnHoldingSyncStatus.className = 'sync-status is-warn';
    return;
  }
  const labels = { sol: 'SOL', bsc: 'BSC', base: 'Base' };
  const enabled = (Array.isArray(state.enabledChains) ? state.enabledChains : [])
    .map((chain) => labels[chain] || chain).join('、');
  gmgnHoldingSyncStatus.textContent = enabled
    ? `GMGN App 开关已同步：${enabled} 已开启`
    : 'GMGN App 开关已同步：持仓价格提醒未开启';
  gmgnHoldingSyncStatus.className = 'sync-status is-ok';
}

function short985Account(raw) {
  const value = String(raw || '');
  return value.length > 14 ? `${value.slice(0, 6)}…${value.slice(-5)}` : value;
}

function renderMonitor985SyncState(state) {
  if (!state?.connected) {
    monitor985SyncStatus.textContent = '未连接：请确认 985monitor 网页已登录（无需刷新）';
    monitor985SyncStatus.className = 'sync-status is-warn';
    return;
  }
  const account = String(state.displayName || '').trim() || short985Account(state.accountId);
  monitor985SyncStatus.textContent = `985monitor 账号配置已连接${account ? `：${account}` : ''}`;
  monitor985SyncStatus.className = 'sync-status is-ok';
}

function parseDevList(text) {
  const entries = new Map();
  const errors = [];

  text.split(/\r?\n/).forEach((rawLine, index) => {
    const line = rawLine.trim();
    if (!line) return;

    const match = line.match(/^(0x[a-fA-F0-9]{40})(?:[\s,，|]+(.*))?$/);
    if (!match || !ADDRESS_RE.test(match[1])) {
      errors.push(index + 1);
      return;
    }

    const address = match[1].toLowerCase();
    entries.set(address, { address, label: (match[2] || '').trim() });
  });

  return { entries: [...entries.values()], errors };
}

function formatDevList(entries) {
  return entries
    .map((entry) => `${entry.address}${entry.label ? ` ${entry.label}` : ''}`)
    .join('\n');
}

const pumpFilterInputs = {
  graduatePumpBundle: document.querySelector('#pump-bundle'),
  graduatePumpMinSeconds: document.querySelector('#pump-seconds'),
  graduatePumpMinHolders: document.querySelector('#pump-holders'),
  graduatePumpTop10: document.querySelector('#pump-top10'),
};

function renderPumpFilterSummary() {
  const summary = document.querySelector('#pump-filter-summary');
  const [bundle, seconds, holders, top10] = Object.values(pumpFilterInputs).map(input => input.valueAsNumber);
  if (!featureInputs.graduatePumpFilter.checked) summary.textContent = '过滤已关闭';
  else if (Object.values(pumpFilterInputs).some(input => !input.validity.valid)) summary.textContent = '请检查参数';
  else summary.textContent = [
    bundle && '捆绑 ≥' + bundle + '%',
    seconds && '耗时 <' + seconds + 's',
    holders && top10 && ('<' + holders + '人且前十 ≥' + top10 + '%'),
  ].filter(Boolean).join(' · ') || '未启用规则';
}

function setPumpInput(key, value) {
  const input = pumpFilterInputs[key];
  input.value = Number.isInteger(value) && value >= 0 && value <= Number(input.max) ? value : DEFAULTS[key];
}

// Track explicit user edits, not the stale snapshot from when this popup opened.
const settingEdits = new Map();
let settingEditRevision = 0;
const settingControls = {
  ...featureInputs, ...transparencyInputs, ...pumpFilterInputs,
  watchedDevs: devListInput, highlightColor: colorInput,
  holdingSurgeThreshold: surgeThresholdInput, holdingSurgeCooldown: surgeCooldownInput,
  holdingSurge5mThreshold: surge5mInput, alertDurationSec: durationInput,
  similarTokenCacheMinutes: similarTokenCacheInput, flapRpc: flapRpcInput,
  trackedCaMinutes: trackedCaMinutesInput,
  markedHolders: markedListInput,
  ...Object.fromEntries(Object.entries(badgeColorInputs).map(([key, input]) => [`badgeColors.${key}`, input])),
  ...Object.fromEntries(Object.entries(fomoFeedTypeInputs).map(([key, input]) => [`fomoFeedTypes.${key}`, input])),
  'feedSound.on': feedSoundOnInput, 'feedSound.kind': feedSoundKindInput, 'feedSound.volume': feedSoundVolumeInput,
  'addWalletStarPref.on': specialWalletDefaultHighlightInput,
  'addWalletStarPref.pin': specialWalletDefaultPinInput, 'addWalletStarPref.color': specialWalletDefaultColorInput,
};
for (const [path, input] of Object.entries(settingControls)) {
  for (const event of ['input', 'change']) input.addEventListener(event, () => settingEdits.set(path, ++settingEditRevision));
}

for (const [key, input] of Object.entries(settingControls)) {
  if (isAlertSetting(key)) input.addEventListener('change', () => {
    renderGmgnHoldingSyncState(lastHoldingAppState);
    refreshAlertHealth();
  });
}
for (const input of [featureInputs.graduatePumpFilter, ...Object.values(pumpFilterInputs)]) {
  input.addEventListener('input', renderPumpFilterSummary);
}
document.querySelector('#pump-filter-reset').addEventListener('click', () => {
  featureInputs.graduatePumpFilter.checked = true;
  settingEdits.set('graduatePumpFilter', ++settingEditRevision);
  for (const key of Object.keys(pumpFilterInputs)) {
    setPumpInput(key, DEFAULTS[key]);
    settingEdits.set(key, ++settingEditRevision);
  }
  renderPumpFilterSummary();
  refreshAlertHealth();
});

window.setInterval(() => { if (!document.hidden) refreshAlertHealth(); }, 6000);

// Keep the general save bar in normal flow while the independent strategy editor is in view.
const strategyEditorHost = document.querySelector('#buy-strategy-editor');
if (strategyEditorHost && typeof IntersectionObserver !== 'undefined') {
  const saveBar = document.querySelector('.save-bar');
  new IntersectionObserver(([entry]) => {
    saveBar?.classList.toggle('strategy-in-view', entry.isIntersecting && entry.intersectionRect.height > 0);
  }, { threshold: 0.001 }).observe(strategyEditorHost);
}

chrome.storage.local.get(DEFAULTS, (stored) => {
  renderBuyStrategies(stored.priorityBuyStrategies);
  renderBuyStrategyPickers(stored.specialWallets);
  for (const [key, input] of Object.entries(featureInputs)) {
    input.checked = DEFAULTS[key] === false ? stored[key] === true : stored[key] !== false;
  }
  renderGmgnHoldingSyncState(lastHoldingAppState);
  refreshAlertHealth();
  for (const key of Object.keys(pumpFilterInputs)) setPumpInput(key, stored[key]);
  renderPumpFilterSummary();
  for (const key of Object.keys(transparencyInputs)) setTransparencyInput(key, stored[key]);
  devListInput.value = formatDevList(
    Array.isArray(stored.watchedDevs) ? stored.watchedDevs : [],
  );
  colorInput.value = stored.highlightColor || DEFAULTS.highlightColor;
  const storedBadgeColors = stored.badgeColors && typeof stored.badgeColors === 'object'
    ? stored.badgeColors : {};
  for (const [key, input] of Object.entries(badgeColorInputs)) {
    input.value = storedBadgeColors[key] || DEFAULTS.badgeColors[key];
  }
  surgeThresholdInput.value = String(stored.holdingSurgeThreshold || DEFAULTS.holdingSurgeThreshold);
  surge5mInput.value = String(stored.holdingSurge5mThreshold || DEFAULTS.holdingSurge5mThreshold);
  durationInput.value = String(stored.alertDurationSec || DEFAULTS.alertDurationSec);
  surgeCooldownInput.value = String(stored.holdingSurgeCooldown || DEFAULTS.holdingSurgeCooldown);
  similarTokenCacheInput.value = String([1, 5, 10, 30].includes(Number(stored.similarTokenCacheMinutes))
    ? Number(stored.similarTokenCacheMinutes) : DEFAULTS.similarTokenCacheMinutes);
  trackedCaMinutesInput.value = String(normalizeTrackedCaMinutes(stored.trackedCaMinutes));
  flapRpcInput.value = String(stored.flapRpc || '');
  const feedSound = stored.feedSound && typeof stored.feedSound === 'object'
    ? stored.feedSound : DEFAULTS.feedSound;
  feedSoundOnInput.checked = feedSound.on === true;
  feedSoundKindInput.value = FEED_SOUND_KINDS.includes(feedSound.kind)
    ? feedSound.kind : DEFAULTS.feedSound.kind;
  feedSoundVolumeInput.value = String([30, 50, 70, 100].includes(Number(feedSound.volume))
    ? Number(feedSound.volume) : DEFAULTS.feedSound.volume);
  const starPref = stored.addWalletStarPref && typeof stored.addWalletStarPref === 'object'
    ? stored.addWalletStarPref : DEFAULTS.addWalletStarPref;
  specialWalletDefaultHighlightInput.checked = starPref.on === true;
  specialWalletDefaultPinInput.checked = starPref.pin === true;
  specialWalletDefaultColorInput.value = String(starPref.color || DEFAULTS.addWalletStarPref.color);
  const storedFomoTypes = stored.fomoFeedTypes && typeof stored.fomoFeedTypes === 'object'
    ? stored.fomoFeedTypes : DEFAULTS.fomoFeedTypes;
  for (const [key, input] of Object.entries(fomoFeedTypeInputs)) {
    input.checked = storedFomoTypes[key] !== false;
  }
  markedListInput.value = markedToText(
    Array.isArray(stored.markedHolders) ? stored.markedHolders : DEFAULTS.markedHolders);
  const count = Array.isArray(stored.watchedDevs) ? stored.watchedDevs.length : 0;
  setStatus(`已配置 ${count} 个重点 Dev`);
});

chrome.storage.local.get({ gmgnHoldingSignalSyncState: null }, (stored) => {
  renderGmgnHoldingSyncState(stored.gmgnHoldingSignalSyncState);
});

chrome.storage.local.get({ monitor985SyncStateV1: null }, (stored) => {
  renderMonitor985SyncState(stored.monitor985SyncStateV1);
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === 'local') {
    for (const key of ['alertDurationSec', 'holdingSurge5mThreshold', 'holdingSurgeThreshold', 'holdingSurgeCooldown']) {
      if (changes[key] && !settingEdits.has(key)) settingControls[key].value = String(changes[key].newValue ?? DEFAULTS[key]);
    }
    for (const key of Object.keys(featureInputs)) {
      if (changes[key] && !settingEdits.has(key)) {
        const value = changes[key].newValue ?? DEFAULTS[key];
        featureInputs[key].checked = key === 'enableXxyyStyle' ? value === true : value;
      }
    }
    if (Object.keys(changes).some(key => key.startsWith('graduatePump'))) {
      for (const key of Object.keys(pumpFilterInputs)) {
        if (changes[key] && !settingEdits.has(key)) setPumpInput(key, changes[key].newValue);
      }
      renderPumpFilterSummary();
    }
    if ((changes.enableHoldingSurge && !settingEdits.has('enableHoldingSurge'))
      || (changes.holdingSurgeFollowApp && !settingEdits.has('holdingSurgeFollowApp'))) {
      renderGmgnHoldingSyncState(lastHoldingAppState);
      refreshAlertHealth();
    }
    if (changes.trackedCaMinutes && !settingEdits.has('trackedCaMinutes')) {
      trackedCaMinutesInput.value = String(normalizeTrackedCaMinutes(changes.trackedCaMinutes.newValue));
    }
    if (changes.similarTokenPanelTransparency && !settingEdits.has('similarTokenPanelTransparency')) {
      setTransparencyInput('similarTokenPanelTransparency', changes.similarTokenPanelTransparency.newValue);
    }
  }
  if (areaName === 'local' && changes.gmgnHoldingSignalSyncState) {
    renderGmgnHoldingSyncState(changes.gmgnHoldingSignalSyncState.newValue);
  }
  if (areaName === 'local' && changes.monitor985SyncStateV1) {
    renderMonitor985SyncState(changes.monitor985SyncStateV1.newValue);
  }
});

saveButton.addEventListener('click', async () => {
  if (saveButton.disabled) return;
  if (!settingEdits.size) { setStatus('没有待保存的改动'); return; }
  for (const [key, input] of Object.entries(pumpFilterInputs)) {
    if (!settingEdits.has(key) || input.validity.valid) continue;
    document.querySelector('#pump-filter-settings').open = true;
    input.focus();
    setStatus(`Pump 过滤参数需要填写 ${input.min}–${input.max} 的整数`, 'error');
    return;
  }
  if (settingEdits.has('alertDurationSec') && !durationInput.reportValidity()) return;
  const parsed = parseDevList(devListInput.value);
  if (settingEdits.has('watchedDevs') && parsed.errors.length) {
    setStatus(`第 ${parsed.errors.join('、')} 行不是完整的 BSC 钱包地址`, 'error');
    return;
  }

  // 填了自定义 RPC 就得先拿到该域名的访问权限，拿不到要说清楚，不能默默用不了
  const rpc = flapRpcInput.value.trim();
  if (rpc && settingEdits.has('flapRpc') && !/^https:\/\//i.test(rpc)) {
    setStatus('自定义 RPC 需要以 https:// 开头', 'error');
    return;
  }

  const next = {
    ...Object.fromEntries(
      Object.entries(featureInputs).map(([key, input]) => [key, input.checked]),
    ),
    ...Object.fromEntries(Object.entries(pumpFilterInputs).map(([key, input]) => [key, input.valueAsNumber])),
    watchedDevs: parsed.entries,
    ...Object.fromEntries(Object.entries(transparencyInputs).map(([key, input]) => [key, Number(input.value)])),
    highlightColor: colorInput.value || DEFAULTS.highlightColor,
    badgeColors: Object.fromEntries(
      Object.entries(badgeColorInputs)
        .map(([key, input]) => [key, input.value || DEFAULTS.badgeColors[key]]),
    ),
    holdingSurgeThreshold: Number(surgeThresholdInput.value) || DEFAULTS.holdingSurgeThreshold,
    holdingSurge5mThreshold: Number(surge5mInput.value) || DEFAULTS.holdingSurge5mThreshold,
    alertDurationSec: Number(durationInput.value) || DEFAULTS.alertDurationSec,
    holdingSurgeCooldown: Number(surgeCooldownInput.value) || DEFAULTS.holdingSurgeCooldown,
    similarTokenCacheMinutes: [1, 5, 10, 30].includes(Number(similarTokenCacheInput.value))
      ? Number(similarTokenCacheInput.value) : DEFAULTS.similarTokenCacheMinutes,
    trackedCaMinutes: normalizeTrackedCaMinutes(trackedCaMinutesInput.value),
    flapRpc: flapRpcInput.value.trim(),
    feedSound: {
      on: feedSoundOnInput.checked,
      kind: FEED_SOUND_KINDS.includes(feedSoundKindInput.value)
        ? feedSoundKindInput.value : DEFAULTS.feedSound.kind,
      volume: [30, 50, 70, 100].includes(Number(feedSoundVolumeInput.value))
        ? Number(feedSoundVolumeInput.value) : DEFAULTS.feedSound.volume,
    },
    addWalletStarPref: {
      on: specialWalletDefaultHighlightInput.checked,
      pin: specialWalletDefaultPinInput.checked,
      color: specialWalletDefaultColorInput.value || DEFAULTS.addWalletStarPref.color,
    },
    fomoFeedTypes: Object.fromEntries(
      Object.entries(fomoFeedTypeInputs).map(([key, input]) => [key, input.checked]),
    ),
    markedHolders: markedFromText(markedListInput.value),
  };

  const edits = new Map(settingEdits);
  saveButton.disabled = true;
  try {
    const denied = rpc && edits.has('flapRpc') && !(await ensureRpcPermission(rpc));
    if (denied) {
      edits.delete('flapRpc');
      if (!edits.size) {
        setStatus('未获得 RPC 访问权限，已保留原配置和草稿', 'error');
        return;
      }
    }
    const keys = [...new Set([...edits.keys()].map(path => path.split('.')[0]))];
    const current = await chrome.storage.local.get(keys);
    const patch = {};
    for (const path of edits.keys()) {
      const [key, field] = path.split('.');
      if (field) {
        patch[key] ||= { ...DEFAULTS[key], ...current[key] };
        patch[key][field] = next[key][field];
      } else patch[key] = next[key];
    }
    await chrome.storage.local.set(patch);
    if ([...edits.keys()].some(isAlertSetting)) window.setTimeout(refreshAlertHealth, 250);
    for (const [path, revision] of edits) {
      if (settingEdits.get(path) === revision) settingEdits.delete(path);
    }
    if (edits.has('watchedDevs') && !settingEdits.has('watchedDevs')) devListInput.value = formatDevList(parsed.entries);
    if (denied) setStatus(`已保存其他 ${edits.size} 项；未获得 RPC 访问权限，已保留原配置和草稿`, 'error');
    else setStatus(`已保存 ${edits.size} 项改动`, 'success');
  } catch (error) {
    setStatus(`保存失败：${error?.message || error}`, 'error');
  } finally { saveButton.disabled = false; }
});

function sendRuntimeMessage(message) {
  return new Promise((resolve, reject) => {
    const timeoutMs = { 'get-update-state': 5000, 'check-update': 35000, 'update-history': 35000 }[message?.type] || 0;
    let settled = false;
    const finish = (error, response) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (error) reject(error);
      else resolve(response);
    };
    // Do not cancel writes (especially install/rollback) on a UI read deadline.
    const timer = timeoutMs ? setTimeout(() => finish(new Error('版本请求超时，请重新检查')), timeoutMs) : null;
    try {
      chrome.runtime.sendMessage(message, (response) => {
        const error = chrome.runtime.lastError?.message;
        finish(error ? new Error(error) : null, response);
      });
    } catch (error) { finish(error); }
  });
}

function renderUpdateState(state) {
  currentUpdateState = state;
  const label = (value) => {
    checkUpdateButton.textContent = value;
  };
  updateCard.classList.toggle('has-update', Boolean(state?.updateAvailable));
  releaseLink.hidden = !state?.latestVersion;
  releaseLink.dataset.url = state?.releaseUrl || DEFAULT_RELEASE_URL;
  updateSummary.textContent = state?.summary || (state?.latestVersion ? '暂未取得本版简介，可查看完整说明。' : '检查更新后显示本版简介。');
  skipUpdateButton.hidden = !state?.updateAvailable && !state?.skipped;
  skipUpdateButton.textContent = state?.skipped ? '恢复本次更新提醒' : '跳过本次更新';
  setUpdateBusy(updateBusy);

  if (!state) {
    updateStatus.textContent = '尚未检查更新';
    label('检查更新');
    return;
  }

  if (state.updateAvailable) {
    updateStatus.textContent = `发现 v${state.latestVersion}，当前 v${state.currentVersion}`;
    label(state.updaterInstalled ? '一键升级' : '打开 GitHub');
    return;
  }

  if (state.skipped) {
    updateStatus.textContent = `已跳过 v${state.latestVersion}，当前保留 v${state.currentVersion}；以后有新版仍会提醒`;
    label('检查其它更新');
    return;
  }

  if (state.status === 'error') {
    updateStatus.textContent = `检查失败：${state.error || '请稍后重试'}`;
    label('重新检查');
    return;
  }

  if (state.status === 'updater_missing') {
    updateStatus.textContent = macUpdater
      ? 'Mac 本地更新器未安装。首次运行 .pkg 后，请加载固定目录中的扩展。'
      : '本地更新器未安装，可前往 GitHub';
    label(macUpdater ? 'Mac 安装说明' : '打开 GitHub');
    return;
  }

  updateStatus.textContent = `当前 v${state.currentVersion} 已是最新版`;
  label('重新检查');
}

function openReleasePage() {
  const url = currentUpdateState?.releaseUrl || DEFAULT_RELEASE_URL;
  chrome.tabs.create({ url: /^https:\/\/github\.com\/0xuezhang985\/985gmgn-helper\/releases(?:\/|$)/.test(url) ? url : DEFAULT_RELEASE_URL });
}

function setUpdateBusy(busy) {
  updateBusy = busy;
  checkUpdateButton.disabled = busy;
  skipUpdateButton.disabled = busy;
  rollbackVersion.disabled = busy;
  rollbackButton.disabled = busy || !rollbackVersion.value || Number(currentUpdateState?.protocolVersion) < 2;
}

function selectRollbackVersion() {
  const release = historyVersions.find((item) => item.version === rollbackVersion.value);
  rollbackSummary.hidden = !release;
  rollbackSummary.textContent = release?.summary || '';
  setUpdateBusy(updateBusy);
}

updateHistory.addEventListener('toggle', async () => {
  if (!updateHistory.open || historyLoading || historyVersions.length) return;
  if (!currentUpdateState || currentUpdateState.status === 'error') {
    historyStatus.textContent = '请先完成上方版本检查，再重新展开历史列表。';
    return;
  }
  if (Number(currentUpdateState?.protocolVersion) < 2) {
    historyStatus.textContent = macUpdater
      ? '历史回退需要 Mac 本地更新器，请查看首次安装说明。'
      : '历史回退需要新版本地更新器。首次运行新版安装器“安装 / 修复”后即可使用，设置不会清空。';
    updaterSetup.hidden = false;
    return;
  }
  historyLoading = true;
  historyStatus.textContent = '正在读取官方历史版本…';
  try {
    const result = await sendRuntimeMessage({ type: 'update-history' });
    if (!result?.ok) throw new Error(result?.error || '读取失败');
    historyVersions = Array.isArray(result.versions) ? result.versions : [];
    rollbackVersion.replaceChildren(new Option('请选择要回退的版本', ''));
    historyVersions.forEach((item) => rollbackVersion.add(new Option(`v${item.version}`, item.version)));
    historyStatus.textContent = historyVersions.length ? '最近 10 个可用旧版；已撤回的版本不提供回退。' : '暂无可回退的正式版本。';
    updaterSetup.hidden = true;
  } catch (error) {
    historyStatus.textContent = `读取失败：${error.message}。收起后重新展开可重试。`;
  } finally { historyLoading = false; }
});
rollbackVersion.addEventListener('change', selectRollbackVersion);

rollbackButton.addEventListener('click', async () => {
  if (updateBusy || !historyVersions.some((item) => item.version === rollbackVersion.value)) return;
  setUpdateBusy(true);
  try {
    updateStatus.textContent = `正在校验并回退到 v${rollbackVersion.value}，保留个人设置…`;
    const result = await sendRuntimeMessage({ type: 'rollback-update', version: rollbackVersion.value });
    if (!result?.ok) throw new Error(result?.error || '回退失败');
    updateStatus.textContent = result.shouldReload === false ? '当前已是所选版本' : `已回退到 v${result.updatedVersion}，正在重载扩展…`;
  } catch (error) { updateStatus.textContent = `回退未完成：${error.message}`; }
  finally { setUpdateBusy(false); }
});

skipUpdateButton.addEventListener('click', async () => {
  if (updateBusy) return;
  setUpdateBusy(true);
  try {
    const result = await sendRuntimeMessage({ type: 'skip-update', version: currentUpdateState?.skipped ? '' : currentUpdateState?.latestVersion });
    if (result?.ok === false) throw new Error(result.error || '保存失败');
    renderUpdateState(result);
  } catch (error) { updateStatus.textContent = `设置失败：${error.message}`; }
  finally { setUpdateBusy(false); }
});

async function refreshUpdateState() {
  updateStatus.textContent = '正在检查最新版本…';
  try {
    const state = await sendRuntimeMessage({ type: 'check-update' });
    if (!state || !['latest', 'available', 'skipped', 'error', 'updater_missing'].includes(state.status)) {
      throw new Error('后台未返回有效检查结果，请重新检查');
    }
    renderUpdateState(state);
  } catch (error) {
    const detail = String(error?.message || '请重新检查');
    renderUpdateState({
      status: 'error',
      currentVersion: chrome.runtime.getManifest().version,
      updaterInstalled: currentUpdateState?.updaterInstalled ?? null,
      updateAvailable: false,
      releaseUrl: DEFAULT_RELEASE_URL,
      error: /message (?:channel|port) closed|receiving end does not exist|context invalidated/i.test(detail)
        ? '后台连接已中断，请重新检查；若反复失败，请重新加载扩展。' : detail,
    });
  }
}

releaseLink.addEventListener('click', (event) => {
  event.preventDefault();
  openReleasePage();
});

checkUpdateButton.addEventListener('click', async () => {
  if (updateBusy) return;
  setUpdateBusy(true);
  try {
    if (currentUpdateState?.status === 'updater_missing') {
      if (macUpdater) chrome.tabs.create({ url: updaterSetup.href });
      else openReleasePage();
      return;
    }
    if (currentUpdateState?.updateAvailable) {
      updateStatus.textContent = '正在下载并安装新版…';
      const result = await sendRuntimeMessage({ type: 'install-update', version: currentUpdateState.latestVersion });
      if (!result?.ok) throw new Error(result?.error || '升级失败');
      updateStatus.textContent = result.shouldReload === false ? '当前已是所选版本' : `已升级到 v${result.updatedVersion}，正在重载扩展并刷新 GMGN 页面…`;
      return;
    }
    await refreshUpdateState();
  } catch (error) {
    updateStatus.textContent = `升级检查失败：${error.message || '未知错误'}`;
  } finally { setUpdateBusy(false); }
});

async function initializeUpdateState() {
  setUpdateBusy(true);
  try {
    try { renderUpdateState(await sendRuntimeMessage({ type: 'get-update-state' })); }
    catch { /* A lost cached-state response must not prevent a fresh check. */ }
    await refreshUpdateState();
  } finally { setUpdateBusy(false); }
}
initializeUpdateState();

function renderBuyStrategies(raw) {
  buyStrategyConfig = raw;
  if (!buyStrategyEditor) buyStrategyEditor = GdhBuyStrategies.createEditor(strategyEditorHost, raw, buyStrategyWallets);
  else buyStrategyEditor.sync(raw, buyStrategyWallets);
}
function renderBuyStrategyPickers(wallets) {
  buyStrategyWallets = wallets;
  buyStrategyEditor?.sync(buyStrategyConfig, wallets);
}
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes.priorityBuyStrategies) renderBuyStrategies(changes.priorityBuyStrategies.newValue);
  if (changes.specialWallets) renderBuyStrategyPickers(changes.specialWallets.newValue);
});

// Per-wallet opt-in; never overwrite the latest color/pin preferences on save.
function renderPriorityWallets(list) {
  const host = document.querySelector('#priority-wallet-list');
  host.replaceChildren();
  const rows = Array.isArray(list) ? list : [];
  if (!rows.length) { host.textContent = '暂无特别关注钱包，请先用已有 ☆ / 特别关注管理添加。'; return; }
  for (const wallet of rows) {
    const label = document.createElement('label'); label.className = 'control-row';
    const text = document.createElement('span');
    text.textContent = wallet.label || `${String(wallet.address).slice(0, 6)}…${String(wallet.address).slice(-4)}`;
    text.title = String(wallet.address || '');
    const input = document.createElement('input'); input.type = 'checkbox'; input.checked = wallet.persistentPin === true;
    input.setAttribute('aria-label', `${text.textContent} 重点提醒`);
    input.addEventListener('change', async () => {
      input.disabled = true;
      try {
        const stored = await chrome.storage.local.get({ specialWallets: [] });
        await chrome.storage.local.set({ specialWallets: stored.specialWallets.map((item) => item.address === wallet.address
          ? { ...item, persistentPin: input.checked } : item) });
      } catch { input.checked = !input.checked; text.textContent = '保存失败，请重试'; }
      finally { input.disabled = false; }
    });
    label.append(text, input); host.appendChild(label);
  }
}
chrome.storage.local.get({ specialWallets: [] }, (stored) => renderPriorityWallets(stored.specialWallets));
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.specialWallets) renderPriorityWallets(changes.specialWallets.newValue);
});
