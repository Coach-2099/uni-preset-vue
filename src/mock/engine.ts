import { AccountDataCenter, type UserEvent } from './account'
import { MarketDataCenter } from './market'

/**
 * Mock 引擎：组合行情与账户数据中心，是会话内唯一的数据源。
 * 模块本身不创建定时器，定时调度由 MarketHub 负责。
 */
export class MockEngine {
  readonly market = new MarketDataCenter()
  readonly account: AccountDataCenter
  private eventSink: ((event: UserEvent) => void) | null = null
  private pendingEvents: UserEvent[] = []

  constructor() {
    this.account = new AccountDataCenter(
      (token) => this.market.getTokenPrice(token),
      (event) => this.dispatchUserEvent(event)
    )
  }

  /** 写操作 → 用户事件；hub 尚未绑定时先入有界队列 */
  onUserEvent(callback: (event: UserEvent) => void): void {
    this.eventSink = callback
    if (this.pendingEvents.length > 0) {
      const pending = this.pendingEvents
      this.pendingEvents = []
      pending.forEach((event) => callback(event))
    }
  }

  private dispatchUserEvent(event: UserEvent): void {
    if (this.eventSink) {
      this.eventSink(event)
      return
    }
    this.pendingEvents.push(event)
    while (this.pendingEvents.length > 50) this.pendingEvents.shift()
  }

  /** 每个 tick 只推进一次 symbol 的价格 */
  advance(symbol: string, now = Date.now()): void {
    const ticker = this.market.advance(symbol, now)
    this.account.onTicker(symbol, ticker.close)
  }

  advanceKline(symbol: string, period: string, now = Date.now()): any[] {
    return this.market.advanceKline(symbol, period, now)
  }

  snapshot(): any {
    return {
      market: this.market.snapshot(),
      account: this.account.getSnapshot()
    }
  }
}

let engineInstance: MockEngine | null = null

export function getMockEngine(): MockEngine {
  if (!engineInstance) engineInstance = new MockEngine()
  return engineInstance
}
