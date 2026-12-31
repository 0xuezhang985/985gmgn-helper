// node scripts/verify-wallet-rules.mjs — 只加载本仓库的两个脚本，所有地址和交易均为合成数据。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { types } from 'node:util';
import vm from 'node:vm';

const ctx = vm.createContext({ Event });
for (const file of ['monitor-feed-filters.js', 'tracking-recycler.js']) {
  vm.runInContext(readFileSync(new URL('../' + file, import.meta.url), 'utf8'), ctx, { filename: file });
}
const filters = ctx.GdhMonitorFeedFilters;
const mixed = '0x' + 'aB'.repeat(20), a = mixed.toLowerCase(), b = '0x' + 'cd'.repeat(20);
const ca = '0x' + 'ef'.repeat(20), other = '0x' + '12'.repeat(20);
const sol = 'A' + '2'.repeat(31), sol2 = sol.toLowerCase(), mint = 'Z'.repeat(44);
const at = 1_800_000_000; // 秒，年龄和冷却均按事件时间计算
const rule = patch => ({
  mask: 31, min: 0, max: 0, mcMin: 0, mcMax: 0, age: 0, cool: 0, chains: [],
  color: '', pin: false, sound: '', ...patch,
});
const config = patch => ({ enabled: true, rev: 1, groups: [], personal: {}, labels: {}, ...patch });
const row = (id, patch) => ({
  id, maker: mixed, chain: 'bsc', base_address: ca, side: 'buy', is_open_or_close: 1,
  timestamp: at, amount_usd: 100, ...patch,
});
const ids = rows => Array.from(rows, r => r.id ?? r.key);
function recycler(map) {
  const api = ctx.GdhTrackingRecycler.create(addr => map.get(addr));
  api.setRules(true);
  return api;
}
// 行过滤单测直接注入规则，不伪造 walletRules，也不让缺少编译入口遮住其余失败。
const forA = patch => recycler(new Map([[a, rule(patch)]]));
function compile(raw) {
  const map = filters.walletRules(raw);
  assert.ok(types.isMap(map), 'walletRules 必须返回 Map');
  return map;
}
test('导出 GdhMonitorFeedFilters.walletRules(config)', () => {
  assert.equal(typeof filters.walletRules, 'function');
});
const configTest = test;

configTest('未配置、仅有标签或空分组、关闭总开关均不产生规则', () => {
  for (const raw of [undefined, {}, config(), config({ labels: { [a]: '观察' },
    groups: [{ name: '无规则', members: [a], rule: null }] }),
    config({ enabled: false, personal: { [a]: rule({ mask: 0 }) },
      groups: [{ name: '原生', native: true, members: [b], rule: rule({ mask: 0 }) }] })]) {
    assert.equal(compile(raw).size, 0);
  }
});

configTest('个人整条覆盖；跳过空分组，按配置顺序取首条，不继承后续阈值或提示', () => {
  const personal = rule({ mask: 1, sound: 'beep' });
  const first = rule({ mask: 4, min: 50, max: 200, mcMin: 100, mcMax: 9000, age: 3,
    cool: 15, chains: ['eth'], color: '#ab12ef', pin: true, sound: 'radar' });
  const groups = [
    { name: '空', members: [a, b], rule: null },
    { name: '原生', native: true, members: [mixed, b], rule: first },
    { name: '后置', members: [a, b], rule: rule({ mask: 0 }) },
  ];
  const raw = config({ groups, personal: { [a]: personal }, labels: { [other]: '未配置' } });
  const before = structuredClone(raw);
  const map = compile(raw);
  assert.deepEqual(raw, before);
  assert.deepEqual([...map.keys()].sort(), [a, b]);
  for (const [addr, expected] of [[a, personal], [b, first]]) {
    // 编译结果可省略未启用的提示字段，但不能把分组提示继承到个人规则。
    const actual = { color: '', pin: false, sound: '', ...structuredClone(map.get(addr)) };
    for (const [k, v] of Object.entries(expected)) assert.deepEqual(actual[k], v, k);
  }
  const rows = [row('个人'), row('分组', { maker: b, chain: 'eth', side: 'sell', is_open_or_close: 0 }),
    row('分组不符', { maker: b, chain: 'eth' }), row('无规则', { maker: other })];
  assert.deepEqual(ids(recycler(map).project(rows)), ['个人', '分组', '无规则']);
  const reordered = compile({ ...raw, rev: 2, groups: [...groups].reverse() });
  assert.deepEqual(ids(recycler(reordered).project(rows)), ['个人', '无规则']);
});

