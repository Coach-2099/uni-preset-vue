import type { MockEngine } from './engine'
import type { MarketHub } from './marketHub'

export const MOCK_DIAGNOSTICS_KEY = '__MOCK_MARKET__'

/**
 * 只读诊断快照：不包含 token、密码、真实用户信息。
 * 用于浏览器控制台验证价格一致性、数据上限和定时器数量。
 */
export function installMockDiagnostics(
  engine: MockEngine,
  hub: MarketHub,
  unhandled: string[]
): void {
  const getSnapshot = () => {
    const market = engine.market.snapshot()
    return {
      symbols: market.symbols,
      subscriptions: hub.activeTopics(),
      activeSymbols: hub.activeSymbols(),
      timerCount: hub.timerCount(),
      kline: market.kline,
      depth: market.depth,
      trades: market.trades,
      lastTicker: market.lastTicker,
      unhandled: unhandled.slice(),
      account: engine.account.getSnapshot()
    }
  }
  Object.defineProperty(globalThis, MOCK_DIAGNOSTICS_KEY, {
    configurable: true,
    enumerable: false,
    get: getSnapshot
  })
}
