import qs from 'qs'
import { DEFAULT_SYMBOLS } from './config'
import type { MockEngine } from './engine'

export interface MockRequestOptions {
  url?: string
  method?: string
  data?: any
  header?: Record<string, any>
}

export interface MockRouteContext {
  engine: MockEngine
  path: string
  method: string
  params: any
  options: MockRequestOptions
}

type MockHandler = (ctx: MockRouteContext) => any

/**
 * 把请求层最终 URL 归一化为短路径：
 * - 去掉 origin / `/api`
 * - 去掉 `/admin`、`/auth`、`/app` 业务前缀
 * - 去掉 query
 */
export function normalizeMockPath(rawUrl: string): string {
  let path = String(rawUrl || '').split('?')[0]
  path = path.replace(/^https?:\/\/[^/]+/i, '')
  path = path.replace(/^\/api(?=\/|$)/, '')
  path = path.replace(/^\/+/, '').replace(/\/+$/, '')
  path = path.replace(/^(admin|auth|app)\//, '')
  return path
}

function parseData(data: any): any {
  if (data == null) return {}
  if (typeof data === 'string') {
    try {
      const parsed = JSON.parse(data)
      if (parsed && typeof parsed === 'object') return parsed
    } catch (_error) {
      return {}
    }
    return {}
  }
  return typeof data === 'object' ? data : {}
}

function defaultSymbolForType(type?: string): string {
  if (type === 'FUTURES') return DEFAULT_SYMBOLS.FUTURES
  if (type === 'METALS') return DEFAULT_SYMBOLS.METALS
  return DEFAULT_SYMBOLS.SPOT
}

const handlers: Record<string, MockHandler> = {
  // ------------------------------------------------------------ 认证/用户
  'oauth2/token': () => ({
    access_token: 'mock-demo-access-token',
    token_type: 'bearer',
    expires_in: 86400
  }),
  'user/register': () => ({}),
  'common/findpwd': () => ({}),
  'common/chkAccount': () => ({}),
  'common/sendmsg': () => ({}),
  'user/getUserInfo': ({ engine }) => engine.account.getUser(),
  'appuser/info': ({ engine }) => engine.account.getUser(),
  'user/kyc': ({ engine }) => {
    engine.account.updateUser({ isValid: 2 })
    return {}
  },
  'user/updatepwd': () => ({}),
  'user/checkCodeRight': () => ({ valid: true }),
  'user/setTradepwd': () => ({}),
  'user/uploadImg': () => ({ url: '/static/images/logo.png' }),
  'user/bindPhoneOrEmail': ({ engine, params }) => {
    const userName = String(params?.userName || '')
    if (userName.includes('@')) {
      engine.account.updateUser({ email: userName })
    } else if (/^[0-9+\-\s]+$/.test(userName) && userName.trim()) {
      engine.account.updateUser({ phone: userName.trim() })
    }
    return {}
  },
  'user/editUserInfo': ({ engine, params }) => {
    const patch: Record<string, any> = {}
    if (params?.nickName !== undefined) patch.nickname = String(params.nickName)
    else if (params?.nickname !== undefined) patch.nickname = String(params.nickname)
    if (params?.avatar) patch.avatar = String(params.avatar)
    engine.account.updateUser(patch)
    return {}
  },

  // ------------------------------------------------------------ 公共
  'common/banner': ({ engine, params }) => engine.account.getBanner(params),
  'common/notice': ({ engine, params }) => engine.account.getNotice(params),
  'common/getCustomerService': ({ engine }) => engine.account.getCustomerService(),

  // ------------------------------------------------------------ 资产
  'asset/withdraw': ({ engine, params }) => engine.account.withdraw(params),
  'asset/transfer': ({ engine, params }) => engine.account.postTransfer(params),
  'asset/recharge': ({ engine, params }) => engine.account.getRecharge(params),
  'asset/getRechargeList': ({ engine, params }) => engine.account.getRechargeList(params),
  'asset/getWithdrawList': ({ engine, params }) => engine.account.getWithdrawList(params),
  'asset/getTrasferList': ({ engine, params }) => engine.account.getTrasferList(params),
  'asset/getAsset': ({ engine, params }) => engine.account.getAsset(params),
  'asset/getRechargeCoins': ({ engine, params }) => engine.account.getRechargeCoins(params),
  'asset/getWithdrawCoins': ({ engine }) => engine.account.getWithdrawCoins(),
  'asset/getTrasferCoins': ({ engine }) => engine.account.getTrasferCoins(),
  'asset/getSpotBalance': ({ engine, params }) => engine.account.getSpotBalance(params),
  'asset/getSwapBalance': ({ engine, params }) => engine.account.getSwapBalance(params),
  'asset/getBalance': ({ engine, params }) => engine.account.getBalance(params),
  'asset/checkAddress': ({ engine, params }) => engine.account.checkAddress(params),
  'asset/getTokenFee': ({ engine, params }) => engine.account.getTokenFee(params),

  // ------------------------------------------------------------ 行情
  'kline/getSymbolsLastPrice': ({ engine, params }) => engine.market.getTickers(params?.klineType),
  'kline/getTradeDetail': ({ engine, params }) => {
    const symbol = params?.symbol || defaultSymbolForType(params?.klineType)
    return engine.market.getTrades(symbol)
  },
  'kline/getTicker': ({ engine, params }) => {
    const symbol = params?.symbol || defaultSymbolForType(params?.klineType)
    return engine.market.getTicker(symbol)
  },
  'kline/getKlineHistory': ({ engine, params }) => {
    const symbol = params?.symbol || defaultSymbolForType(params?.klineType)
    return {
      hasNext: false,
      klineList: engine.market.getKlineHistory(symbol, params?.period)
    }
  },
  'kline/getDepth': ({ engine, params }) => {
    const symbol = params?.symbol || defaultSymbolForType(params?.klineType)
    return engine.market.formatDepth(symbol, params?.klineType)
  },

  // ------------------------------------------------------------ 交易
  'trade/getSymbolInfo': ({ engine, params }) => engine.account.getSymbolInfo(params),
  'trade/getLeverages': ({ engine }) => engine.account.getLeverages(),
  'trade/spotTrade': ({ engine, params }) => engine.account.createSpotOrder(params),
  'trade/cancelOrder': ({ engine, params }) => engine.account.cancelSpotOrder(params),
  'trade/getOrderInfo': ({ engine, params }) => engine.account.getOrderInfo(params),
  'trade/getOrderDetail': ({ engine, params }) => engine.account.getOrderDetail(params),
  'trade/getOrderList': ({ engine, params }) => engine.account.getOrderList(params),
  'trade/getFuturesOrderList': ({ engine, params }) =>
    engine.account.getFuturesOrderList(params),
  'trade/futuresTrade': ({ engine, params }) =>
    engine.account.createFuturesOrder(params, 'FUTURES'),
  'trade/metalsTrade': ({ engine, params }) =>
    engine.account.createFuturesOrder(params, 'METALS'),
  'trade/cancelFuturesOrder': ({ engine, params }) =>
    engine.account.cancelFuturesOrder(params),
  'trade/closeOrder': ({ engine, params }) => engine.account.closeFuturesOrder(params),
  'trade/setProfitOrLoss': ({ engine, params }) => engine.account.setProfitOrLoss(params)
}

export const MOCK_ROUTE_KEYS = Object.keys(handlers)

function recordUnhandled(unhandled: string[], method: string, path: string): void {
  const key = `${method} ${path}`
  console.warn('[mock] unhandled route', key)
  unhandled.push(key)
  while (unhandled.length > 50) unhandled.shift()
}

export function handleMockRequest(
  options: MockRequestOptions,
  engine: MockEngine,
  unhandled: string[]
): any {
  const rawUrl = String(options.url || '')
  const path = normalizeMockPath(rawUrl)
  const method = String(options.method || 'GET').toUpperCase()
  const queryString = rawUrl.split('?')[1] || ''
  const query = queryString ? qs.parse(queryString) : {}
  const data = parseData(options.data)
  const params = { ...query, ...data }
  const handler = handlers[path]
  if (!handler) {
    recordUnhandled(unhandled, method, path)
    throw new Error(`MOCK_UNHANDLED_ROUTE: ${method} ${path}`)
  }
  try {
    return handler({ engine, path, method, params, options })
  } catch (error: any) {
    console.warn('[mock] handler error', path)
    throw new Error(`MOCK_HANDLER_ERROR: ${path} ${error?.message || error}`)
  }
}

export function handleMockUpload(
  options: MockRequestOptions,
  engine: MockEngine,
  unhandled: string[]
): any {
  const path = normalizeMockPath(String(options.url || ''))
  if (path.endsWith('uploadImg') || path === 'user/uploadImg') {
    return { url: '/static/images/logo.png' }
  }
  // 其他上传路径也按普通 Mock 路由处理（失败关闭，不回退真实上传）
  return handleMockRequest(options, engine, unhandled)
}
