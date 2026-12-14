/**
 * APP-PLUS renderjs K 线数据契约校验（不依赖真机）。
 *
 * 运行：node scripts/verify-kline-data.mjs
 * 覆盖：秒/毫秒时间戳归一化、单根更新查找、跨周期追加、500 根裁剪。
 */
import assert from 'node:assert/strict'
import {
  MAX_CANDLES,
  normalizeCandle,
  normalizeCandles,
  trimCandles,
  findCandleIndex
} from '../src/components/appplusKlinecharts/klineData.mjs'

let passed = 0
const check = (name, fn) => {
  fn()
  passed += 1
  console.log(`PASS ${name}`)
}

check('秒级 time 归一化为毫秒 timestamp', () => {
  const candle = normalizeCandle({
    time: 1796810818,
    open: '100.1',
    high: '101.2',
    low: '99.3',
    close: '100.8',
    volume: '12.5'
  })
  assert.equal(candle.timestamp, 1796810818000)
  assert.equal(typeof candle.timestamp, 'number')
  assert.equal(candle.open, 100.1)
  assert.equal(candle.high, 101.2)
  assert.equal(candle.low, 99.3)
  assert.equal(candle.close, 100.8)
  assert.equal(candle.volume, 12.5)
  assert.equal(candle.time, undefined)
})

check('毫秒 timestamp 原样保留', () => {
  const candle = normalizeCandle({ timestamp: 1796810818000, open: 1, high: 2, low: 0.5, close: 1.5 })
  assert.equal(candle.timestamp, 1796810818000)
  assert.equal(candle.volume, 0)
})

check('非法数据被过滤，不混入 time schema', () => {
  const list = normalizeCandles([
    { time: 1796810818, open: 1, high: 2, low: 0.5, close: 1.5 },
    { time: null, open: 1, high: 2, low: 0.5, close: 1.5 },
    { time: 1796810820, open: 'bad', high: 2, low: 0.5, close: 1.5 },
    null
  ])
  assert.equal(list.length, 1)
  assert.equal(list[0].timestamp, 1796810818000)
  for (const item of list) {
    assert.equal(item.time, undefined)
    assert.equal(typeof item.timestamp, 'number')
  }
})

check('同一根 K 线按 timestamp 命中并更新', () => {
  const history = normalizeCandles([
    { time: 1796810700, open: 100, high: 101, low: 99, close: 100.5, volume: 1 },
    { time: 1796810800, open: 100.5, high: 102, low: 100, close: 101.5, volume: 2 }
  ])
  const update = normalizeCandle({
    time: 1796810800,
    open: 100.5,
    high: 103,
    low: 100,
    close: 102.5,
    volume: 3
  })
  const index = findCandleIndex(history, update.timestamp)
  assert.equal(index, 1)
  history[index] = update
  assert.equal(history[index].timestamp, 1796810800000)
  assert.equal(history[index].close, 102.5)
  assert.equal(history[index].time, undefined)
})

check('跨周期新增使用 timestamp，且早于最后一根被忽略', () => {
  const history = normalizeCandles([
    { time: 1796810700, open: 100, high: 101, low: 99, close: 100.5 },
    { time: 1796810800, open: 100.5, high: 102, low: 100, close: 101.5 }
  ])
  const next = normalizeCandle({ time: 1796810900, open: 101.5, high: 104, low: 101, close: 103 })
  assert.equal(findCandleIndex(history, next.timestamp), -1)
  assert.ok(next.timestamp > history[history.length - 1].timestamp)
  const late = normalizeCandle({ time: 1796810750, open: 1, high: 1, low: 1, close: 1 })
  assert.ok(late.timestamp < history[history.length - 1].timestamp)
})

check('500 根上限裁剪保留最新数据且全部含 timestamp', () => {
  const base = 1796000000
  const raw = Array.from({ length: 620 }, (_, index) => ({
    time: base + index * 300,
    open: 100 + index,
    high: 101 + index,
    low: 99 + index,
    close: 100.5 + index
  }))
  const normalized = trimCandles(normalizeCandles(raw), MAX_CANDLES)
  assert.equal(normalized.length, MAX_CANDLES)
  assert.equal(normalized[0].timestamp, (base + 120 * 300) * 1000)
  assert.equal(normalized[normalized.length - 1].timestamp, (base + 619 * 300) * 1000)
  for (const item of normalized) {
    assert.equal(typeof item.timestamp, 'number')
    assert.equal(item.time, undefined)
  }
})

console.log(`\nRESULT: ${passed} checks PASS`)
