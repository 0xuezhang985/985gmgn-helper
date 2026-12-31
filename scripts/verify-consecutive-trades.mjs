// node scripts/verify-consecutive-trades.mjs — 仅执行本地回收器，数据均为合成交易。
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';

const ctx = vm.createContext({ Event });
vm.runInContext(readFileSync(new URL('../tracking-recycler.js', import.meta.url), 'utf8'), ctx);
const { create } = ctx.GdhTrackingRecycler;
const now = 1_800_000_000_000;
const maker = '0x' + 'Ab'.repeat(20), ca = '0x' + 'Cd'.repeat(20);
const row = (id, ago, patch) => ({
  id, maker, chain: 'bsc', base_address: ca, side: 'buy', timestamp: (now - ago) / 1000,
  transaction_hash: 'tx-' + id, amount_usd: '10', is_open_or_close: 0, ...patch,
});
const ids = rows => Array.from(rows, r => r.id ?? r.key);
function enabled(config, lookup) {
  const api = create(lookup);
  api.setConfig({ mergeTrades: true, ...config });
  return api;
}

test('默认关闭，只接受布尔 true；开关切换不污染原生数组、金额和明细', () => {
  const api = create();
  const data = Object.freeze([
    Object.freeze(row(1, 0, { amount_usd: '12.5', cost_usd: 999 })),
    Object.freeze(row(2, 1000, { amount_usd: null, cost_usd: '3.25', is_open_or_close: 1 })),
  ]);
  assert.equal(api.project(data), data);
  for (const mergeTrades of [false, 'true', 1, undefined]) {
    api.setConfig({ mergeTrades });
    assert.equal(api.project(data), data);
  }
  api.setConfig({ mergeTrades: true });
  const result = api.project(data);
  assert.equal(api.project(data), result);
  assert.equal(result.length, 1);
  assert.notEqual(result[0], data[0]);
  assert.deepEqual(structuredClone(result[0]), { ...data[0], __gdhBurst: {
    count: 2, usd: 15.75, items: [
      { ts: now, usd: 12.5, action: 'add' },
      { ts: now - 1000, usd: 3.25, action: 'open' },
    ],
  } });
  api.setConfig({});
  assert.equal(api.project(data), data);
  assert.ok(data.every(r => !('__gdhBurst' in r)));
});

test('同秒多笔不丢失，秒/毫秒混用；60 秒含边界，不滑动延长，不跨乱序', () => {
  const api = enabled();
  const data = [row(1, 0), row(2, 0), row(3, 30000), row(4, 60000, { timestamp: now - 60000 }),
    row(5, 60001), row(6, 61000), row(7, 60500)];
  const result = api.project(data);
  assert.deepEqual(ids(result), [1, 5, 7]);
  assert.deepEqual(Array.from(result, r => r.__gdhBurst?.count), [4, 2, undefined]);
  assert.deepEqual(Array.from(result[0].__gdhBurst.items, i => i.ts), [now, now, now - 30000, now - 60000]);
  assert.equal(result[2], data[6]);
});

test('EVM 地址忽略大小写，兼容备用字段；不同钱包、链、币、方向或空行均断开', () => {
  const api = enabled();
  const fallback = row(2, 1, { maker: null, maker_info: { address: maker.toLowerCase() },
    base_address: null, base_token: { address: ca.toLowerCase() }, token_address: maker });
  const third = row(3, 2, { maker: null, maker_info_address: maker, base_address: null, token_address: ca });
  assert.equal(api.project([row(1, 0), fallback, third])[0].__gdhBurst.count, 3);
  for (const patch of [{ maker: ca }, { chain: 'base' }, { base_address: maker }, { side: 'sell' },
    { side: 'transfer' }, { maker: '' }, { base_address: '' }, { chain: '' }, { timestamp: 0 },
    { timestamp: Infinity }, { __gdhFeed: true }, { __gdhEmpty: true }]) {
    const data = [row(1, 0), row(2, 1000, patch), row(3, 2000)];
    assert.equal(api.project(data), data, JSON.stringify(patch));
  }
  for (const empty of [null, undefined, {}]) {
    const data = [row(1, 0), empty, row(2, 1000)];
    assert.equal(api.project(data), data);
  }
  const sparse = [row(1, 0), , row(3, 1000)];
  assert.equal(api.project(sparse), sparse);
  sparse[1] = row(2, 500);
  assert.equal(api.project(sparse)[0].__gdhBurst.count, 3);
});

test('Sol 的钱包和 CA 均区分大小写', () => {
  const api = enabled();
  const sol = { chain: 'sol', maker: 'A'.repeat(32), base_address: 'Z'.repeat(44) };
  const data = [row(1, 0, sol), row(2, 0, sol), row(3, 0, { ...sol, maker: sol.maker.toLowerCase() }),
    row(4, 0, sol), row(5, 0, { ...sol, base_address: sol.base_address.toLowerCase() })];
  assert.deepEqual(ids(api.project(data)), [1, 3, 4, 5]);
});

test('金额只用有限正数，优先 amount_usd 再用 cost_usd；不可用不合并', () => {
  const api = enabled();
  for (const amount_usd of [0, -1, '', null, undefined, 'bad', 'Infinity', NaN, Infinity, true, [5]]) {
    const data = [row(1, 0), row(2, 1, { amount_usd }), row(3, 2)];
    assert.equal(api.project(data), data, String(amount_usd));
  }
  const data = [row(1, 0), row(2, 1, { amount_usd: 0, cost_usd: 4 })];
  assert.equal(api.project(data)[0].__gdhBurst.usd, 14);
  data[1].cost_usd = '6';
  assert.equal(api.project(data)[0].__gdhBurst.usd, 16);
  for (const r of data) r.amount_usd = Number.MAX_VALUE;
  assert.equal(api.project(data), data);
});

