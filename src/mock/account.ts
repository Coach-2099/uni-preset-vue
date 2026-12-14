import {
  MOCK_LIMITS,
  getSymbolConfig,
  isMetalsOnlySymbol,
  type KlineType
} from './config'
import {
  formatDateTime,
  nextMockId,
  roundTo,
  toSafeNumber
} from './random'

export type AccountType = 'WALLET' | 'SPOT' | 'FUTURES' | 'METALS'

export interface MockUser {
  userId: string
  uid: string
  username: string
  userName: string
  nickname: string
  avatar: string
  email: string
  phone: string
  isValid: number
  inviteCode: string
}

export interface UserEvent {
  userId: string
  payload: any
  type: string
}

export interface SpotOrder {
  orderNo: string
  symbol: string
  direction: 'BUY' | 'SELL'
  dealWay: 'LIMIT' | 'MARKET'
  tradePrice: number
  tradeNum: number
  completeNum: number
  status: 'ENTRUSTMENT' | 'COMPLETED' | 'REVOKED'
  createTime: string
}

export interface FuturesOrder {
  orderNo: string
  symbol: string
  accountType: 'FUTURES' | 'METALS'
  direction: 'LONG' | 'SHORT'
  leverage: number
  quantity: number
  entryPrice: number
  margin: number
  unrealizedProfit: number
  unrealizedProfitScale: number
  status: 'OPEN' | 'POSITIONING' | 'CANCELLED' | 'CLOSED'
  tradeType: 'LIMIT' | 'MARKET'
  liquidationPrice: number
  close: number
  createTime: string
  stopProfit: number
  stopLoss: number
}

export interface CoinOption {
  token: string
  name: string
  img: string
  desc: string
  protocolTypes: string[]
  limitWithdraw: number
  maxWithdraw: number
}

const IMG = '/static/images/logo.png'

const COIN_NAMES: Record<string, string> = {
  USDT: 'Tether USD',
  BTC: 'Bitcoin',
  ETH: 'Ethereum',
  XAU: 'Gold',
  XAG: 'Silver',
  USD: 'US Dollar'
}