configTest('EVM 规范小写，Sol 32/44 位区分大小写，非法地址不能成为规则键', () => {
  const mute = rule({ mask: 0 });
  const invalid = [a.slice(0, -1), a + '0', a.slice(0, -1) + 'g', sol.slice(1), mint + 'z', '0' + sol, 'I' + sol];
  const map = compile(config({
    personal: { [mixed]: mute, [sol]: mute, [sol2]: rule(), ...Object.fromEntries(invalid.map(k => [k, mute])) },
    groups: [{ name: '长地址', members: [mint, ...invalid], rule: mute }],
  }));
  assert.deepEqual([...map.keys()].sort(), [a, sol, sol2, mint].sort());
  const rows = [row('小写', { maker: a }), row('混合'), ...[sol, sol2, mint].map(maker =>
    row(maker, { maker, chain: 'sol', base_address: mint }))];
  assert.deepEqual(ids(recycler(map).project(rows)), [sol2]);
});

test('未命中直通；同一数组在规则重载、停用和重新启用后立即重算', () => {
  const map = new Map(), api = recycler(map);
  const rows = [row('A'), row('B', { maker: b }), row('无钱包', { maker: undefined })];
  assert.equal(api.project(rows), rows);
  map.set(a, rule({ mask: 0 }));
  api.setRules(true);
  assert.deepEqual(ids(api.project(rows)), ['B', '无钱包']);
  api.setRules(false);
  assert.equal(api.project(rows), rows);
  api.setRules(true);
  assert.deepEqual(ids(api.project(rows)), ['B', '无钱包']);
  map.clear();
  api.setRules(true);
  assert.equal(api.project(rows), rows);
});

test('动作掩码 0..31：建仓、加仓、减仓、清仓、其他及组合', () => {
  const rows = [row(1), row(2, { is_open_or_close: 0 }), row(4, { side: 'sell', is_open_or_close: 0 }),
    row(8, { side: 'sell' }), row(16, { side: 'transfer' })];
  for (let mask = 0; mask <= 31; mask++) {
    assert.deepEqual(ids(forA({ mask }).project(rows)), [1, 2, 4, 8, 16].filter(bit => mask & bit), 'mask=' + mask);
  }
});

test('不把 BSC processed 或未知标记猜成建仓/清仓；原位确认、动作变化要刷新', () => {
  const api = forA({ mask: 1 | 8 }), r = row('成交', { commitment: 'processed' }), rows = [r];
  assert.equal(api.project(rows).length, 0);
  r.commitment = 'confirmed';
  assert.equal(api.project(rows).length, 1);
  for (const side of ['buy', 'sell']) {
    r.side = side;
    for (const flag of [0, undefined, null, -1, '1', 1]) {
      r.is_open_or_close = flag;
      assert.equal(api.project(rows).length, Number(flag === 1), side + ':' + JSON.stringify(flag));
    }
  }
});

test('金额上下界含等号，读取数字字符串和备用 cost_usd，金额修订使缓存失效', () => {
  const api = forA({ min: 10, max: 100 });
  const rows = ['9.99', '10', 100, 100.01].map(v => row(v, { amount_usd: v }));
  rows.push(row('备用', { amount_usd: undefined, cost_usd: '9' }), row('主值优先', { cost_usd: 200 }));
  assert.deepEqual(ids(api.project(rows)), ['10', 100, '主值优先']);
  rows[4].cost_usd = '11';
  assert.deepEqual(ids(api.project(rows)), ['10', 100, '备用', '主值优先']);
  rows[2].amount_usd = 101;
  assert.deepEqual(ids(api.project(rows)), ['10', '备用', '主值优先']);
});

