import { isMockEnabled } from './config'
import { installMockDiagnostics } from './diagnostics'
import { getMockEngine, type MockEngine } from './engine'
import { MarketHub } from './marketHub'
import { handleMockRequest, handleMockUpload, type MockRequestOptions } from './router'
import { createMockSocket, MockSocketService } from './socket'

export { isMockEnabled }

export interface MockRuntime {
  engine: MockEngine
  hub: MarketHub
  unhandled: string[]
}

let runtime: MockRuntime | null = null

/**
 * 懒加载单例：模块导入时无副作用，首次请求/连接/诊断时才创建数据中心与调度器。
 */
export function getMockRuntime(): MockRuntime {
  if (runtime) return runtime
  const engine = getMockEngine()
  const hub = new MarketHub(engine)
  engine.onUserEvent((event) => {
    hub.broadcastUser(event.userId, event.payload, event.type)
  })
  runtime = { engine, hub, unhandled: [] }
  installMockDiagnostics(engine, hub, runtime.unhandled)
  return runtime
}

export function mockRequest(options: MockRequestOptions): Promise<any> {
  const current = getMockRuntime()
  return Promise.resolve().then(() =>
    handleMockRequest(options, current.engine, current.unhandled)
  )
}

export function mockUpload(options: MockRequestOptions): Promise<any> {
  const current = getMockRuntime()
  return Promise.resolve().then(() =>
    handleMockUpload(options, current.engine, current.unhandled)
  )
}

export function createMockSocketService(): MockSocketService {
  return createMockSocket(getMockRuntime().hub)
}