function coinOption(token: string, protocols: string[], limit = 1, max = 1_000_000): CoinOption {
  return {
    token,
    name: COIN_NAMES[token] || token,
    img: IMG,
    desc: `${token} mock demo asset`,
    protocolTypes: protocols,
    limitWithdraw: limit,
    maxWithdraw: max
  }
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

type PriceResolver = (token: string) => number

/**
 * 会话内账户数据中心：资产、现货订单、合约/贵金属持仓、流水、公告、banner。
 * 写操作只修改内存，不接触任何真实资金。
 */
export class AccountDataCenter {
  readonly user: MockUser = {
    userId: 'mock-user-001',
    uid: 'mock-user-001',
    username: 'demo',
    userName: 'demo',
    nickname: 'Demo User',
    avatar: IMG,
    email: 'demo@example.local',
    phone: '13800000000',
    isValid: 2,
    inviteCode: 'MOCK2026'
  }

  private accounts: Record<AccountType, Map<string, number>> = {
    WALLET: new Map([
      ['USDT', 50000],
      ['BTC', 0.5],
      ['ETH', 5],
      ['XAU', 0]
    ]),
    SPOT: new Map([
      ['USDT', 20000],
      ['BTC', 0.2],
      ['ETH', 2]
    ]),
    FUTURES: new Map([['USDT', 10000]]),
    METALS: new Map([['USD', 10000]])
  }

  private spotOrders: SpotOrder[] = []
  /** 未成交限价单冻结在 SPOT 账户中的资金，orderNo -> token/amount */
  private spotFrozen = new Map<string, { token: string; amount: number }>()
  private futuresOrders: FuturesOrder[] = []
  private rechargeRecords: any[] = []
  private withdrawRecords: any[] = []
  private transferRecords: any[] = []
  private sessionStartTotal = 0

  constructor(
    private readonly priceResolver: PriceResolver,
    private readonly emitUserEvent: (event: UserEvent) => void
  ) {
    this.seedOrders()
    this.seedRecords()
    this.sessionStartTotal = this.calculateTotal()
  }

  // ---------------------------------------------------------------- 用户
  getUser(): MockUser {
    return { ...this.user }
  }

  updateUser(patch: Partial<MockUser>): MockUser {
    Object.assign(this.user, patch)
    return this.getUser()
  }

  // ---------------------------------------------------------------- 资产
  private tokenPrice(token: string): number {
    const price = toSafeNumber(this.priceResolver(token), 1)
    return price > 0 ? price : 1
  }

  private accountTokenBalance(type: AccountType, token: string): number {
    return toSafeNumber(this.accounts[type].get(token), 0)
  }

  private setAccountTokenBalance(type: AccountType, token: string, value: number): void {
    this.accounts[type].set(token, Math.max(0, roundTo(value, 8)))
  }

  private accountValue(type: AccountType): number {
    let total = 0
    this.accounts[type].forEach((amount, token) => {
      total += toSafeNumber(amount) * this.tokenPrice(token)
    })
    return total
  }

  private frozenSpotValue(): number {
    let total = 0
    this.spotFrozen.forEach((item) => {
      total += item.amount * this.tokenPrice(item.token)
    })
    return total
  }

  /**
   * 未成交/持仓合约订单占用的保证金仍属于用户资产，
   * 计入总资产才能保证开仓、撤单、平仓与订单裁剪前后总资产守恒。
   */
  private lockedFuturesMarginValue(): number {
    let total = 0
    for (const order of this.futuresOrders) {
      if (order.status === 'OPEN' || order.status === 'POSITIONING') {
        total += toSafeNumber(order.margin)
      }
    }
    return total
  }

  private calculateTotal(): number {
    return (
      this.accountValue('WALLET') +
      this.accountValue('SPOT') +
      this.frozenSpotValue() +
      this.accountValue('FUTURES') +
      this.accountValue('METALS') +
      this.lockedFuturesMarginValue()
    )
  }

  /** 限价单冻结：可用余额转入冻结账本，撤单时只释放该笔冻结，不产生额外资产 */
  private freezeSpotOrder(orderNo: string, token: string, amount: number): void {
    const value = roundTo(Math.max(0, amount), 8)
    if (!(value > 0)) return
    this.setAccountTokenBalance('SPOT', token, this.accountTokenBalance('SPOT', token) - value)
    this.spotFrozen.set(orderNo, { token, amount: value })
  }

  private releaseSpotOrder(orderNo: string): boolean {
    const frozen = this.spotFrozen.get(orderNo)
    if (!frozen) return false
    this.setAccountTokenBalance(
      'SPOT',
      frozen.token,
      this.accountTokenBalance('SPOT', frozen.token) + frozen.amount
    )
    this.spotFrozen.delete(orderNo)
    return true
  }

  private assetList(type: AccountType): any[] {
    const result: any[] = []
    this.accounts[type].forEach((amount, token) => {
      result.push({
        symbol: token,
        img: IMG,
        availableAmount: roundTo(amount, 8),
        marginBalance: roundTo(amount, 8)
      })
    })
    return result
  }

  getAsset(_params?: any): any {
    const total = this.calculateTotal()
    const todayPnlAmount = roundTo(total - this.sessionStartTotal, 2)
    const todayPnl =
      this.sessionStartTotal > 0
        ? roundTo((todayPnlAmount / this.sessionStartTotal) * 100, 2)
        : 0
    const futuresBalance = this.accountTokenBalance('FUTURES', 'USDT')
    const metalsBalance = this.accountTokenBalance('METALS', 'USD')
    return {
      total: roundTo(total, 2),
      todayPnl,
      todayPnlAmount,
      basicAccountList: this.assetList('WALLET'),
      spotAccountList: this.assetList('SPOT'),
      futuresAccount: {
        symbol: 'USDT',
        img: IMG,
        marginBalance: roundTo(futuresBalance, 2),
        availableAmount: roundTo(futuresBalance, 2)
      },
      metalsAccount: {
        symbol: 'USD',
        img: IMG,
        marginBalance: roundTo(metalsBalance, 2),
        availableAmount: roundTo(metalsBalance, 2)
      }
    }
  }

  getSpotBalance(params: any): { tradeTokenBalance: number; basicTokenBalance: number } {
    const symbol = String(params?.symbol || 'BTC/USDT')
    const [base, quote] = symbol.split('/')
    return {
      tradeTokenBalance: roundTo(this.accountTokenBalance('SPOT', base || 'BTC'), 8),
      basicTokenBalance: roundTo(this.accountTokenBalance('SPOT', quote || 'USDT'), 8)
    }
  }

  /** 注意：既有 API 参数拼写就是 accounType（少一个 t），不能纠正 */
  getSwapBalance(params: any): number {
    const accountType = String(params?.accounType || params?.accountType || 'FUTURES')
    if (accountType === 'METALS') return roundTo(this.accountTokenBalance('METALS', 'USD'), 2)
    return roundTo(this.accountTokenBalance('FUTURES', 'USDT'), 2)
  }

  getBalance(params: any): number {
    const type = String(params?.accountType || 'WALLET') as AccountType
    const token = String(params?.token || 'USDT')
    if (!this.accounts[type]) return 0
    return roundTo(this.accountTokenBalance(type, token), 8)
  }

  // ---------------------------------------------------------------- 币种/充值/提现/划转
  getRechargeCoins(_params?: any): CoinOption[] {
    return [
      coinOption('USDT', ['ERC20', 'TRC20'], 10, 500000),
      coinOption('BTC', ['BTC'], 0.0005, 100),
      coinOption('ETH', ['ERC20'], 0.01, 1000)
    ]
  }

  getWithdrawCoins(): CoinOption[] {
    return this.getRechargeCoins()
  }

  getTrasferCoins(_params?: any): CoinOption[] {
    return [
      coinOption('USDT', ['INTERNAL']),
      coinOption('BTC', ['INTERNAL']),
      coinOption('ETH', ['INTERNAL']),
      coinOption('XAU', ['INTERNAL']),
      coinOption('USD', ['INTERNAL'])
    ]
  }

  getRecharge(params: any): { address: string } {
    const symbol = String(params?.symbol || 'USDT').replace(/[^A-Za-z0-9]/g, '')
    return { address: `MOCK-DEMO-${symbol || 'USDT'}-0x8f2c4d6e9a1b3c5d7e` }
  }

  checkAddress(_params?: any): any {
    return {}
  }

  getTokenFee(_params?: any): { feeType: number; val: number } {
    return { feeType: 1, val: 0.001 }
  }

  withdraw(params: any): any {
    const token = String(params?.symbol || params?.token || 'USDT').toUpperCase()
    const amount = roundTo(toSafeNumber(params?.amount), 8)
    if (!(amount > 0)) return { errMsg: 'Invalid withdraw amount' }
    const balance = this.accountTokenBalance('WALLET', token)
    if (balance < amount) return { errMsg: 'Insufficient balance' }
    this.setAccountTokenBalance('WALLET', token, balance - amount)
    const fee = roundTo(amount * 0.001, 8)
    this.withdrawRecords.unshift({
      symbol: token,
      tradeAmount: amount,
      // 资产详情页按 Withdraw 分支读取 arrivalAmoumt
      arrivalAmoumt: roundTo(amount - fee, 8),
      userAddress: String(params?.address || 'MOCK-DEMO-ADDRESS'),
      protocolType: String(params?.protocolType || 'INTERNAL'),
      chargeAmount: fee,
      transactionId: nextMockId('WD'),
      status: 'COMPLETED',
      createTime: formatDateTime()
    })
    this.trimRecords(this.withdrawRecords)
    return { transactionId: this.withdrawRecords[0].transactionId }
  }

  postTransfer(params: any): any {
    const from = String(params?.fromAccount || '') as AccountType
    const to = String(params?.toAccount || '') as AccountType
    const token = String(params?.symbol || 'USDT').toUpperCase()
    const amount = roundTo(toSafeNumber(params?.amount), 8)
    if (!this.accounts[from] || !this.accounts[to]) return { errMsg: 'Invalid account' }
    if (from === to) return { errMsg: 'Same account' }
    if (!(amount > 0)) return { errMsg: 'Invalid transfer amount' }
    if (this.accountTokenBalance(from, token) < amount) return { errMsg: 'Insufficient balance' }
    this.setAccountTokenBalance(from, token, this.accountTokenBalance(from, token) - amount)
    this.setAccountTokenBalance(to, token, this.accountTokenBalance(to, token) + amount)
    this.transferRecords.unshift({
      fromAccount: from,
      toAccount: to,
      token,
      // 资产详情页按 Transfer 分支读取 symbol + arrivalAmoumt
      symbol: token,
      transferAmount: amount,
      arrivalAmoumt: amount,
      createTime: formatDateTime()
    })
    this.trimRecords(this.transferRecords)
    return {}
  }

  getRechargeList(params?: any): any {
    return this.paginate(this.rechargeRecords, params)
  }

  getWithdrawList(params?: any): any {
    return this.paginate(this.withdrawRecords, params)
  }

  getTrasferList(params?: any): any {
    return this.paginate(this.transferRecords, params)
  }

  private trimRecords(list: any[]): void {
    while (list.length > MOCK_LIMITS.records) list.pop()
  }

  private seedRecords(): void {
    const now = Date.now()
    this.rechargeRecords = [
      {
        symbol: 'USDT',
        rechargeAmount: 5000,
        userAddress: 'MOCK-DEMO-USDT-0x8f2c4d6e9a1b3c5d7e',
        protocolType: 'ERC20',
        blockOrderId: nextMockId('RH'),
        status: 'COMPLETED',
        createTime: formatDateTime(now - 2 * 24 * 3600 * 1000)
      },
      {
        symbol: 'BTC',
        rechargeAmount: 0.05,
        userAddress: 'MOCK-DEMO-BTC-bc1qmockdemoaddress',
        protocolType: 'BTC',
        blockOrderId: nextMockId('RH'),
        status: 'COMPLETED',
        createTime: formatDateTime(now - 5 * 24 * 3600 * 1000)
      }
    ]
    this.withdrawRecords = [
      {
        symbol: 'USDT',
        tradeAmount: 1200,
        arrivalAmoumt: 1198.8,
        userAddress: 'MOCK-DEMO-USDT-0xabc123456789',
        protocolType: 'TRC20',
        chargeAmount: 1.2,
        transactionId: nextMockId('WD'),
        status: 'COMPLETED',
        createTime: formatDateTime(now - 3 * 24 * 3600 * 1000)
      }
    ]
    this.transferRecords = [
      {
        fromAccount: 'WALLET',
        toAccount: 'SPOT',
        token: 'USDT',
        symbol: 'USDT',
        transferAmount: 2000,
        arrivalAmoumt: 2000,
        createTime: formatDateTime(now - 24 * 3600 * 1000)
      }
    ]
  }

  // ---------------------------------------------------------------- 现货订单
  getOrderList(params?: any): any {
    const status = params?.status
    let list = this.spotOrders.slice()
    if (status) {
      const wanted = Array.isArray(status) ? status : [status]
      list = list.filter((item) => wanted.includes(item.status))
    }
    list.sort((a, b) => (a.createTime < b.createTime ? 1 : -1))
    return this.paginate(list, params)
  }

  createSpotOrder(params: any): any {
    const symbol = String(params?.symbol || 'BTC/USDT')
    const qty = roundTo(toSafeNumber(params?.tradeAmount), 8)
    const direction = String(params?.direction || 'BUY').toUpperCase() === 'SELL' ? 'SELL' : 'BUY'
    const dealWay = String(params?.tradeType || 'MARKET').toUpperCase() === 'LIMIT' ? 'LIMIT' : 'MARKET'
    const [base, quote] = symbol.split('/')
    const marketPrice = toSafeNumber(this.priceResolver(base || 'BTC'), 0)
    let price = dealWay === 'LIMIT' ? toSafeNumber(params?.tradePrice) : marketPrice
    if (!(price > 0)) price = marketPrice
    if (!(qty > 0)) return { errMsg: 'Invalid order quantity' }
    if (!(price > 0)) return { errMsg: 'Invalid order price' }

    if (direction === 'BUY') {
      const cost = roundTo(price * qty, 8)
      if (this.accountTokenBalance('SPOT', quote || 'USDT') < cost) {
        return { errMsg: 'Insufficient balance' }
      }
    } else if (this.accountTokenBalance('SPOT', base || 'BTC') < qty) {
      return { errMsg: 'Insufficient balance' }
    }

    const status = dealWay === 'MARKET' ? 'COMPLETED' : 'ENTRUSTMENT'
    const order: SpotOrder = {
      orderNo: nextMockId('SP'),
      symbol,
      direction,
      dealWay,
      tradePrice: roundTo(price, 8),
      tradeNum: qty,
      completeNum: status === 'COMPLETED' ? qty : 0,
      status,
      createTime: formatDateTime()
    }

    if (status === 'COMPLETED') {
      if (direction === 'BUY') {
        this.setAccountTokenBalance(
          'SPOT',
          quote || 'USDT',
          this.accountTokenBalance('SPOT', quote || 'USDT') - price * qty
        )
        this.setAccountTokenBalance(
          'SPOT',
          base || 'BTC',
          this.accountTokenBalance('SPOT', base || 'BTC') + qty
        )
      } else {
        this.setAccountTokenBalance(
          'SPOT',
          base || 'BTC',
          this.accountTokenBalance('SPOT', base || 'BTC') - qty
        )
        this.setAccountTokenBalance(
          'SPOT',
          quote || 'USDT',
          this.accountTokenBalance('SPOT', quote || 'USDT') + price * qty
        )
      }
    } else if (direction === 'BUY') {
      this.freezeSpotOrder(order.orderNo, quote || 'USDT', price * qty)
    } else {
      this.freezeSpotOrder(order.orderNo, base || 'BTC', qty)
    }

    this.spotOrders.unshift(order)
    this.trimOrders(this.spotOrders)
    this.emit(status === 'COMPLETED' ? 'SPOT_ORDER_COMPLETED' : 'SPOT_ORDER_ENTRUSTMENT', order)
    return { orderNo: order.orderNo }
  }

  cancelSpotOrder(params: any): any {
    const orderNo = String(params?.orderNo || '')
    const order = this.spotOrders.find((item) => item.orderNo === orderNo)
    if (!order || order.status !== 'ENTRUSTMENT') {
      return { errMsg: 'Order cannot be cancelled' }
    }
    // 只释放创建订单时冻结的那笔资金；没有冻结记录的订单不退款，避免凭空增加资产
    this.releaseSpotOrder(order.orderNo)
    order.status = 'REVOKED'
    this.emit('SPOT_ORDER_CANCEL', order)
    return {}
  }

  getOrderInfo(params: any): SpotOrder | null {
    const orderNo = String(params?.orderNo || '')
    return this.spotOrders.find((item) => item.orderNo === orderNo) || null
  }

  getOrderDetail(params: any): any[] {
    const order = this.getOrderInfo(params)
    if (!order) return []
    const count = 2
    const result: any[] = []
    for (let i = 0; i < count; i++) {
      result.push({
        ts: Date.now() - i * 60_000,
        price: order.tradePrice,
        amount: roundTo(order.tradeNum / count, 8),
        direction: order.direction === 'BUY' ? 'buy' : 'sell'
      })
    }
    return result
  }

  private trimOrders<T extends { status: string; orderNo?: string }>(list: T[]): void {
    const terminal = ['COMPLETED', 'REVOKED', 'CANCELLED', 'CLOSED']
    while (list.length > MOCK_LIMITS.spotOrders) {
      const index = list.findIndex((item) => terminal.includes(item.status))
      // 优先裁剪终态订单；全部未成交时也必须先释放冻结资金再移除，保证资产守恒
      const removed = list.splice(index >= 0 ? index : list.length - 1, 1)[0]
      if (removed?.orderNo) this.releaseSpotOrder(removed.orderNo)
    }
  }

  private seedOrders(): void {
    const now = Date.now()
    const btc = toSafeNumber(this.priceResolver('BTC'), 68000)
    const eth = toSafeNumber(this.priceResolver('ETH'), 3520)
    this.spotOrders = [
      {
        orderNo: nextMockId('SP'),
        symbol: 'BTC/USDT',
        direction: 'BUY',
        dealWay: 'LIMIT',
        tradePrice: roundTo(btc * 0.97, 2),
        tradeNum: 0.01,
        completeNum: 0,
        status: 'ENTRUSTMENT',
        createTime: formatDateTime(now - 2 * 3600 * 1000)
      },
      {
        orderNo: nextMockId('SP'),
        symbol: 'ETH/USDT',
        direction: 'SELL',
        dealWay: 'LIMIT',
        tradePrice: roundTo(eth * 1.03, 2),
        tradeNum: 0.2,
        completeNum: 0,
        status: 'ENTRUSTMENT',
        createTime: formatDateTime(now - 5 * 3600 * 1000)
      },
      {
        orderNo: nextMockId('SP'),
        symbol: 'BTC/USDT',
        direction: 'BUY',
        dealWay: 'LIMIT',
        tradePrice: roundTo(btc * 0.99, 2),
        tradeNum: 0.005,
        completeNum: 0.005,
        status: 'COMPLETED',
        createTime: formatDateTime(now - 26 * 3600 * 1000)
      }
    ]

    // 种子限价委托同样冻结资产，撤单时只释放冻结，保证总资产守恒
    for (const order of this.spotOrders) {
      if (order.status !== 'ENTRUSTMENT') continue
      const [base, quote] = order.symbol.split('/')
      if (order.direction === 'BUY') {
        this.freezeSpotOrder(order.orderNo, quote || 'USDT', order.tradePrice * order.tradeNum)
      } else {
        this.freezeSpotOrder(order.orderNo, base || 'BTC', order.tradeNum)
      }
    }

    this.futuresOrders = [
      this.buildSeedFutures('FUTURES', 'BTC/USDT', 'LONG', 10, 0.2, btc, 'POSITIONING', now - 3600 * 1000),
      this.buildSeedFutures('FUTURES', 'ETH/USDT', 'LONG', 20, 1, eth * 0.99, 'OPEN', now - 2 * 3600 * 1000),
      this.buildSeedFutures(
        'METALS',
        'XAU/USD',
        'SHORT',
        10,
        5,
        toSafeNumber(this.priceResolver('XAU'), 2350) * 1.01,
        'POSITIONING',
        now - 4 * 3600 * 1000
      )
    ]

    // 种子持仓占用保证金，保持账户可用余额与持仓一致
    for (const order of this.futuresOrders) {
      const token = order.accountType === 'METALS' ? 'USD' : 'USDT'
      const balance = this.accountTokenBalance(order.accountType, token)
      this.setAccountTokenBalance(order.accountType, token, balance - order.margin)
    }
  }

  private buildSeedFutures(
    accountType: 'FUTURES' | 'METALS',
    symbol: string,
    direction: 'LONG' | 'SHORT',
    leverage: number,
    quantity: number,
    entryPrice: number,
    status: 'OPEN' | 'POSITIONING',
    createdAt: number
  ): FuturesOrder {
    const margin = roundTo((entryPrice * quantity) / leverage, 8)
    const liquidationPrice =
      direction === 'LONG'
        ? roundTo(entryPrice * (1 - 0.9 / leverage), 2)
        : roundTo(entryPrice * (1 + 0.9 / leverage), 2)
    return {
      orderNo: nextMockId('FU'),
      symbol,
      accountType,
      direction,
      leverage,
      quantity,
      entryPrice: roundTo(entryPrice, 2),
      margin,
      unrealizedProfit: 0,
      unrealizedProfitScale: 0,
      status,
      tradeType: 'LIMIT',
      liquidationPrice,
      close: roundTo(entryPrice, 2),
      createTime: formatDateTime(createdAt),
      stopProfit: 0,
      stopLoss: 0
    }
  }

  // ---------------------------------------------------------------- 合约/贵金属订单
  getFuturesOrderList(params?: any): any {
    const accountType = String(params?.accountType || 'FUTURES')
    const status = params?.status
    let list = this.futuresOrders.filter((item) => item.accountType === accountType)
    if (status) {
      const wanted = Array.isArray(status) ? status : [status]
      list = list.filter((item) => wanted.includes(item.status))
    }
    list = list.slice().sort((a, b) => (a.createTime < b.createTime ? 1 : -1))
    return this.paginate(list, params)
  }

  createFuturesOrder(params: any, forcedType?: 'FUTURES' | 'METALS'): any {
    const symbol = String(params?.symbol || 'BTC/USDT')
    const accountType: 'FUTURES' | 'METALS' =
      forcedType || (isMetalsOnlySymbol(symbol) ? 'METALS' : 'FUTURES')
    const token = accountType === 'METALS' ? 'USD' : 'USDT'
    const direction = String(params?.direction || 'LONG').toUpperCase() === 'SHORT' ? 'SHORT' : 'LONG'
    const leverage = Math.max(1, Math.trunc(toSafeNumber(params?.leverage, 1)))
    const quantity = roundTo(toSafeNumber(params?.tradeAmount), 8)
    const tradeType = String(params?.tradeType || 'MARKET').toUpperCase() === 'LIMIT' ? 'LIMIT' : 'MARKET'
    const baseToken = symbol.split('/')[0]
    const marketPrice = toSafeNumber(this.priceResolver(baseToken), 0)
    let price = tradeType === 'LIMIT' ? toSafeNumber(params?.tradePrice) : marketPrice
    if (!(price > 0)) price = marketPrice
    if (!(quantity > 0)) return { errMsg: 'Invalid order quantity' }
    if (!(price > 0)) return { errMsg: 'Invalid order price' }
    const margin = roundTo((price * quantity) / leverage, 8)
    if (!(margin > 0)) return { errMsg: 'Invalid margin' }
    if (this.accountTokenBalance(accountType, token) < margin) {
      return { errMsg: 'Insufficient margin' }
    }
    this.setAccountTokenBalance(
      accountType,
      token,
      this.accountTokenBalance(accountType, token) - margin
    )

    const status = tradeType === 'MARKET' ? 'POSITIONING' : 'OPEN'
    const liquidationPrice =
      direction === 'LONG'
        ? roundTo(price * (1 - 0.9 / leverage), 2)
        : roundTo(price * (1 + 0.9 / leverage), 2)
    const order: FuturesOrder = {
      orderNo: nextMockId('FU'),
      symbol,
      accountType,
      direction,
      leverage,
      quantity,
      entryPrice: roundTo(price, 8),
      margin,
      unrealizedProfit: 0,
      unrealizedProfitScale: 0,
      status,
      tradeType,
      liquidationPrice,
      close: roundTo(price, 8),
      createTime: formatDateTime(),
      stopProfit: toSafeNumber(params?.stopProfit),
      stopLoss: toSafeNumber(params?.stopLoss)
    }
    this.futuresOrders.unshift(order)
    this.trimFuturesOrders()
    const prefix = accountType === 'METALS' ? 'METALS_ORDER' : 'FUTURES_ORDER'
    this.emit(status === 'POSITIONING' ? `${prefix}_POSITION` : `${prefix}_ENTRUSTMENT`, order)
    return { orderNo: order.orderNo }
  }

  cancelFuturesOrder(params: any): any {
    const orderNo = String(params?.orderNo || '')
    const order = this.futuresOrders.find((item) => item.orderNo === orderNo)
    if (!order || order.status !== 'OPEN') return { errMsg: 'Order cannot be cancelled' }
    const token = order.accountType === 'METALS' ? 'USD' : 'USDT'
    this.setAccountTokenBalance(
      order.accountType,
      token,
      this.accountTokenBalance(order.accountType, token) + order.margin
    )
    order.status = 'CANCELLED'
    const prefix = order.accountType === 'METALS' ? 'METALS_ORDER' : 'FUTURES_ORDER'
    this.emit(`${prefix}_CANCEL`, order)
    return {}
  }

  closeFuturesOrder(params: any): any {
    const orderNo = String(params?.orderNo || '')
    const order = this.futuresOrders.find((item) => item.orderNo === orderNo)
    if (!order || order.status !== 'POSITIONING') return { errMsg: 'Position cannot be closed' }
    const baseToken = order.symbol.split('/')[0]
    const closePrice = toSafeNumber(this.priceResolver(baseToken), order.entryPrice)
    const pnl =
      order.direction === 'LONG'
        ? (closePrice - order.entryPrice) * order.quantity
        : (order.entryPrice - closePrice) * order.quantity
    const refund = Math.max(0, order.margin + pnl)
    const token = order.accountType === 'METALS' ? 'USD' : 'USDT'
    this.setAccountTokenBalance(
      order.accountType,
      token,
      this.accountTokenBalance(order.accountType, token) + refund
    )
    order.status = 'CLOSED'
    order.close = roundTo(closePrice, 8)
    order.unrealizedProfit = roundTo(pnl, 2)
    order.unrealizedProfitScale = order.margin > 0 ? roundTo((pnl / order.margin) * 100, 2) : 0
    const prefix = order.accountType === 'METALS' ? 'METALS_ORDER' : 'FUTURES_ORDER'
    this.emit(`${prefix}_CLOSED`, order)
    return {}
  }

  setProfitOrLoss(params: any): any {
    const orderNo = String(params?.orderNo || '')
    const order = this.futuresOrders.find((item) => item.orderNo === orderNo)
    if (!order) return { errMsg: 'Order not found' }
    if (params?.stopProfit !== undefined) order.stopProfit = toSafeNumber(params.stopProfit)
    if (params?.stopLoss !== undefined) order.stopLoss = toSafeNumber(params.stopLoss)
    return {}
  }

  /** 每次 ticker 推进后重算持仓未实现盈亏 */
  onTicker(symbol: string, price: number): void {
    for (const order of this.futuresOrders) {
      if (order.status !== 'POSITIONING' || order.symbol !== symbol) continue
      const pnl =
        order.direction === 'LONG'
          ? (price - order.entryPrice) * order.quantity
          : (order.entryPrice - price) * order.quantity
      order.close = roundTo(price, 8)
      order.unrealizedProfit = roundTo(pnl, 2)
      order.unrealizedProfitScale =
        order.margin > 0 ? roundTo((pnl / order.margin) * 100, 2) : 0
    }
  }

  getLeverages(): Array<{ name: string; value: number }> {
    return [1, 2, 5, 10, 20, 50].map((value) => ({ name: `${value}x`, value }))
  }

  getSymbolInfo(params: any): any {
    const config = getSymbolConfig(String(params?.symbol || 'BTC/USDT'))
    return {
      symbol: config.symbol,
      minTradeDigit: config.minTradeDigit,
      showUnit: config.showUnit,
      tradePriceDigit: config.tradePriceDigit
    }
  }

  /** 裁剪未成交/持仓订单前退还占用的保证金，避免订单上限导致资产凭空减少 */
  private releaseFuturesMargin(order: FuturesOrder): void {
    if (order.status !== 'OPEN' && order.status !== 'POSITIONING') return
    if (!(order.margin > 0)) return
    const token = order.accountType === 'METALS' ? 'USD' : 'USDT'
    this.setAccountTokenBalance(
      order.accountType,
      token,
      this.accountTokenBalance(order.accountType, token) + order.margin
    )
  }

  private trimFuturesOrders(): void {
    const terminal = ['CANCELLED', 'CLOSED']
    while (this.futuresOrders.length > MOCK_LIMITS.futuresOrders) {
      const index = this.futuresOrders.findIndex((item) => terminal.includes(item.status))
      // 优先裁剪终态订单；全部未成交时先退还保证金再移除
      const removed = this.futuresOrders.splice(
        index >= 0 ? index : this.futuresOrders.length - 1,
        1
      )[0]
      if (removed) this.releaseFuturesMargin(removed)
    }
  }

  private emit(type: string, payload: any): void {
    this.emitUserEvent({
      userId: this.user.userId,
      payload: clone(payload),
      type
    })
  }

  // ---------------------------------------------------------------- 公告/banner
  getNotice(params?: any): any {
    const notices = [
      '欢迎使用离线演示环境，所有行情与资产均为本地模拟数据',
      '现货、合约、贵金属交易已接入 Mock，下单只修改本地状态',
      '实时行情约每秒刷新，K 线最多保留 500 根',
      '深度固定 20 档、成交固定 50 条，循环复用不增长',
      '充值地址为演示地址，请勿转入任何真实资产',
      '提现、划转、下单会实时更新本地账户余额',
      '贵金属行情使用 XAU/USD、XAG/USD 等固定品种',
      '切换交易对后 K 线、深度、成交会同步切换',
      '资讯 RSS 已本地化，无需访问任何外部服务',
      '演示数据在页面刷新后恢复初始状态'
    ].map((content, index) => ({
      id: `mock-notice-${index + 1}`,
      title: content,
      content,
      createTime: formatDateTime(Date.now() - index * 3600 * 1000)
    }))
    return this.paginate(notices, params)
  }

  getBanner(params?: any): any {
    const banners = [
      { id: 'mock-banner-1', url: '/static/images/homeBg.png', link: '#mock-banner-1' },
      { id: 'mock-banner-2', url: '/static/images/logo-text.png', link: '#mock-banner-2' }
    ]
    return this.paginate(banners, {
      ...(params || {}),
      current: params?.current || 1,
      size: params?.size || 10
    })
  }

  getCustomerService(): string {
    return '/pages/messageList/index'
  }

  // ---------------------------------------------------------------- 公共分页
  private paginate<T>(records: T[], params?: any): any {
    const page = params?.pages || params?.page || params || {}
    const current = Math.max(1, Math.trunc(toSafeNumber(page.current ?? params?.current, 1)))
    const size = Math.max(1, Math.trunc(toSafeNumber(page.size ?? params?.size, 10)))
    const start = (current - 1) * size
    return {
      records: clone(records.slice(start, start + size)),
      total: records.length,
      current,
      size
    }
  }

  /** 诊断辅助 */
  getSnapshot(): any {
    return {
      user: this.getUser(),
      accounts: {
        WALLET: Object.fromEntries(this.accounts.WALLET),
        SPOT: Object.fromEntries(this.accounts.SPOT),
        FUTURES: Object.fromEntries(this.accounts.FUTURES),
        METALS: Object.fromEntries(this.accounts.METALS)
      },
      spotOrders: this.spotOrders.length,
      spotFrozen: Array.from(this.spotFrozen.entries()).map(([orderNo, item]) => ({
        orderNo,
        token: item.token,
        amount: item.amount
      })),
      futuresOrders: this.futuresOrders.length,
      records: {
        recharge: this.rechargeRecords.length,
        withdraw: this.withdrawRecords.length,
        transfer: this.transferRecords.length
      }
    }
  }
}

export function getAccountTypeByKlineType(type: KlineType): 'FUTURES' | 'METALS' {
  return type === 'METALS' ? 'METALS' : 'FUTURES'
}
