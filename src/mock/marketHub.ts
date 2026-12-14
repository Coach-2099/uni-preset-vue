import {
  getAllSymbolConfigs,
  getSymbolConfig,
  isMetalsOnlySymbol,
  resolveSocketPeriod
} from './config'
import type { MockEngine } from './engine'

export interface MockSocketClient {
  dispatch(event: string, payload: any, type?: string): void
  hasTopic(topic: string): boolean
  hasUser(userId: string): boolean
}

interface ParsedTopic {
  symbol: string
  type: 'ticker' | 'depth' | 'trade' | 'kline'
  interval?: string
}

function parseMarketTopic(topic: string): ParsedTopic | null {
  if (!topic || topic === 'ticker') return null
  const klineIndex = topic.indexOf('-kline-')
  if (klineIndex > 0) {
    return {
      symbol: topic.slice(0, klineIndex),
      type: 'kline',
      interval: topic.slice(klineIndex + '-kline-'.length)
    }
  }
  const match = topic.match(/^(.+)-(ticker|depth|trade)$/)
  if (!match) return null
  return { symbol: match[1], type: match[2] as ParsedTopic['type'] }
}

/**
 * 全局唯一调度器：只有 1 个 1s interval，按订阅主题决定推进/推送哪些数据。
 * 没有行情订阅时停表；用户订阅不单独占用定时器。
 */
export class MarketHub {
  private timer: ReturnType<typeof setInterval> | null = null
  private tickNo = 0
  private topics = new Map<string, number>()
  private clients = new Set<MockSocketClient>()
  private userClients = new Map<string, Set<MockSocketClient>>()

  constructor(private readonly engine: MockEngine) {}

  attach(client: MockSocketClient): void {
    this.clients.add(client)
  }

  detach(client: MockSocketClient): void {
    this.clients.delete(client)
    for (const [userId, set] of this.userClients) {
      set.delete(client)
      if (set.size === 0) this.userClients.delete(userId)
    }
    if (this.topics.size === 0) this.stop()
  }

  addTopic(topic: string): void {
    const count = (this.topics.get(topic) || 0) + 1
    this.topics.set(topic, count)
    if (count === 1) this.start()
  }

  removeTopic(topic: string): void {
    const count = this.topics.get(topic)
    if (!count) return
    if (count > 1) {
      this.topics.set(topic, count - 1)
      return
    }
    this.topics.delete(topic)
    if (this.topics.size === 0) this.stop()
  }

  addUser(userId: string, client: MockSocketClient): void {
    if (!userId) return
    let set = this.userClients.get(userId)
    if (!set) {
      set = new Set()
      this.userClients.set(userId, set)
    }
    set.add(client)
  }

  removeUser(userId: string, client: MockSocketClient): void {
    const set = this.userClients.get(userId)
    if (!set) return
    set.delete(client)
    if (set.size === 0) this.userClients.delete(userId)
  }

  broadcastUser(userId: string, payload: any, type: string): void {
    const set = this.userClients.get(userId)
    if (!set || set.size === 0) return
    Array.from(set).forEach((client) => {
      try {
        client.dispatch(userId, payload, type)
      } catch (error) {
        console.warn('[mock] user event dispatch failed', type)
      }
    })
  }

  start(): void {
    if (this.timer) return
    this.tickNo = 0
    this.timer = setInterval(() => this.tick(), 1000)
  }

  stop(): void {
    if (!this.timer) return
    clearInterval(this.timer)
    this.timer = null
    this.tickNo = 0
  }

  timerCount(): number {
    return this.timer ? 1 : 0
  }

  activeTopics(): string[] {
    return Array.from(this.topics.keys())
  }

  private dispatchMarket(event: string, payload: any): void {
    Array.from(this.clients).forEach((client) => {
      if (!client.hasTopic(event)) return
      try {
        client.dispatch(event, payload)
      } catch (error) {
        console.warn('[mock] market event dispatch failed', event)
      }
    })
  }

  private collectSymbols(): Set<string> {
    const symbols = new Set<string>()
    if (this.topics.has('ticker')) {
      getAllSymbolConfigs().forEach((config) => symbols.add(config.symbol))
    }
    for (const topic of this.topics.keys()) {
      const parsed = parseMarketTopic(topic)
      if (parsed) symbols.add(parsed.symbol)
    }
    return symbols
  }

  private tick(): void {
    const now = Date.now()
    const topics = Array.from(this.topics.keys())
    const symbols = this.collectSymbols()

    // 先统一推进价格，保证同 tick 内所有出口读到同一 close
    symbols.forEach((symbol) => this.engine.advance(symbol, now))

    if (topics.includes('ticker')) {
      getAllSymbolConfigs().forEach((config) => {
        this.dispatchMarket('ticker', this.engine.market.getTicker(config.symbol))
      })
    }

    for (const topic of topics) {
      const parsed = parseMarketTopic(topic)
      if (!parsed) continue
      const { symbol, type, interval } = parsed
      if (type === 'ticker') {
        this.dispatchMarket(topic, this.engine.market.getTicker(symbol))
      } else if (type === 'depth' && this.tickNo % 2 === 0) {
        this.engine.market.refreshDepth(symbol)
        const klineType = isMetalsOnlySymbol(symbol) ? 'METALS' : 'SPOT'
        this.dispatchMarket(topic, this.engine.market.formatDepth(symbol, klineType))
      } else if (type === 'trade' && this.tickNo % 2 === 1) {
        this.dispatchMarket(topic, this.engine.market.generateTrade(symbol, now))
      } else if (type === 'kline') {
        const period = resolveSocketPeriod(interval)
        const events = this.engine.market.advanceKline(symbol, period, now)
        events.forEach((event) => this.dispatchMarket(topic, event))
      }
    }

    this.tickNo += 1
  }

  /** 诊断辅助：当前被订阅的 symbol（去重） */
  activeSymbols(): string[] {
    const symbols = new Set<string>()
    for (const topic of this.topics.keys()) {
      const parsed = parseMarketTopic(topic)
      if (parsed) symbols.add(parsed.symbol)
    }
    return Array.from(symbols)
  }

  symbolConfig(symbol: string) {
    return getSymbolConfig(symbol)
  }
}
