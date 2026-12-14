import { ref } from 'vue'
import type { MarketHub } from './marketHub'

type EventCallback<T = any> = (data: T, type?: string) => void

function buildTopic(topicType: string, symbol?: string): string {
  return symbol ? `${symbol}-${topicType}` : topicType
}

/**
 * 与真实 SocketService 方法面一致的 Mock 实现。
 * 不读取 document/window，不创建 WebSocket，避免任何真实网络副作用。
 */
export class MockSocketService {
  // 与真实 SocketService 的契约保持一致：isConnected 是 ref<boolean>
  isConnected = ref(false)
  private topics = new Map<string, number>()
  private users = new Set<string>()
  private eventHandlers = new Map<string, Set<EventCallback>>()

  constructor(private readonly hub: MarketHub) {}

  connect(): void {
    if (this.isConnected.value) return
    this.hub.attach(this)
    this.isConnected.value = true
  }

  disconnect(): void {
    for (const topic of Array.from(this.topics.keys())) {
      this.hub.removeTopic(topic)
    }
    this.topics.clear()
    for (const userId of Array.from(this.users)) {
      this.hub.removeUser(userId, this)
    }
    this.users.clear()
    this.eventHandlers.clear()
    this.hub.detach(this)
    this.isConnected.value = false
  }

  subscribe(topicType: string, symbol?: string): void {
    const topic = buildTopic(topicType, symbol)
    const count = (this.topics.get(topic) || 0) + 1
    this.topics.set(topic, count)
    if (count === 1) this.hub.addTopic(topic)
  }

  unsubscribe(topicType: string, symbol?: string): void {
    const topic = buildTopic(topicType, symbol)
    const count = this.topics.get(topic)
    if (!count) return
    if (count > 1) {
      this.topics.set(topic, count - 1)
      return
    }
    this.topics.delete(topic)
    this.hub.removeTopic(topic)
  }

  subscribeUser(userId: string): void {
    if (!userId || this.users.has(userId)) return
    this.users.add(userId)
    this.hub.addUser(userId, this)
  }

  unsubscribeUser(userId: string): void {
    if (!userId || !this.users.has(userId)) return
    this.users.delete(userId)
    this.hub.removeUser(userId, this)
  }

  on<T = any>(event: string, callback: EventCallback<T>): void {
    let set = this.eventHandlers.get(event)
    if (!set) {
      set = new Set()
      this.eventHandlers.set(event, set)
    }
    set.add(callback as EventCallback)
  }

  off(event: string, callback?: EventCallback): void {
    if (!callback) {
      this.eventHandlers.delete(event)
      return
    }
    const set = this.eventHandlers.get(event)
    if (!set) return
    set.delete(callback)
    if (set.size === 0) this.eventHandlers.delete(event)
  }

  emit<T = any>(_event: string, _data?: T): void {
    // Mock 模式没有客户端主动发消息的业务需求
  }

  hasTopic(topic: string): boolean {
    return this.topics.has(topic)
  }

  hasUser(userId: string): boolean {
    return this.users.has(userId)
  }

  dispatch(event: string, payload: any, type?: string): void {
    if (!this.topics.has(event) && !this.users.has(event)) return
    const set = this.eventHandlers.get(event)
    if (!set || set.size === 0) return
    Array.from(set).forEach((handler) => {
      try {
        handler(payload, type)
      } catch (error) {
        console.warn('[mock] event handler error', event)
      }
    })
  }

  /** 诊断辅助 */
  topicSnapshot(): string[] {
    return Array.from(this.topics.keys())
  }
}

export function createMockSocket(hub: MarketHub): MockSocketService {
  return new MockSocketService(hub)
}