test('金额、市值、年龄缺失时仅跳过对应阈值，不能绕过其他已知条件', () => {
  const api = forA({ min: 50, max: 150, mcMin: 1000, mcMax: 5000, age: 1 });
  const rows = [row('全缺', { amount_usd: undefined }), row('空值', { amount_usd: null, cost_usd: '' }),
    row('无市值和年龄'), row('金额不符', { amount_usd: 1 }),
    row('市值不符', { amount_usd: undefined, market_cap: 999 }), row('超龄', { token_create_time: at - 61 })];
  assert.deepEqual(ids(api.project(rows)), ['全缺', '空值', '无市值和年龄']);
  assert.deepEqual(ids(forA({}).project(rows)), ids(rows));
});

test('明确零额与缺失金额分开处理，零值不能掩盖有效市值，识别微秒时间', () => {
  const api = forA({min:1,age:1,mcMin:100});
  const rows = [row('空',{amount_usd:''}),row('零',{amount_usd:'0.00'}),
    row('嵌套',{market_cap:'0',base_token:{market_cap:25}}),
    row('币龄',{base_token:{created_timestamp_us:(at-61)*1e6}})];
  assert.deepEqual(ids(api.project(rows)),['空']);
});

test('市值美元边界、嵌套市值、价格乘供应量及同对象更新', () => {
  const api = forA({ mcMin: 1000, mcMax: 5000 });
  const rows = [row('下界', { market_cap: '1000' }), row('上界', { base_token: { market_cap: 5000 } }),
    row('低', { price_usd: '0.1', base_total_supply: '9990' }),
    row('高', { price_usd: 1, base_token: { total_supply: 5001 } })];
  assert.deepEqual(ids(api.project(rows)), ['下界', '上界']);
  rows[0].market_cap = 999;
  assert.deepEqual(ids(api.project(rows)), ['上界']);
  rows[1].base_token.market_cap = '5001';
  assert.deepEqual(ids(api.project(rows)), []);
  rows[2].price_usd = 0.2;
  assert.deepEqual(ids(api.project(rows)), ['低']);
  rows[3].base_token.total_supply = 5000;
  assert.deepEqual(ids(api.project(rows)), ['低', '高']);
});

test('最长年龄以分钟计，成交秒/毫秒与创建秒/毫秒/微秒可混用，原位补时间重算', () => {
  const api = forA({ age: 2 });
  const rows = [row('边界', { token_create_time: at - 120 }),
    row('毫秒', { base_token: { creation_timestamp: (at - 121) * 1000 } }),
    row('微秒', { timestamp: at * 1000, base_token: { created_timestamp: (at - 121) * 1e6 } })];
  assert.deepEqual(ids(api.project(rows)), ['边界']);
  rows[0].timestamp++;
  assert.deepEqual(ids(api.project(rows)), []);
  rows[1].base_token.creation_timestamp = (at - 30) * 1000;
  assert.deepEqual(ids(api.project(rows)), ['毫秒']);
});

test('chains 为空全部放行，非空仅显示指定链；链不合并到监控频道的 other', () => {
  const chains = ['bsc', 'eth', 'base', 'robinhood', 'arc', 'xlayer', 'hyperevm'];
  const rows = chains.map(chain => row(chain, { chain }));
  assert.deepEqual(ids(forA({}).project(rows)), chains);
  for (const chain of chains) assert.deepEqual(ids(forA({ chains: [chain] }).project(rows)), [chain]);
  const api = forA({ chains: ['arc', 'base'] });
  assert.deepEqual(ids(api.project(rows)), ['base', 'arc']);
  rows[2].chain = 'eth';
  assert.deepEqual(ids(api.project(rows)), ['arc']);
  const solRows = [row('SOL', { maker: sol, chain: 'sol', base_address: mint })];
  for (const chain of ['sol', 'bsc']) {
    const rules = new Map([[sol, rule({ chains: [chain] })]]);
    assert.equal(recycler(rules).project(solRows).length, Number(chain === 'sol'));
  }
});