test('先去重再混排：重复 feed 不断开，真实 feed 隔开两组，原位改哈希立即重算', () => {
  const data = [row(1, 0), row(2, 1000), row(3, 2000), row(4, 3000)];
  const api = enabled({ feeds: [
    { key: 'dup', type: 'buy', ts: now - 500, tx: 'tx-2' },
    { key: 'feed', type: 'buy', ts: now - 1500, tx: 'other', chain: 'bsc', addr: ca, pumpWallet: maker },
  ] });
  const result = api.project(data);
  assert.deepEqual(ids(result), [1, 'feed', 3]);
  assert.deepEqual(Array.from(result, r => r.__gdhBurst?.usd), [20, undefined, 20]);
  data[1].transaction_hash = 'new';
  assert.deepEqual(ids(api.project(data)), [1, 'dup', 2, 'feed', 3]);
});

test('全局及分链屏蔽同时过滤原生和所有类型 feed，关闭合并也生效', () => {
  const feeds = ['bsc', 'eth', 'sol', 'sol'].map((chain, i) => ({
    chain, key: 'f' + i, ts: now - i, addr: [ca, ca, 'Mint', 'mint'][i], type: i ? 'buy' : 'thesis',
  }));
  const data = [row(1, 0), row(2, 1000, { chain: 'eth' })];
  const api = enabled({ feeds, blocked: ['bsc|' + ca.toLowerCase(), 'sol|Mint'] });
  assert.deepEqual(ids(api.project(data)), ['f1', 'f3', 2]);
  api.setConfig({ feeds, blocked: ['|' + ca.toLowerCase(), '|mint'] });
  assert.deepEqual(ids(api.project(data)), ['f2']);
  assert.deepEqual(ids(api.project([])), ['f2']);
});

test('规则隐藏反向交易仍断开；隐藏行和它的重复 feed 均不计入合并', () => {
  const data = [row(1, 0), row(2, 1000), row(3, 2000, { side: 'sell' }), row(4, 3000), row(5, 4000)];
  const api = enabled({ feeds: [{ key: 'dup', type: 'sell', ts: now - 2000, tx: 'tx-3' }] },
    () => ({ mask: 3 }));
  api.setRules(true);
  const result = api.project(data);
  assert.deepEqual(ids(result), [1, 4]);
  assert.deepEqual(Array.from(result, r => r.__gdhBurst.usd), [20, 20]);
  api.setRules(false);
  assert.deepEqual(ids(api.project(data)), [1, 3, 4]);
});

test('同向小额被过滤不计入合计，原位转为反向即使仍隐藏也断组', () => {
  const api = enabled({}, () => ({ mask: 31, min: 10 }));
  api.setRules(true);
  const data = [row(1, 0), row(2, 1000, { amount_usd: 1 }), row(3, 2000)];
  const result = api.project(data);
  assert.equal(result[0].__gdhBurst.count, 2);
  assert.equal(result[0].__gdhBurst.usd, 20);
  data[1].side = 'sell';
  assert.deepEqual(ids(api.project(data)), [1, 3]);
  data[1].side = 'buy';
  data[1].amount_usd = 12;
  assert.equal(api.project(data)[0].__gdhBurst.usd, 32);
});

test('未启用钱包规则时原位修订动作、时间、金额、身份、显示字段及插入都更新', () => {
  const api = enabled();
  const data = [row(1, 0, { commitment: 'processed' }), row(2, 1000, { is_open_or_close: '1' })];
  const actions = () => Array.from(api.project(data)[0].__gdhBurst.items, i => i.action);
  assert.deepEqual(actions(), ['buy', 'buy']);
  data[0].commitment = 'confirmed';
  data[1].is_open_or_close = 1;
  assert.deepEqual(actions(), ['add', 'open']);
  for (const r of data) r.side = 'sell';
  assert.deepEqual(actions(), ['reduce', 'close']);
  data[0].is_open_or_close = null;
  assert.deepEqual(actions(), ['sell', 'close']);
  data[1].amount_usd = '9';
  assert.equal(api.project(data)[0].__gdhBurst.usd, 19);
  data[0].id = 'updated';
  assert.equal(api.project(data)[0].id, 'updated');
  for (const [key, value] of Object.entries({ maker: ca, base_address: maker, chain: 'eth',
    timestamp: now - 60001, side: 'buy', amount_usd: 0 })) {
    const previous = data[1][key];
    data[1][key] = value;
    assert.equal(api.project(data), data, key);
    data[1][key] = previous;
    assert.equal(api.project(data)[0].__gdhBurst.count, 2);
  }
  data.unshift(row(0, 0));
  assert.deepEqual(ids(api.project(data)), [0, 'updated']);
});

test('scan 索引接收全部原行，显示副本保留最新交易的原生键、金额与事件', () => {
  const api = enabled();
  const data = [row(1, 0), row(2, 1000)];
  const props = { data, itemHeight: 45, 'data-sentry-component': 'TrackerList',
    itemKey: r => r.id, renderItem: r => () => [r.transaction_hash, r.amount_usd] };
  const type = { render: p => ({ props: p }) };
  const element = { dataset: {}, isConnected: true, __reactFiber$fixture: { type, memoizedProps: props },
    __reactProps$fixture: { onScroll() {} }, dispatchEvent() {} };
  let indexed;
  api.scan({ querySelectorAll: () => [element] }, rows => { indexed = rows; });
  const visible = type.render(props).props;
  assert.equal(indexed, data);
  assert.equal(indexed.length, 2);
  assert.equal(visible.data.length, 1);
  assert.equal(visible.itemKey(visible.data[0], 0), 1);
  assert.deepEqual(visible.renderItem(visible.data[0], 0)(), ['tx-1', '10']);
});
