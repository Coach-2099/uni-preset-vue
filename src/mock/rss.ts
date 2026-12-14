import { formatDateTime } from './random'

export type MockRssKind = 'crypto' | 'metals'

interface MockRssItem {
  title: string
  link: string
  pubDate: string
  creator: string
  categories: string[]
  description: string
}

export interface MockRssFeed {
  title: string
  description: string
  link: string
  lastBuildDate: string
  items: MockRssItem[]
}

const CRYPTO_ITEMS = [
  'Bitcoin consolidates as mock markets digest the latest session',
  'Ethereum ecosystem activity remains steady in offline demo',
  'Spot market depth and trades refresh every two seconds',
  'Demo traders review risk controls before simulated orders',
  'Mock exchange update: candles are capped at 500 bars',
  'Offline market recap: liquidity, spread and volatility'
]

const METALS_ITEMS = [
  'Gold holds a steady range in the local simulation',
  'Silver market depth rebuilds on every simulated tick',
  'Platinum and palladium remain available in the mock catalog',
  'Precious metals recap: spreads, depth and session highs',
  'Mock metals desk: all orders settle against local state',
  'Offline metals briefing: no external feeds are contacted'
]

function createItems(titles: string[], offsetMinutes: number): MockRssItem[] {
  const now = Date.now()
  return titles.map((title, index) => ({
    title,
    link: `#mock-news-${offsetMinutes}-${index + 1}`,
    pubDate: formatDateTime(now - (index + 1) * 45 * 60 * 1000),
    creator: 'Mock Market Desk',
    categories: ['mock', 'offline'],
    description: `${title}。本条目为离线演示数据，不包含外部图片或链接。`
  }))
}

const feedCache: Partial<Record<MockRssKind, MockRssFeed>> = {}

/** 本地 RSS feed：完全离线，不调用 axios，也不引用远程图片 */
export function getMockRssFeed(kind: MockRssKind = 'crypto'): MockRssFeed {
  const cached = feedCache[kind]
  if (cached) return cached
  const isCrypto = kind === 'crypto'
  const feed: MockRssFeed = {
    title: isCrypto ? 'Mock Crypto Daily' : 'Mock Metals Daily',
    description: 'Offline demonstration feed. No external requests are made.',
    link: `#mock-${kind}`,
    lastBuildDate: formatDateTime(),
    items: createItems(isCrypto ? CRYPTO_ITEMS : METALS_ITEMS, isCrypto ? 1 : 2)
  }
  feedCache[kind] = feed
  return feed
}