test('冷却按秒和事件时间；只由通过的成交启动，不滑动延长，保留输入顺序', () => {
  const api = forA({ cool: 10, min: 50 });
  const rows = [row(10, { timestamp: (at + 10) * 1000 }), row(9, { timestamp: at + 9 }),
    row(-1, { timestamp: at - 1, amount_usd: 1 }), row(0), row(19, { timestamp: at + 19 })];
  assert.deepEqual(ids(api.project(rows)), [10, 0]);
  assert.deepEqual(ids(api.project([...rows].reverse())), [0, 10]);
});

test('同钱包、链、CA、动作才冷却；原位改钱包、CA、动作和时间都重算', () => {
  const r = rule({ cool: 10 }), api = recycler(new Map([[a, r], [b, r]]));
  const next = row('下一笔', { timestamp: at + 1, maker: a, base_address: '0x' + 'Ef'.repeat(20) });
  const rows = [row('首笔'), next];
  assert.equal(api.project(rows).length, 1);
  for (const [field, value] of Object.entries({ maker: b, chain: 'eth', base_address: other,
    is_open_or_close: 0, side: 'sell', timestamp: at + 10 })) {
    const old = next[field];
    next[field] = value;
    assert.equal(api.project(rows).length, 2, field);
    next[field] = old;
    assert.equal(api.project(rows).length, 1, field);
  }
});

test('Sol 钱包及 CA 区分大小写；maker_info、base_token 优先于上下文 token_address', () => {
  const r = rule({ cool: 10 }), api = recycler(new Map([[sol, r], [sol2, r]]));
  const base = { chain: 'sol', maker: undefined, base_address: undefined, token_address: mint };
  const rows = [row('首笔', { ...base, maker_info_address: sol }),
    row('重复', { ...base, maker_info: { address: sol }, timestamp: at + 1 }),
    row('不同币', { ...base, maker_info_address: sol, base_token: { address: mint.toLowerCase() }, timestamp: at + 2 })];
  assert.deepEqual(ids(api.project(rows)), ['首笔', '不同币']);
  rows[1].maker_info.address = sol2;
  assert.deepEqual(ids(api.project(rows)), ['首笔', '重复', '不同币']);
  rows[2].base_token.address = mint;
  assert.deepEqual(ids(api.project(rows)), ['首笔', '重复']);
});

test('虚拟列表：过滤在取窗口之前，保留原行、顺序和缓存；替换、插入及占位恢复', () => {
  const api = forA({ mask: 0 });
  const rows = Array.from({ length: 100 }, (_, i) => Object.freeze(row(i, { maker: i % 3 ? mixed : b })));
  const result = api.project(rows);
  assert.equal(result.length, 34);
  assert.equal(api.project(rows), result);
  assert.equal(rows.length, 100);
  for (let i = 0; i < result.length; i++) assert.equal(result[i], rows[i * 3]);
  rows[0] = row('替换', { maker: b });
  assert.equal(api.project(rows)[0], rows[0]);
  rows.unshift(null);
  assert.equal(api.project(rows), rows);
  rows[0] = row('插入', { maker: b });
  assert.deepEqual(ids(api.project(rows).slice(0, 4)), ['插入', '替换', 3, 6]);
});

