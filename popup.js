'use strict';

if (new URLSearchParams(location.search).get('rules') === '1') {
  initWalletRules(new URLSearchParams(location.search));
} else {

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
  mergeTrackingTrades: true,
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
  mergeTrackingTrades: document.querySelector('#merge-tracking-trades'),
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

}

// The rules tab never initializes the settings popup, its update checks or its save handler.
async function initWalletRules(params) {
  const KEY = 'walletRulesV1', LANG = 'walletRulesLangV1';
  const MUTES = 'walletTokenMutesV1';
  const storage = chrome.storage.local;
  const $ = id => document.getElementById('wr-' + id);
  document.body.replaceChildren(document.getElementById('wallet-rules-page').content);
  document.body.classList.add('wr');
  const shell = document.querySelector('.wr-shell');
  const translations = [...shell.querySelectorAll('[data-zh]')].map(node => [node, node.textContent]);
  const numbers = ['min', 'max', 'mcMin', 'mcMax', 'age', 'cool'];
  const networks = ['bsc', 'sol', 'eth', 'base', 'robinhood', 'arc', 'xlayer', 'hyperevm'];
  const sounds = ['', 'beep', 'bell', 'chime', 'rise', 'radar', 'alarm'];
  const blank = { mask: 31, min: 0, max: 0, mcMin: 0, mcMax: 0, age: 0, cool: 0, chains: [], color: '', pin: false, sound: '' };
  const empty = { enabled: false, rev: 0, groups: [], personal: {}, labels: {} };
  let db = empty, pending = null, stale = false, dirty = false, zh = false;
  let groupView = false, selected = '', explicit = false, mask = 31;
  let addresses = new Set(), inherited = new Map();
  const t = (en, cn) => zh ? cn : en;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const unique = values => [...new Set(values)];
  const short = addr => addr.slice(0, 7) + '…' + addr.slice(-5);

  function check(ok, en = 'Invalid wallet rules JSON.', cn = '钱包规则 JSON 格式无效。') {
    if (!ok) throw new Error(t(en, cn));
  }

  function address(raw) {
    const value = typeof raw === 'string' ? raw.trim() : '';
    if (/^0x[a-f0-9]{40}$/i.test(value)) return value.toLowerCase();
    return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value) ? value : '';
  }

  function wallet(raw) {
    const key = address(raw);
    check(key, 'Enter a full EVM or Solana address.', '请输入完整的 EVM 或 Solana 地址。');
    return key;
  }

  function name(value, allowEmpty = false) {
    check(typeof value === 'string' && !/[\r\n\0]/.test(value) && (allowEmpty || value.trim()),
      'Invalid or missing name.', '名称为空或包含无效字符。');
    return value.trim();
  }

  function rule(raw) {
    check(record(raw) && Object.keys(raw).every(key => Object.hasOwn(blank, key)));
    check(Number.isInteger(raw.mask) && raw.mask >= 0 && raw.mask <= 31);
    for (const key of numbers) {
      check(Number.isFinite(raw[key]) && raw[key] >= 0, 'Use non-negative numbers.', '请输入非负数。');
    }
    check(!raw.max || raw.max >= raw.min, 'Check the amount range.', '最大金额不能小于最小金额。');
    check(!raw.mcMax || raw.mcMax >= raw.mcMin, 'Check the market cap range.', '最大市值不能小于最小市值。');
    check(Array.isArray(raw.chains) && raw.chains.every(c => typeof c === 'string' && /^[a-z0-9][a-z0-9_-]{0,19}$/.test(c)),
      'Chain IDs: 1–20 lowercase letters, digits, _ or -. Start with a letter or digit.',
      '链名为 1–20 位小写字母、数字、下划线或短横线，以字母或数字开头。');
    const chains = unique(raw.chains);
    check(chains.length <= 32, 'Select at most 32 networks.', '最多选择 32 条链。');
    check(typeof raw.color === 'string' && (!raw.color || /^#[a-f0-9]{6}$/i.test(raw.color)),
      'Use #rrggbb or clear the color.', '请填写 #rrggbb 或清空颜色。');
    check(typeof raw.pin === 'boolean' && sounds.includes(raw.sound));
    return { ...blank, ...raw, chains, color: raw.color.toLowerCase() };
  }

  function walletMap(raw, parse) {
    check(record(raw));
    const result = {};
    for (const key of Object.keys(raw).sort()) {
      const addr = wallet(key);
      check(!Object.hasOwn(result, addr), 'Duplicate wallet address.', '钱包地址重复。');
      result[addr] = parse(raw[key]);
    }
    return result;
  }

  function config(raw) {
    check(record(raw) && typeof raw.enabled === 'boolean' && Number.isSafeInteger(raw.rev) && raw.rev >= 0 && Array.isArray(raw.groups));
    const names = new Set();
    const groups = raw.groups.map(g => {
      check(record(g) && Array.isArray(g.members) && (g.native === undefined || typeof g.native === 'boolean'));
      const title = name(g.name);
      const key = (g.native ? 'gmgn:' : 'local:') + title;
      check(!names.has(key), 'Duplicate group name.', '分组名称重复。');
      names.add(key);
      const group = { name: title, members: unique(g.members.map(wallet)), rule: g.rule === null ? null : rule(g.rule) };
      if (g.native !== undefined) group.native = g.native;
      return group;
    });
    return { enabled: raw.enabled, rev: raw.rev, groups, personal: walletMap(raw.personal, rule), labels: walletMap(raw.labels, v => name(v, true)) };
  }

  function indexWallets() {
    addresses = new Set([...Object.keys(db.personal), ...Object.keys(db.labels)]);
    inherited = new Map();
    db.groups.forEach((group, i) => {
      for (const addr of group.members) {
        addresses.add(addr);
        if (group.rule && !inherited.has(addr)) inherited.set(addr, i);
      }
    });
  }

  function status(text, error = false) {
    $('status').textContent = text;
    $('status').classList.toggle('wr-error', error);
  }

  function conflict() {
    stale = true;
    if ($('transfer').open) $('transfer').close();
    $('conflict').hidden = false;
    $('conflict-text').textContent = t('Rules changed elsewhere. Reload before saving.', '其他页面已更改规则，请重新载入后再保存。');
    for (const id of ['save', 'enabled', 'import', 'restore', 'delete', 'up', 'down']) $(id).disabled = true;
  }

  function master() {
    $('enabled').checked = db.enabled;
    $('state').textContent = db.enabled ? t('Enabled', '已开启') : t('Paused', '已暂停');
  }

  function canLeave() {
    return !dirty || confirm(t('Discard unsaved changes?', '放弃未保存的修改？'));
  }

  // Serialize extension tabs, then compare the full snapshot as well as the revision.
  // Never put unrelated popup preferences or an unsaved editor draft in a write.
  async function commit(next, after) {
    if (stale || pending) return;
    try {
      pending = config({ ...next, rev: db.rev + 1 });
      shell.inert = true;
      await navigator.locks.request(KEY, async () => {
        const current = await storage.get(KEY);
        if (stale || !same(current[KEY] === undefined ? empty : config(current[KEY]), db)) return conflict();
        await storage.set({ [KEY]: pending });
        if (!same(config((await storage.get(KEY))[KEY]), pending)) conflict();
      });
      if (stale) return;
      db = pending;
      indexWallets();
      if (after) after();
      status(t('Saved', '已保存') + ' · r' + db.rev + (dirty ? t(' · Draft not saved', ' · 草稿尚未保存') : ''));
    } catch (err) {
      status(t('Not saved: ', '未保存：') + err.message, true);
    } finally {
      pending = null;
      shell.inert = false;
      master();
    }
  }

  function element(tag, text, className) {
    const node = document.createElement(tag);
    node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function button(text, action, className) {
    const node = element('button', text, className);
    node.type = 'button';
    node.addEventListener('click', action);
    return node;
  }

  function paged(host, items, makeRow) {
    host.replaceChildren();
    let offset = 0;
    function more() {
      const page = items.slice(offset, offset + 80);
      for (const item of page) host.append(makeRow(item));
      offset += page.length;
      if (offset < items.length) {
        const next = button(t('Show more', '显示更多') + ' · ' + (items.length - offset), () => {
          next.remove();
          more();
        }, 'wr-more');
        host.append(next);
      }
    }
    more();
  }

  function groupTitle(i) {
    return '#' + (i + 1) + ' · ' + db.groups[i].name;
  }

  // Mutes are an independent, background-owned list. Never commit or reload a rule draft here.
  let mutedPairs, muteScope = '';

  function muteStatus(message, error = false) {
    $('mute-status').textContent = message;
    $('mute-status').classList.toggle('wr-error', error);
  }

  async function changeMute(action, item) {
    if ($('mute-form').inert) return;
    $('mute-form').inert = $('mute-list').inert = true;
    muteStatus(t('Saving…', '正在保存…'));
    try {
      const result = await chrome.runtime.sendMessage({ type: 'gdh-wallet-token-mute', action, item });
      if (result?.error === 'invalid') throw new Error(t('Check the chain and both addresses.', '请检查链名和两个地址。'));
      if (result?.error === 'storage') throw new Error(t('Cannot update local storage.', '无法更新本地存储。'));
      if (!result?.ok) throw new Error(result?.error || t('No confirmation from the extension.', '插件未确认操作。'));
      if (action === 'add') {
        $('mute-token').value = $('mute-symbol').value = '';
        muteStatus(t('Pair muted.', '已添加屏蔽。'));
      } else {
        muteStatus(t('Pair unmuted.', '已解除屏蔽。'));
      }
    } catch (error) {
      muteStatus(t('Not saved: ', '未保存：') + error.message, true);
    } finally {
      $('mute-form').inert = $('mute-list').inert = false;
    }
  }

  function muteRow(item) {
    const row = element('div', '', 'wr-mute-pair');
    const owner = element('div', ''), coin = element('div', '');
    const label = item.label || db.labels[item.wallet] || t('Unnamed wallet', '未命名钱包');
    const symbol = item.symbol || t('Unnamed token', '未命名代币');
    const title = element('b', symbol);
    title.prepend(element('strong', item.chain.toUpperCase()));
    owner.title = label;
    coin.title = item.chain.toUpperCase() + ' · ' + symbol;
    owner.append(element('b', label), element('small', item.wallet));
    coin.append(title, element('small', item.token));
    row.append(owner, coin, button(t('Unmute', '解除'), () => changeMute('remove', item)));
    return row;
  }

  function muteList() {
    const query = $('mute-search').value.trim(), lower = query.toLowerCase();
    const chain = $('mute-filter').value;
    const matchesAddress = addr => addr.includes(addr.startsWith('0x') ? lower : query);
    const items = mutedPairs.filter(item => (!muteScope || item.wallet === muteScope) &&
      (!chain || item.chain === chain) && (!query || matchesAddress(item.wallet) || matchesAddress(item.token) ||
        item.chain.includes(lower) || item.symbol.toLowerCase().includes(lower) ||
        (item.label || db.labels[item.wallet] || '').toLowerCase().includes(lower)));
    $('mute-count').textContent = (muteScope ? t('This wallet', '当前钱包') : t('All wallets', '全部钱包')) +
      ' · ' + items.length + t(' muted', ' 条屏蔽');
    paged($('mute-list'), items, muteRow);
    if (!items.length) $('mute-list').append(element('p', query || chain
      ? t('No matches', '没有匹配结果') : t('No muted pairs yet.', '暂无单币屏蔽。'), 'wr-empty'));
  }

  function muteFilters() {
    const filter = $('mute-filter'), current = filter.value;
    const chains = unique([current, ...mutedPairs.map(item => item.chain)].filter(Boolean)).sort();
    filter.replaceChildren(new Option(t('All chains', '全部链'), ''), ...chains.map(c => new Option(c.toUpperCase(), c)));
    filter.value = current;
    muteList();
  }

  function loadMutes(value) {
    mutedPairs = (Array.isArray(value) ? value : []).filter(item => record(item) && typeof item.chain === 'string')
      .sort((a, b) => b.at - a.at)
      .map(item => ({
        wallet: address(item.wallet), chain: item.chain.trim().toLowerCase(), token: address(item.token),
        symbol: typeof item.symbol === 'string' ? item.symbol : '', label: typeof item.label === 'string' ? item.label : ''
      })).filter(item => item.wallet && item.chain && item.token);
    if ($('mute-dialog').open) muteFilters();
  }

  function openMutes(scope) {
    muteScope = scope;
    $('mute-form').reset();
    $('mute-wallet').value = scope;
    $('mute-wallet').readOnly = !!scope;
    $('mute-all').hidden = !scope;
    if (scope && !scope.startsWith('0x')) $('mute-chain').value = 'sol';
    $('mute-search').value = $('mute-filter').value = '';
    muteStatus('');
    muteFilters();
    $('mute-dialog').showModal();
  }

  for (const chain of networks) $('mute-networks').append(new Option(chain, chain));
  $('mutes').onclick = () => openMutes('');
  $('wallet-mutes').onclick = () => openMutes(address($('address').value));
  $('mute-close').onclick = () => $('mute-dialog').close();
  $('mute-all').onclick = () => {
    muteScope = '';
    $('mute-wallet').readOnly = false;
    $('mute-all').hidden = true;
    muteList();
  };
  $('mute-search').oninput = $('mute-filter').onchange = muteList;
  $('mute-form').onsubmit = event => {
    event.preventDefault();
    try {
      const addr = wallet($('mute-wallet').value);
      const token = address($('mute-token').value);
      check(token, 'Enter the full token address (CA).', '请输入完整代币合约地址（CA）。');
      const chain = $('mute-chain').value.trim().toLowerCase();
      check(/^[a-z0-9][a-z0-9_-]{0,19}$/.test(chain), 'Enter a chain ID, e.g. bsc or sol.', '请填写链名，例如 bsc 或 sol。');
      const evm = chain !== 'sol' && chain !== 'solana';
      check([addr, token].every(a => a.startsWith('0x') === evm),
        'Wallet and token addresses must match the chain.', '钱包和代币合约地址必须与链匹配。');
      changeMute('add', { wallet: addr, chain, token, symbol: $('mute-symbol').value.trim(),
        label: $('mute-label').value.trim() || db.labels[addr] || '' });
    } catch (error) {
      muteStatus(error.message, true);
    }
  };

  function walletRow(addr, member = false) {
    const row = button('', () => navigate(false, addr), 'wr-item');
    const label = db.labels[addr];
    const text = element('span', '');
    text.append(element('b', label || short(addr)));
    if (label && !member) text.append(element('small', short(addr)));
    row.title = (label ? label + '\n' : '') + addr;
    const group = inherited.get(addr);
    const own = db.personal[addr];
    const tag = own ? t('Personal', '个人') : group === undefined ? '—' : '#' + (group + 1);
    row.append(text, element('small', member ? (label ? short(addr) : '→') : tag, own ? 'wr-own' : ''));
    if (group !== undefined) row.title += '\n' + groupTitle(group);
    if (!member) row.setAttribute('aria-pressed', String(selected === addr));
    return row;
  }

  function groupRow(i) {
    const group = db.groups[i];
    const row = button('', () => navigate(true, i), 'wr-item');
    const text = element('span', '');
    text.append(element('b', groupTitle(i)), element('small',
      (group.native ? 'GMGN' : t('Local', '本地')) + ' · ' + group.members.length + t(' wallets', ' 个钱包')));
    const tag = !group.rule ? t('Skipped', '未配置') : group.rule.mask ? t('Rule', '已配置') : t('Block', '屏蔽');
    row.append(text, element('small', tag, group.rule ? 'wr-own' : ''));
    row.title = group.name;
    row.setAttribute('aria-pressed', String(selected === i));
    return row;
  }

  function directory() {
    $('wallets').setAttribute('aria-pressed', String(!groupView));
    $('groups').setAttribute('aria-pressed', String(groupView));
    $('wallet-count').textContent = addresses.size;
    $('group-count').textContent = db.groups.length;
    $('filter').hidden = groupView;
    const query = $('search').value.trim();
    const lower = query.toLowerCase();
    const full = address(query);
    const items = groupView
      ? db.groups.map((_, i) => i).filter(i => db.groups[i].name.toLowerCase().includes(lower))
      : [...addresses].filter(addr => (!$('only').checked || db.personal[addr]) &&
          (!query || addr.includes(addr.startsWith('0x') ? lower : query) || db.labels[addr]?.toLowerCase().includes(lower)));
    const hint = groupView ? t('Find group', '搜索分组') : t('Label or full address', '备注或完整地址');
    $('search').placeholder = hint;
    $('search').setAttribute('aria-label', hint);
    $('new').textContent = !groupView && full ? t('Open →', '打开 →') : t('+ New', '+ 新建');
    $('matches').textContent = items.length + (groupView ? t(' groups · in priority order', ' 个分组 · 按优先级') : t(' wallets', ' 个钱包'));
    const host = $('list');
    paged(host, items, groupView ? groupRow : addr => walletRow(addr));
    if (!items.length) {
      host.append(element('p', query ? t('No matches', '没有匹配结果') : groupView
        ? t('Create a local group or import GMGN.', '新建本地分组或导入 GMGN。')
        : t('Paste an address above or import a GMGN snapshot.', '在上方粘贴地址，或导入 GMGN 快照。'), 'wr-empty'));
    }
  }

  function memberData() {
    const members = new Set();
    let badLine = 0;
    $('members').value.split(/\r?\n/).forEach((line, i) => {
      if (!line.trim()) return;
      const addr = address(line);
      if (addr) members.add(addr);
      else if (!badLine) badLine = i + 1;
    });
    return { members: [...members], badLine };
  }

  function memberList() {
    const { members, badLine } = memberData();
    $('member-count').textContent = t('Members', '成员') + ' · ' + members.length +
      (badLine ? t(' · Invalid address on line ', ' · 地址无效，行号：') + badLine : t(' · Click a wallet to edit', ' · 点击钱包进入个人规则'));
    $('member-count').classList.toggle('wr-error', !!badLine);
    paged($('member-list'), members, addr => walletRow(addr, true));
  }

  function fallback() {
    return groupView ? undefined : inherited.get(address($('address').value));
  }

  function source() {
    const i = fallback();
    const base = i === undefined ? t('No filter', '不过滤') : groupTitle(i);
    $('source').textContent = groupView
      ? (explicit ? t('Group rule', '分组规则') : t('No rule · skipped', '未配置 · 匹配时跳过'))
      : (explicit ? t('Personal override', '个人规则优先') : t('Inherited: ', '当前继承：') + base);
    if (!mask) $('source').textContent += t(' · All actions blocked', ' · 屏蔽所有动作');
    $('source').classList.toggle('wr-error', !mask);
    $('inherit').textContent = explicit
      ? (groupView ? t('Applies in priority order unless a personal rule exists.', '按分组顺序匹配，个人规则优先。') : t('Without this rule: ', '清除后：') + base)
      : t('Editing the settings below creates a rule.', '修改下方设置即创建规则。');
    $('mode').textContent = groupView
      ? (explicit ? t('Remove rule', '取消配置') : t('Set rule', '配置规则'))
      : (explicit ? t('Clear & inherit', '清除并继承') : t('Override', '个人覆盖'));
    $('mode').classList.toggle('wr-danger', explicit);
    $('existing').hidden = !!selected || !addresses.has(address($('address').value));
    $('wallet-mutes').hidden = groupView || !address($('address').value);
  }

  function paintMask(next) {
    mask = next;
    for (const node of $('actions').children) node.setAttribute('aria-pressed', String(!!(mask & Number(node.dataset.bit))));
    for (const node of $('presets').children) node.setAttribute('aria-pressed', String(mask === Number(node.dataset.mask)));
  }

  function pressed(node) {
    return node.getAttribute('aria-pressed') === 'true';
  }

  function chainState() {
    $('all').setAttribute('aria-pressed', String(![...$('chains').children].some(pressed) && !$('extra').value.trim()));
  }

  function fillRule(value) {
    const r = value || db.groups[fallback()]?.rule || blank;
    paintMask(r.mask);
    for (const key of numbers) $(key).value = r[key];
    for (const node of $('chains').children) node.setAttribute('aria-pressed', String(r.chains.includes(node.dataset.chain)));
    $('extra').value = r.chains.filter(c => !networks.includes(c)).join(', ');
    chainState();
    $('pin').checked = r.pin;
    $('color').value = r.color;
    $('picker').value = r.color || '#61cf91';
    $('sound').value = r.sound;
  }

  function readRule() {
    if (!explicit) return null;
    const chains = [...$('chains').children].filter(pressed).map(node => node.dataset.chain);
    chains.push(...$('extra').value.trim().toLowerCase().split(/[\s,，]+/).filter(Boolean));
    const values = {};
    for (const key of numbers) {
      const input = $(key);
      values[key] = input.value === '' && !input.validity.badInput ? 0 : input.valueAsNumber;
    }
    return rule({ mask, ...values, chains, color: $('color').value.trim(), sound: $('sound').value, pin: $('pin').checked });
  }

  function heading() {
    const group = db.groups[selected];
    $('heading').textContent = groupView
      ? (group ? t('Group ', '分组 ') + '#' + (selected + 1) : t('New group', '新建分组'))
      : (selected ? db.labels[selected] || short(selected) : t('New wallet', '新建钱包'));
    $('order').hidden = !groupView || !group;
    $('up').disabled = stale || selected === 0;
    $('down').disabled = stale || selected === db.groups.length - 1;
    $('native').hidden = !groupView || !group?.native;
    if (groupView) memberList();
    source();
  }

  function select(groups, key) {
    if (groupView !== groups) {
      $('search').value = '';
      $('only').checked = false;
    }
    groupView = groups;
    selected = key;
    const group = groups && db.groups[key];
    const current = groups ? group?.rule : db.personal[key];
    explicit = !!current;
    dirty = false;
    $('group').hidden = !groups;
    $('wallet').hidden = groups;
    $('name').value = group?.name || '';
    $('members').value = group ? group.members.join('\n') : '';
    $('address').value = groups ? '' : key;
    $('address').readOnly = !groups && !!key;
    $('label').value = groups ? '' : db.labels[key] || '';
    fillRule(current);
    heading();
    directory();
    $('editor').scrollTop = 0;
    status(t('Saved locally', '本地存储') + ' · r' + db.rev);
  }

  function navigate(groups, key) {
    if (!canLeave()) return;
    select(groups, key);
    if (groups && key === -1) $('name').focus();
    if (!groups && key === '') $('address').focus();
  }

  function edit(changedRule = false) {
    if (changedRule) explicit = true;
    dirty = true;
    source();
    status(t('Unsaved changes', '有未保存的修改'));
  }

  function language() {
    document.documentElement.lang = zh ? 'zh-CN' : 'en';
    document.title = t('Wallet rules', '钱包规则') + ' · better gmgn';
    for (const [node, en] of translations) node.textContent = zh ? node.dataset.zh : en;
    $('lang').textContent = zh ? 'English' : '中文';
    $('lang').lang = zh ? 'en' : 'zh-CN';
    $('preset').setAttribute('aria-label', t('Rule presets', '整条规则预设'));
    $('picker').setAttribute('aria-label', t('Pick a color', '选取颜色'));
    $('extra').placeholder = t('More chain IDs, comma-separated · 20 characters each, 32 networks total', '其他链名，逗号分隔 · 每个最多 20 位，共限 32 条链');
    $('members').placeholder = t('One full address per line', '每行一个完整地址');
    $('mute-search').placeholder = t('Search nickname, wallet, token, chain or CA', '搜索昵称、钱包、币名、链或 CA');
    $('mute-filter').setAttribute('aria-label', t('Filter by chain', '按链筛选'));
    for (const id of ['extra', 'members', 'mute-search']) $(id).setAttribute('aria-label', $(id).placeholder);
    master();
  }

  function save(event) {
    event.preventDefault();
    try {
      const value = readRule();
      if (groupView) {
        const group = db.groups[selected];
        const title = name($('name').value);
        const { members, badLine } = memberData();
        check(!badLine, 'Invalid address on line ' + badLine, '地址无效，行号：' + badLine);
        const groups = db.groups.slice();
        const i = group ? selected : groups.length;
        if (group?.rule && !value && !confirm(t('Remove the rule but keep this group?', '清除规则，但保留分组和成员？'))) return;
        groups[i] = { name: title, members, native: !!group?.native, rule: value };
        commit({ ...db, groups }, () => select(true, i));
      } else {
        const addr = wallet($('address').value);
        check(selected === addr || !addresses.has(addr), 'Open the existing wallet first.', '请先打开已收录的钱包。');
        const labels = { ...db.labels, [addr]: name($('label').value, true) };
        const personal = { ...db.personal };
        if (value) personal[addr] = value;
        else {
          if (personal[addr] && !confirm(t('Clear the personal rule and return to inheritance?', '清除个人规则并恢复继承？'))) return;
          delete personal[addr];
        }
        commit({ ...db, labels, personal }, () => select(false, addr));
      }
    } catch (error) {
      status(error.message, true);
    }
  }

  function requireSaved() {
    if (dirty) status(t('Save or discard the current draft first.', '请先保存或撤销当前修改。'), true);
    return !dirty && !stale && !pending;
  }

  function move(by) {
    const i = selected + by;
    if (!requireSaved() || !db.groups[i]) return;
    const groups = db.groups.slice();
    [groups[i], groups[selected]] = [groups[selected], groups[i]];
    commit({ ...db, groups }, () => select(true, i));
  }

  function removeGroup() {
    const group = db.groups[selected];
    if (!requireSaved() || !group) return;
    if (!confirm(t('Delete this group and its rule? Personal rules stay.', '删除此分组及其规则？个人规则不受影响。') + '\n' + group.name)) return;
    const groups = db.groups.filter((_, i) => i !== selected);
    commit({ ...db, groups }, () => select(true, Math.min(selected, groups.length - 1)));
  }

  // Only replace GMGN membership. A local group with the same name is a separate group.
  function snapshot(rows) {
    check(Array.isArray(rows) && rows.length, 'Expected a non-empty GMGN export array.', '请导入非空的 GMGN 导出数组。');
    const labels = { ...db.labels };
    const native = new Map();
    const imported = new Set();
    let changedLabels = 0;
    for (const [i, row] of rows.entries()) {
      const addr = address(row?.address);
      const memberships = row?.groups === undefined ? [] : row.groups;
      check(addr && typeof row.name === 'string' && Array.isArray(memberships),
        'Invalid GMGN row: ' + (i + 1), 'GMGN 数据无效，行号：' + (i + 1));
      const label = name(row.name, true);
      if (label && labels[addr] && labels[addr] !== label) changedLabels++;
      labels[addr] = label || labels[addr] || '';
      imported.add(addr);
      for (const group of memberships) {
        const title = name(group);
        if (!native.has(title)) native.set(title, new Set());
        native.get(title).add(addr);
      }
    }
    const groups = [];
    let removed = 0, removedRules = 0;
    for (const group of db.groups) {
      if (!group.native) groups.push(group);
      else if (native.has(group.name)) {
        groups.push({ ...group, members: [...native.get(group.name)] });
        native.delete(group.name);
      } else {
        removed++;
        if (group.rule) removedRules++;
      }
    }
    for (const [title, members] of native) groups.push({ name: title, native: true, members: [...members], rule: null });
    const summary = t(
      'Replace the GMGN snapshot? ' + imported.size + ' wallets; ' + changedLabels + ' labels overwritten. Remove ' + removed + ' absent GMGN groups (' + removedRules + ' rules).',
      '替换 GMGN 快照？导入 ' + imported.size + ' 个钱包，覆盖 ' + changedLabels + ' 个备注，删除快照中已不存在的 ' + removed + ' 个 GMGN 分组（含 ' + removedRules + ' 条规则）。');
    return { next: { ...db, groups, labels }, summary };
  }

  function backup() {
    if (dirty && !confirm(t('Back up saved rules only? Unsaved changes are excluded.', '只备份已保存的规则，不包含当前草稿，继续？'))) return;
    const link = document.createElement('a');
    const blob = new Blob([JSON.stringify(db, null, 2)], { type: 'application/json' });
    link.href = URL.createObjectURL(blob);
    link.download = 'wallet-rules-r' + db.rev + '-' + new Date().toISOString().slice(0, 10) + '.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }

  function transfer(restore) {
    if (!requireSaved()) return;
    const title = restore ? t('Restore JSON backup', '恢复 JSON 备份') : t('Import GMGN snapshot', '导入 GMGN 快照');
    $('transfer-title').textContent = title;
    $('transfer-help').textContent = restore
      ? t('Replaces all wallet rules, labels, groups and the master switch. Back up first.', '将覆盖钱包规则、备注、分组和总开关，建议先备份。')
      : t('Updates labels and replaces GMGN groups. Same-name GMGN rules, local groups and personal rules stay.', '更新备注并替换 GMGN 分组。保留同名 GMGN 规则、本地组及个人规则。');
    $('file').value = '';
    $('file').setAttribute('aria-label', title);
    $('json').value = '';
    $('json').placeholder = restore ? t('Paste backup JSON here', '在此粘贴备份 JSON') : '[{"address":"…","name":"…","groups":["…"]}]';
    $('json').setAttribute('aria-label', t('Paste JSON', '粘贴 JSON'));
    $('preview').textContent = t('Choose a local file or paste JSON.', '选择本地文件，或粘贴 JSON。');
    $('apply').disabled = false;
    $('apply').textContent = t('Review →', '核对 →');
    $('apply').onclick = () => {
      try {
        const parsed = JSON.parse($('json').value.trim());
        let next, summary;
        if (restore) {
          next = config(parsed);
          const count = Object.keys(next.personal).length;
          summary = t('Overwrite all wallet rules with this backup? ' + next.groups.length + ' groups, ' + count + ' personal rules.',
            '用备份覆盖全部钱包规则？含 ' + next.groups.length + ' 个分组、' + count + ' 条个人规则。');
        } else {
          ({ next, summary } = snapshot(parsed));
        }
        $('preview').textContent = summary;
        if (!confirm(summary + '\n' + $('transfer-help').textContent)) return;
        $('transfer').close();
        commit(next, () => {
          $('search').value = '';
          $('only').checked = false;
          select(true, db.groups.length ? 0 : -1);
        });
      } catch (error) {
        $('preview').textContent = error instanceof SyntaxError ? t('Invalid JSON.', 'JSON 格式错误。') : error.message;
      }
    };
    $('transfer').showModal();
  }

  $('file').addEventListener('change', async () => {
    const file = $('file').files[0];
    if (!file) return;
    $('apply').disabled = true;
    $('json').value = '';
    try {
      check(file.size <= 20 * 1024 * 1024, 'File exceeds 20 MB.', '文件超过 20 MB。');
      const text = await file.text();
      if ($('file').files[0] === file) {
        $('json').value = text;
        $('preview').textContent = file.name;
      }
    } catch (err) {
      if ($('file').files[0] === file) $('preview').textContent = err.message;
    } finally {
      if ($('file').files[0] === file) $('apply').disabled = false;
    }
  });
  $('json').addEventListener('input', () => {
    $('file').value = '';
    $('apply').disabled = false;
    $('preview').textContent = '';
  });
  $('cancel').onclick = () => $('transfer').close();
  $('import').onclick = () => transfer(false);
  $('restore').onclick = () => transfer(true);
  $('export').onclick = backup;
  $('reload').onclick = () => {
    if (!canLeave()) return;
    dirty = false;
    location.reload();
  };
  $('lang').onclick = async () => {
    $('lang').disabled = true;
    try {
      await storage.set({ [LANG]: zh ? 'en' : 'zh' });
      zh = !zh;
      language();
      directory();
      heading();
      if (stale) conflict();
      status(dirty ? t('Unsaved changes', '有未保存的修改') : 'r' + db.rev);
    } catch (err) {
      status(err.message, true);
    } finally {
      $('lang').disabled = false;
    }
  };
  $('enabled').onchange = () => commit({ ...db, enabled: $('enabled').checked });
  $('up').onclick = () => move(-1);
  $('down').onclick = () => move(1);
  $('delete').onclick = removeGroup;
  $('wallets').onclick = () => { if (groupView) navigate(false, addresses.values().next().value || ''); };
  $('groups').onclick = () => { if (!groupView) navigate(true, db.groups.length ? 0 : -1); };
  $('search').oninput = directory;
  $('only').onchange = directory;
  $('new').onclick = () => {
    const query = $('search').value.trim();
    if (!canLeave()) return;
    $('search').value = '';
    $('only').checked = false;
    select(groupView, groupView ? -1 : address(query));
    if (groupView) {
      $('name').value = query;
      $('name').focus();
      if (query) edit();
    } else if (!selected) {
      $('address').focus();
    }
  };
  $('search').addEventListener('keydown', event => {
    if (event.key !== 'Enter' || event.isComposing) return;
    const first = $('list').querySelector('button');
    if (!groupView && address($('search').value)) $('new').click();
    else if (first) first.click();
    else $('new').click();
  });
  $('existing').onclick = () => navigate(false, address($('address').value));
  $('form').addEventListener('submit', save);
  $('form').addEventListener('input', event => {
    const input = event.target;
    if (input === $('preset')) return;
    if (input === $('members')) memberList();
    if (input === $('address') && !explicit) fillRule();
    if (input === $('picker')) $('color').value = input.value;
    if (input === $('color') && /^#[a-f0-9]{6}$/i.test(input.value)) $('picker').value = input.value;
    if (input === $('extra')) chainState();
    edit(!!input.closest('section'));
  });
  $('reset').onclick = () => { if (canLeave()) select(groupView, selected); };
  $('preset').onchange = () => {
    const presets = {
      pass: {}, early: { mask: 1, age: 30 }, large: { mask: 3, min: 1000 },
      exit: { mask: 12, min: 5000, pin: true }, block: { mask: 0 }
    };
    const preset = presets[$('preset').value];
    $('preset').value = '';
    if (!preset || !confirm(t('Replace all filters and alerts in this draft? Save to apply.',
      '替换草稿中的所有过滤条件和提醒设置？点击保存后才生效。'))) return;
    fillRule({ ...blank, ...preset });
    edit(true);
  };
  $('mode').onclick = () => {
    explicit = !explicit;
    if (!explicit) fillRule();
    edit();
  };
  for (const node of $('actions').children) node.onclick = () => {
    paintMask(mask ^ Number(node.dataset.bit));
    edit(true);
  };
  for (const node of $('presets').children) node.onclick = () => {
    paintMask(Number(node.dataset.mask));
    edit(true);
  };
  for (const chain of networks) {
    const node = button(chain.toUpperCase(), () => {
      node.setAttribute('aria-pressed', String(!pressed(node)));
      chainState();
      edit(true);
    });
    node.dataset.chain = chain;
    $('chains').append(node);
  }
  $('all').onclick = () => {
    for (const node of $('chains').children) node.setAttribute('aria-pressed', 'false');
    $('extra').value = '';
    chainState();
    edit(true);
  };
  $('unset').onclick = () => {
    $('color').value = '';
    $('picker').value = '#61cf91';
    edit(true);
  };
  window.addEventListener('beforeunload', event => {
    if (dirty || pending) {
      event.preventDefault();
      event.returnValue = true;
    }
  });

  shell.inert = true;
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[MUTES]) loadMutes(changes[MUTES].newValue);
  });
  try {
    const stored = await storage.get([KEY, LANG, MUTES]);
    if (!mutedPairs) loadMutes(stored[MUTES]); // A change during the initial read wins.
    zh = stored[LANG] === 'zh';
    db = stored[KEY] === undefined ? empty : config(stored[KEY]);
    language();
    indexWallets();
    const direct = address(params.get('wallet'));
    select(false, params.has('wallet') ? direct : addresses.values().next().value || '');
    if (!direct && params.has('wallet')) status(t('Invalid wallet link.', '钱包链接中的地址无效。'), true);
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local' || !changes[KEY]) return;
      try {
        const updated = config(changes[KEY].newValue);
        if (same(updated, db) || same(updated, pending)) return;
      } catch { /* Invalidated or removed: never overwrite it. */ }
      conflict();
    });
  } catch (error) {
    conflict();
    $('conflict-text').textContent = t('Cannot load rules. No data changed. ', '无法载入规则，未更改任何数据。') + error.message;
    $('export').disabled = true;
    $('lang').disabled = true;
    document.querySelector('.wr-workspace').inert = true;
  } finally {
    shell.inert = false;
  }
}
