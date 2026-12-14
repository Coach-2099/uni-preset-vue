/**
 * 整站离线 Mock 的集中配置。
 *
 * 该文件在模块导入时无任何副作用（不创建定时器、不生成行情、不访问网络）。
 * 只有 `VITE_USE_MOCK === 'true'` 时才启用 Mock 出口。
 */
export const isMockEnabled = import.meta.env.VITE_USE_MOCK === 'true'

export type KlineType = 'SPOT' | 'FUTURES' | 'METALS'

export type MarketPeriod =
  | 'min_1'
  | 'min_5'
  | 'min_15'
  | 'min_30'
  | 'min_60'
  | 'hour_4'
  | 'day_1'

export interface SymbolConfig {
  /** 全局唯一交易对，例如 BTC/USDT；同 symbol 跨市场共享价格 */
  symbol: string
  /** 该交易对可出现的市场类型 */
  types: KlineType[]
  /** 会话初始参考价 */
  base: number
  /** 展示价格小数位 */
  showUnit: number
  /** 下单价格精度 */
  tradePriceDigit: number
  /** 数量/最小交易单位精度 */
  minTradeDigit: number
  /** 每次 tick 的成交量基数 */
  volBase: number
}

/** 固定上限，所有实时数据都循环复用，不无限增长 */
export const MOCK_LIMITS = {
  candles: 500,
  depth: 20,
  trades: 50,
  spotOrders: 100,
  futuresOrders: 100,
  records: 100
} as const

export const PERIOD_MS: Record<MarketPeriod, number> = {
  min_1: 60_000,
  min_5: 5 * 60_000,
  min_15: 15 * 60_000,
  min_30: 30 * 60_000,
  min_60: 60 * 60_000,
  hour_4: 4 * 60 * 60_000,
  day_1: 24 * 60 * 60_000
}

/** WebSocket 订阅里的 interval -> HTTP K 线 period */
export const SOCKET_TO_PERIOD: Record<string, MarketPeriod> = {
  '1m': 'min_1',
  '5m': 'min_5',
  '15m': 'min_15',
  '30m': 'min_30',
  '1h': 'min_60',
  '4h': 'hour_4',
  '1d': 'day_1'
}

/** 图表 interval（秒） -> HTTP K 线 period */
export const INTERVAL_TO_PERIOD: Record<number, MarketPeriod> = {
  60: 'min_1',
  300: 'min_5',
  900: 'min_15',
  1800: 'min_30',
  3600: 'min_60',
  14400: 'hour_4',
  86400: 'day_1'
}

/** 图表 interval（秒） -> socket interval */
export const INTERVAL_TO_SOCKET: Record<number, string> = {
  60: '1m',
  300: '5m',
  900: '15m',
  1800: '30m',
  3600: '1h',
  14400: '4h',
  86400: '1d'
}

const SPOT_AND_FUTURES: KlineType[] = ['SPOT', 'FUTURES']

function def(
  symbol: string,
  types: KlineType[],
  base: number,
  showUnit: number,
  tradePriceDigit: number,
  minTradeDigit: number,
  volBase: number
): SymbolConfig {
  return { symbol, types, base, showUnit, tradePriceDigit, minTradeDigit, volBase }
}

/** 固定品种目录：现货、合约、贵金属 */
export const SYMBOL_CATALOGS: Record<KlineType, SymbolConfig[]> = {
  SPOT: [
    def('BTC/USDT', SPOT_AND_FUTURES, 68000, 2, 2, 4, 0.8),
    def('ETH/USDT', SPOT_AND_FUTURES, 3520, 2, 2, 4, 6),
    def('BNB/USDT', SPOT_AND_FUTURES, 612, 2, 2, 3, 12),
    def('SOL/USDT', SPOT_AND_FUTURES, 172.5, 3, 3, 2, 40),
    def('XRP/USDT', SPOT_AND_FUTURES, 0.625, 5, 5, 0, 12000),
    def('DOGE/USDT', SPOT_AND_FUTURES, 0.1685, 5, 5, 0, 60000),
    def('ADA/USDT', ['SPOT'], 0.452, 4, 4, 0, 16000),
    def('LINK/USDT', ['SPOT'], 15.62, 3, 3, 2, 300)
  ],
  FUTURES: [
    def('BTC/USDT', SPOT_AND_FUTURES, 68000, 2, 2, 4, 0.8),
    def('ETH/USDT', SPOT_AND_FUTURES, 3520, 2, 2, 4, 6),
    def('BNB/USDT', SPOT_AND_FUTURES, 612, 2, 2, 3, 12),
    def('SOL/USDT', SPOT_AND_FUTURES, 172.5, 3, 3, 2, 40),
    def('XRP/USDT', SPOT_AND_FUTURES, 0.625, 5, 5, 0, 12000),
    def('DOGE/USDT', SPOT_AND_FUTURES, 0.1685, 5, 5, 0, 60000)
  ],
  METALS: [
    def('XAU/USD', ['METALS'], 2350, 2, 2, 2, 5),
    def('XAG/USD', ['METALS'], 30.5, 3, 3, 2, 200),
    def('XPT/USD', ['METALS'], 985, 2, 2, 2, 8),
    def('XPD/USD', ['METALS'], 1040, 2, 2, 2, 6)
  ]
}

export const DEFAULT_SYMBOLS: Record<KlineType, string> = {
  SPOT: 'BTC/USDT',
  FUTURES: 'BTC/USDT',
  METALS: 'XAU/USD'
}

const CONFIG_BY_SYMBOL = new Map<string, SymbolConfig>()
for (const type of Object.keys(SYMBOL_CATALOGS) as KlineType[]) {
  for (const item of SYMBOL_CATALOGS[type]) {
    if (!CONFIG_BY_SYMBOL.has(item.symbol)) CONFIG_BY_SYMBOL.set(item.symbol, item)
  }
}

const FALLBACK_CONFIG: SymbolConfig = def('BTC/USDT', SPOT_AND_FUTURES, 68000, 2, 2, 4, 0.8)

export function getSymbolConfig(symbol?: string): SymbolConfig {
  if (!symbol) return FALLBACK_CONFIG
  return CONFIG_BY_SYMBOL.get(symbol) || FALLBACK_CONFIG
}

export function hasSymbol(symbol?: string): boolean {
  return !!symbol && CONFIG_BY_SYMBOL.has(symbol)
}

export function getCatalog(type?: string): SymbolConfig[] {
  if (type === 'SPOT' || type === 'FUTURES' || type === 'METALS') {
    return SYMBOL_CATALOGS[type]
  }
  return SYMBOL_CATALOGS.SPOT
}

/** 所有品种去重（同 symbol 只保留一份） */
export function getAllSymbolConfigs(): SymbolConfig[] {
  return Array.from(CONFIG_BY_SYMBOL.values())
}

/** 只有贵金属专属品种的深度/成交使用 { price, volume } 对象格式 */
export function isMetalsOnlySymbol(symbol: string): boolean {
  const config = getSymbolConfig(symbol)
  return config.types.length === 1 && config.types[0] === 'METALS'
}

export function resolvePeriod(period?: string): MarketPeriod {
  if (period && period in PERIOD_MS) return period as MarketPeriod
  return 'min_5'
}

export function resolveSocketPeriod(interval?: string): MarketPeriod {
  return SOCKET_TO_PERIOD[interval || '5m'] || 'min_5'
}