test('虚拟列表：规则与原生屏蔽、feed 插入和去重共存；禁用仅撤销钱包规则', () => {
  const api = forA({ mask: 0 });
  const rows = [row('隐藏', { transaction_hash: '0xabc' }), row('屏蔽', { maker: b, base_address: other }),
    row('保留', { maker: b, timestamp: at - 2 })];
  api.setConfig({ blocked: ['bsc|' + other], feeds: [
    { key: '重复', type: 'buy', tx: '0xABC', ts: at * 1000, chain: 'bsc', addr: ca },
    { key: '补充', type: 'buy', tx: '0xdef', ts: (at - 1) * 1000 },
  ] });
  assert.deepEqual(ids(api.project(rows)), ['补充', '保留']);
  api.setRules(false);
  assert.deepEqual(ids(api.project(rows)), ['隐藏', '补充', '保留']);
});

test('屏蔽某人的单币：跨钱包、链、CA、动作、规则开关、缓存和撤销', () => {
  const key = [a,'bsc',ca].join('|');
  const api = ctx.GdhTrackingRecycler.create(() => null, id => id === key);
  const rows = [row('建仓'),row('卖出',{side:'sell'}),row('其他人',{maker:b}),
    row('其他链',{chain:'base'}),row('其他币',{base_address:other,token_address:ca})];
  api.setPairMutes(true);
  api.setRules(false);
  assert.deepEqual(ids(api.project(rows)),['其他人','其他链','其他币']);
  rows[0].maker = b;
  assert.deepEqual(ids(api.project(rows)),['建仓','其他人','其他链','其他币']);
  api.setConfig({feeds:[{key:'同笔',type:'buy',pumpWallet:a,chain:'bsc',addr:ca,ts:at*1000+1},
    {key:'别的钱包',pumpWallet:b,chain:'bsc',addr:ca,ts:at*1000+2}]});
  assert.deepEqual(ids(api.project(rows)),['别的钱包','建仓','其他人','其他链','其他币']);
  api.setConfig({feeds:[]});
  api.setPairMutes(false);
  assert.equal(api.project(rows),rows);
});

test('单币屏蔽：Solana 钱包及代币 CA 严格区分大小写', () => {
  const api = ctx.GdhTrackingRecycler.create(() => null, id => id === [sol,'sol',mint].join('|'));
  api.setPairMutes(true);
  const data={maker:sol,chain:'sol',base_address:mint};
  assert.deepEqual(ids(api.project([row('屏蔽',data),row('不同钱包',{...data,maker:sol2}),
    row('不同币',{...data,base_address:mint.toLowerCase()})])),['不同钱包','不同币']);
});

test('虚拟列表：卡片和表格全隐藏只留空槽，关闭规则后恢复；重复扫描不触发滚动', () => {
  // 只模拟 scan 所需的 Fiber 和宿主接口；实际执行生产 wrap 和 project。
  for (const itemHeight of [64.5, 45]) {
    const api = forA({ mask: 0 });
    const props = { data: [row('原生'), row('混合', {side:'transfer'})], itemHeight, renderItem: r => r.id, itemKey: r => r.id,
      emptyText: '无匹配记录', 'data-sentry-component': itemHeight === 45 ? undefined : 'TrackerList' };
    const type = { render: props => ({ props }) };
    let refreshes = 0;
    const element = {
      dataset: {}, isConnected: true, closest: selector => selector.includes('TrackingBody'),
      __reactFiber$fixture: { type, memoizedProps: props }, __reactProps$fixture: { onScroll() {} },
      dispatchEvent(event) { assert.equal(event.type, 'scroll'); refreshes++; },
    };
    const root = { querySelectorAll: () => [element] };
    api.scan(root);
    api.scan(root);
    assert.equal(refreshes, 1);
    const empty = type.render(props).props;
    assert.equal(empty.data.length, 1);
    assert.equal(empty.itemKey(empty.data[0], 0), 'gdh-empty');
    assert.equal(empty.renderItem(empty.data[0], 0).props.children, props.emptyText);
    api.setRules(false);
    api.scan(root);
    assert.equal(refreshes, 2);
    assert.equal(type.render(props).props.data, props.data);
  }
});
