import {
  MOCK_LIMITS,
  PERIOD_MS,
  getCatalog,
  getSymbolConfig,
  isMetalsOnlySymbol,
  resolvePeriod,
  type KlineType,
  type MarketPeriod,
  type SymbolConfig
} from './config'
import { createRng, roundTo, toSafeNumber } from './random'

export interface MockTicker {
  symbol: string
  open: number
  close: number
  high: number
  low: number
  vol: number
  rose: number
  ts: number
  showUnit: number
}

export interface MockKline {
  startTime: number
  open: number
  high: number
  low: number
  close: number
  vol: number
  isFinish: boolean
}

export interface MockTrade {
  ts: number
  price: number
  amount: number
  direction: 'buy' | 'sell'
}

export interface DepthLevel {
  price: number
  amount: number
}

export interface MockDepth {
  bids: DepthLevel[]
  asks: DepthLevel[]
}

interface SymbolState {
  config: SymbolConfig
  open: number
  close: number
  high: number
  low: number
  vol: number
  rose: number
  ts: number
  candles: Map<MarketPeriod, MockKline[]>
  depth: MockDepth | null
  trades: MockTrade[] | null
  rng: () => number
}

function hashSymbol(symbol: string): number {
  let hash = 2166136261
  for (let i = 0; i < symbol.length; i++) {
    hash ^= symbol.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

function cloneTicker(state: SymbolState): MockTicker {
  return {
    symbol: state.config.symbol,
    open: state.open,
    close: state.close,
    high: state.high,
    low: state.low,
    vol: state.vol,
    rose: state.rose,
    ts: state.ts,
    showUnit: state.config.showUnit
  }
}

function cloneKline(kline: MockKline): MockKline {
  return { ...kline }
}

function cloneDepth(depth: MockDepth): MockDepth {
  return {
    bids: depth.bids.map((item) => ({ ...item })),
    asks: depth.asks.map((item) => ({ ...item }))
  }
}

/**
 * 按 symbol 索引的行情数据中心：HTTP 与 WebSocket 共用同一份状态，
 * 因此同一交易对在首页、行情页、K 线、下单面板的价格完全一致。
 */
export class MarketDataCenter {
  private states = new Map<string, SymbolState>()

  private ensureState(symbol: string): SymbolState {
    const existing = this.states.get(symbol)
    if (existing) return existing

    const config = getSymbolConfig(symbol)
    const rng = createRng(hashSymbol(config.symbol))
    const state: SymbolState = {
      config,
      open: config.base,
      close: config.base,
      high: config.base,
      low: config.base,
      vol: config.volBase * 5000,
      rose: 0,
      ts: Date.now(),
      candles: new Map(),
      depth: null,
      trades: null,
      rng
    }
    this.states.set(symbol, state)
    return state
  }

  getTicker(symbol: string): MockTicker {
    return cloneTicker(this.ensureState(symbol))
  }

  getTickers(type?: KlineType | string): MockTicker[] {
    return getCatalog(type).map((config) => this.getTicker(config.symbol))
  }

  /** 每次 tick 只推进一次价格；返回推进后的 ticker */
  advance(symbol: string, now = Date.now()): MockTicker {
    const state = this.ensureState(symbol)
    const { config, rng } = state
    const dir = rng() < 0.5 ? -1 : 1
    const pct = 0.0005 + rng() * 0.0015
    let next = state.close * (1 + dir * pct)
    if (next > state.open * 1.1 || next < state.open * 0.9) {
      next = state.close * (1 - dir * pct)
    }
    next = roundTo(next, config.showUnit)
    if (!(next > 0)) next = roundTo(state.open, config.showUnit)

    state.close = next
    state.high = Math.max(state.high, next)
    state.low = Math.min(state.low, next)
    state.vol = roundTo(state.vol + config.volBase * (0.5 + rng()), config.minTradeDigit)
    state.rose = roundTo(((state.close - state.open) / state.open) * 100, 2)
    state.ts = now
    return cloneTicker(state)
  }

  private generateHistory(
    state: SymbolState,
    period: MarketPeriod,
    now: number
  ): MockKline[] {
    const periodMs = PERIOD_MS[period]
    const { config, rng } = state
    const count = MOCK_LIMITS.candles
    const lastStart = Math.floor(now / periodMs) * periodMs
    const startTime = lastStart - (count - 1) * periodMs
    const list: MockKline[] = []

    let prevClose = state.close * (0.98 + rng() * 0.04)
    for (let i = 0; i < count; i++) {
      const open = prevClose
      const close = open * (1 + (rng() - 0.5) * 0.004)
      const high = Math.max(open, close) * (1 + rng() * 0.0012)
      const low = Math.min(open, close) * (1 - rng() * 0.0012)
      list.push({
        startTime: startTime + i * periodMs,
        open,
        high,
        low,
        close,
        vol: config.volBase * (0.5 + rng()),
        isFinish: i < count - 1
      })
      prevClose = close
    }

    // 与当前 ticker 同源：按比例缩放，使最后一根 close 严格等于 ticker.close
    const last = list[list.length - 1]
    const scale = last.close > 0 ? state.close / last.close : 1
    let previous = 0
    for (let i = 0; i < list.length; i++) {
      const item = list[i]
      const open = i === 0 ? roundTo(item.open * scale, config.showUnit) : previous
      const close =
        i === list.length - 1
          ? roundTo(state.close, config.showUnit)
          : roundTo(item.close * scale, config.showUnit)
      const high = Math.max(open, close, roundTo(item.high * scale, config.showUnit))
      const low = Math.min(open, close, roundTo(item.low * scale, config.showUnit))
      item.open = open
      item.close = close
      item.high = high
      item.low = low
      item.vol = roundTo(item.vol, Math.max(2, config.minTradeDigit))
      item.isFinish = i < list.length - 1
      previous = close
    }
    list[list.length - 1].close = roundTo(state.close, config.showUnit)
    list[list.length - 1].isFinish = false
    return list
  }

  private ensureHistory(
    state: SymbolState,
    period: MarketPeriod,
    now: number
  ): MockKline[] {
    let list = state.candles.get(period)
    if (!list) {
      list = this.generateHistory(state, period, now)
      state.candles.set(period, list)
      return list
    }

    const periodMs = PERIOD_MS[period]
    const bucket = Math.floor(now / periodMs) * periodMs
    let last = list[list.length - 1]
    if (bucket > last.startTime) {
      // 空闲/后台恢复后按当前周期补齐所有缺失桶，时间轴保持连续
      const missing = Math.round((bucket - last.startTime) / periodMs)
      if (missing >= MOCK_LIMITS.candles) {
        // 缺失过多时直接以当前时间重建，避免一次补数超过上限
        list = this.generateHistory(state, period, now)
        state.candles.set(period, list)
        return list
      }

      last.isFinish = true
      const { config, rng } = state
      for (let i = 1; i <= missing; i++) {
        const open = last.close
        const close = open * (1 + (rng() - 0.5) * 0.004)
        const next: MockKline = {
          startTime: last.startTime + periodMs,
          open,
          high: Math.max(open, close),
          low: Math.min(open, close),
          close,
          vol: roundTo(config.volBase * (0.5 + rng()), Math.max(2, config.minTradeDigit)),
          isFinish: true
        }
        next.high = Math.max(next.high, next.close)
        next.low = Math.min(next.low, next.close)
        list.push(next)
        last = next
      }
      // 当前周期是最后一根，由 ticker 覆盖 close，保持未完成状态
      last.isFinish = false
      last.vol = 0
      while (list.length > MOCK_LIMITS.candles) list.shift()
    }
    return list
  }

  private applyTickerToLast(state: SymbolState, list: MockKline[]): void {
    const last = list[list.length - 1]
    if (!last) return
    last.close = roundTo(state.close, state.config.showUnit)
    last.high = Math.max(last.high, last.close)
    last.low = Math.min(last.low, last.close)
    last.isFinish = false
  }

  getKlineHistory(
    symbol: string,
    periodInput?: string,
    now = Date.now()
  ): MockKline[] {
    const state = this.ensureState(symbol)
    const period = resolvePeriod(periodInput)
    const list = this.ensureHistory(state, period, now)
    this.applyTickerToLast(state, list)
    return list.slice(-MOCK_LIMITS.candles).map(cloneKline)
  }

  /** 实时推进 K 线；返回 0~2 条需要推送的 K 线事件 */
  advanceKline(
    symbol: string,
    periodInput: string,
    now = Date.now()
  ): MockKline[] {
    const state = this.ensureState(symbol)
    const period = resolvePeriod(periodInput)
    const list = this.ensureHistory(state, period, now)
    const periodMs = PERIOD_MS[period]
    const bucket = Math.floor(now / periodMs) * periodMs
    const last = list[list.length - 1]
    const price = roundTo(state.close, state.config.showUnit)
    const events: MockKline[] = []

    if (bucket > last.startTime) {
      last.close = price
      last.high = Math.max(last.high, price)
      last.low = Math.min(last.low, price)
      last.isFinish = true
      events.push(cloneKline(last))

      const next: MockKline = {
        startTime: bucket,
        open: last.close,
        high: price,
        low: price,
        close: price,
        vol: 0,
        isFinish: false
      }
      list.push(next)
      while (list.length > MOCK_LIMITS.candles) list.shift()
      events.push(cloneKline(next))
    } else {
      last.close = price
      last.high = Math.max(last.high, price)
      last.low = Math.min(last.low, price)
      last.vol = roundTo(
        last.vol + state.config.volBase * (0.5 + state.rng()),
        Math.max(2, state.config.minTradeDigit)
      )
      last.isFinish = false
      events.push(cloneKline(last))
    }
    return events
  }

  private generateDepth(state: SymbolState): MockDepth {
    const { config, rng } = state
    const close = Math.max(state.close, Math.pow(10, -config.showUnit))
    const step = Math.max(
      Math.pow(10, -config.showUnit),
      close * (0.0002 + rng() * 0.0004)
    )
    const bids: DepthLevel[] = []
    const asks: DepthLevel[] = []
    for (let i = 0; i < MOCK_LIMITS.depth; i++) {
      const amount = roundTo(config.volBase * (0.4 + rng() * 2.6), Math.max(2, config.minTradeDigit))
      const bidPrice = Math.max(
        Math.pow(10, -config.showUnit),
        roundTo(close - step * (i + 1), config.showUnit)
      )
      const askPrice = roundTo(close + step * (i + 1), config.showUnit)
      bids.push({ price: bidPrice, amount })
      asks.push({ price: askPrice, amount: roundTo(amount * (0.6 + rng()), Math.max(2, config.minTradeDigit)) })
    }
    // 买一 < 卖一，不交叉；bids 价格降序，asks 价格升序
    return { bids, asks }
  }

  private ensureDepth(state: SymbolState): MockDepth {
    if (!state.depth) state.depth = this.generateDepth(state)
    return state.depth
  }

  getDepth(symbol: string): MockDepth {
    const state = this.ensureState(symbol)
    return cloneDepth(this.ensureDepth(state))
  }

  refreshDepth(symbol: string): MockDepth {
    const state = this.ensureState(symbol)
    state.depth = this.generateDepth(state)
    return cloneDepth(state.depth)
  }

  private generateTrades(state: SymbolState, now: number): MockTrade[] {
    const { config, rng } = state
    const list: MockTrade[] = []
    for (let i = 0; i < MOCK_LIMITS.trades; i++) {
      const drift = (rng() - 0.5) * 0.0008
      list.push({
        ts: now - i * 1500,
        price: roundTo(Math.max(state.close * (1 + drift), Math.pow(10, -config.showUnit)), config.showUnit),
        amount: roundTo(config.volBase * (0.1 + rng()), Math.max(2, config.minTradeDigit)),
        direction: rng() < 0.5 ? 'buy' : 'sell'
      })
    }
    return list
  }

  private ensureTrades(state: SymbolState, now: number): MockTrade[] {
    if (!state.trades) state.trades = this.generateTrades(state, now)
    return state.trades
  }

  getTrades(symbol: string, now = Date.now()): MockTrade[] {
    const state = this.ensureState(symbol)
    return this.ensureTrades(state, now).map((item) => ({ ...item }))
  }

  generateTrade(symbol: string, now = Date.now()): MockTrade {
    const state = this.ensureState(symbol)
    const list = this.ensureTrades(state, now)
    const { config, rng } = state
    const drift = (rng() - 0.5) * 0.0008
    const trade: MockTrade = {
      ts: now,
      price: roundTo(
        Math.max(state.close * (1 + drift), Math.pow(10, -config.showUnit)),
        config.showUnit
      ),
      amount: roundTo(config.volBase * (0.1 + rng()), Math.max(2, config.minTradeDigit)),
      direction: rng() < 0.5 ? 'buy' : 'sell'
    }
    list.unshift(trade)
    while (list.length > MOCK_LIMITS.trades) list.pop()
    return { ...trade }
  }

  formatDepth(symbol: string, klineType?: string): {
    bids: Array<[number, number]> | Array<{ price: number; volume: number }>
    asks: Array<[number, number]> | Array<{ price: number; volume: number }>
  } {
    const depth = this.getDepth(symbol)
    if (klineType === 'METALS' && isMetalsOnlySymbol(symbol)) {
      return {
        bids: depth.bids.map((item) => ({ price: item.price, volume: item.amount })),
        asks: depth.asks.map((item) => ({ price: item.price, volume: item.amount }))
      }
    }
    return {
      bids: depth.bids.map((item) => [item.price, item.amount]),
      asks: depth.asks.map((item) => [item.price, item.amount])
    }
  }

  /** 资金估值：稳定币按 1，其余按对应 USDT/USD 行情估值 */
  getTokenPrice(token: string): number {
    const upper = (token || '').toUpperCase()
    if (upper === 'USDT' || upper === 'USD') return 1
    const usdtPair = `${upper}/USDT`
    const usdPair = `${upper}/USD`
    if (getSymbolConfig(usdtPair).symbol === usdtPair) return this.getTicker(usdtPair).close
    if (getSymbolConfig(usdPair).symbol === usdPair) return this.getTicker(usdPair).close
    return 1
  }

  snapshot(): {
    symbols: string[]
    kline: Record<string, number>
    depth: Record<string, { bids: number; asks: number }>
    trades: Record<string, number>
    lastTicker: Record<string, { close: number; ts: number }>
  } {
    const kline: Record<string, number> = {}
    const depth: Record<string, { bids: number; asks: number }> = {}
    const trades: Record<string, number> = {}
    const lastTicker: Record<string, { close: number; ts: number }> = {}
    const symbols: string[] = []
    for (const [symbol, state] of this.states) {
      symbols.push(symbol)
      lastTicker[symbol] = { close: state.close, ts: state.ts }
      if (state.depth) depth[symbol] = { bids: state.depth.bids.length, asks: state.depth.asks.length }
      if (state.trades) trades[symbol] = state.trades.length
      state.candles.forEach((list, period) => {
        kline[`${symbol}:${period}`] = list.length
      })
    }
    return { symbols, kline, depth, trades, lastTicker }
  }

  /** 测试/诊断辅助：不参与业务逻辑 */
  getStateSymbols(): string[] {
    return Array.from(this.states.keys())
  }
}

export function safeTradePrice(value: unknown, fallback: number): number {
  const parsed = toSafeNumber(value, fallback)
  return parsed > 0 ? parsed : fallback
}
