/**
 * Mock 账户/订单上限资产守恒校验（不依赖浏览器）。
 *
 * 运行：node scripts/verify-mock-account.mjs
 * 覆盖：现货 101 条限价单、合约 101 条限价单触发 100 条上限后，
 *       冻结资金与保证金不会因订单裁剪而丢失；总资产前后守恒。
 */
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildSync } from 'esbuild'

const require = createRequire(import.meta.url)
const bundleDir = mkdtempSync(join(tmpdir(), 'mock-account-'))
const sourceDir = new URL('../src/mock/', import.meta.url).pathname

try {
  buildSync({
    entryPoints: [join(sourceDir, 'account.ts'), join(sourceDir, 'market.ts')],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    outdir: bundleDir,
    define: { 'import.meta.env.VITE_USE_MOCK': 'false' },
    logLevel: 'silent'
  })

  const { MarketDataCenter } = require(join(bundleDir, 'market.js'))
  const { AccountDataCenter } = require(join(bundleDir, 'account.js'))

  const market = new MarketDataCenter()
  const prices = {
    BTC: market.getTicker('BTC/USDT').close,
    ETH: market.getTicker('ETH/USDT').close,
    XAU: market.getTicker('XAU/USD').close
  }
  const account = new AccountDataCenter((token) => prices[token] || 1, () => {})

  let passed = 0
  const check = (name, fn) => {
    fn()
    passed += 1
    console.log(`PASS ${name}`)
  }

  check('现货 101 条限价单触发上限后总资产守恒', () => {
    const before = account.getAsset().total
    for (let i = 0; i < 101; i += 1) {
      const result = account.createSpotOrder({
        symbol: 'BTC/USDT',
        direction: 'BUY',
        tradeType: 'LIMIT',
        tradePrice: 1000,
        tradeAmount: 0.001
      })
      assert.ok(!result?.errMsg, `create spot order ${i} failed: ${result?.errMsg}`)
    }
    const snapshot = account.getSnapshot()
    const after = account.getAsset().total
    assert.equal(snapshot.spotOrders, 100, 'spot order list capped at 100')
    assert.equal(snapshot.spotFrozen.length, 100, 'every retained order keeps its frozen amount')
    assert.ok(Math.abs(after - before) < 1e-6, `spot total conserved: ${before} -> ${after}`)
  })

  check('合约 101 条限价单触发上限后总资产守恒', () => {
    const before = account.getAsset().total
    for (let i = 0; i < 101; i += 1) {
      const result = account.createFuturesOrder(
        {
          symbol: 'BTC/USDT',
          tradeType: 'LIMIT',
          tradePrice: 1000,
          tradeAmount: 0.001,
          leverage: 10,
          direction: 'LONG'
        },
        'FUTURES'
      )
      assert.ok(!result?.errMsg, `create futures order ${i} failed: ${result?.errMsg}`)
    }
    const snapshot = account.getSnapshot()
    const after = account.getAsset().total
    assert.equal(snapshot.futuresOrders, 100, 'futures order list capped at 100')
    assert.ok(Math.abs(after - before) < 1e-6, `futures total conserved: ${before} -> ${after}`)
  })

  check('合约开仓/撤单前后总资产守恒', () => {
    const before = account.getAsset().total
    const open = account.createFuturesOrder(
      {
        symbol: 'BTC/USDT',
        tradeType: 'LIMIT',
        tradePrice: 60000,
        tradeAmount: 0.01,
        leverage: 10,
        direction: 'LONG'
      },
      'FUTURES'
    )
    assert.ok(!open?.errMsg)
    assert.ok(Math.abs(account.getAsset().total - before) < 1e-6, 'open keeps total')
    assert.ok(!account.cancelFuturesOrder({ orderNo: open.orderNo })?.errMsg)
    assert.ok(Math.abs(account.getAsset().total - before) < 1e-6, 'cancel restores total')
  })

  console.log(`\nRESULT: ${passed} checks PASS`)
} finally {
  rmSync(bundleDir, { recursive: true, force: true })
}
