/**
 * 当前栈顶页面路由判断。
 *
 * uni-app 在极快连续切换路由时（例如同一事件循环内先进入交易页再跳资产页），
 * 被跨过的页面可能只执行了 onLoad/onMounted，没有等到 onHide，
 * 仅靠页面自己的 pageVisible 标记无法阻止异步回调重新订阅行情。
 * 这里直接校验栈顶路由作为第二道守卫。
 */

export function getTopPageRoute(): string {
  const pages = typeof getCurrentPages === 'function' ? getCurrentPages() : []
  const top = pages[pages.length - 1]
  return top?.route || ''
}

export function isTopPageRoute(route?: string): boolean {
  if (!route) return true
  // H5 下 location.hash 是最及时的路由来源
  if (typeof window !== 'undefined' && window.location?.hash) {
    const path = window.location.hash.replace(/^#/, '').split('?')[0]
    if (path.startsWith('/')) return path === `/${route}`
  }
  return getTopPageRoute() === route
}

/**
 * 监听 H5 路由变化（hash/popstate），把“页面是否仍为栈顶”通知给页面。
 * 极快连续切页时 onHide 可能丢失，需要路由事件兜底暂停隐藏页订阅。
 * 返回解绑函数；非 H5 环境返回空函数。
 */
export function bindRouteChange(
  route: string,
  handler: (active: boolean) => void
): () => void {
  if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') {
    return () => {}
  }
  const run = () => handler(isTopPageRoute(route))
  window.addEventListener('hashchange', run)
  window.addEventListener('popstate', run)
  return () => {
    window.removeEventListener('hashchange', run)
    window.removeEventListener('popstate', run)
  }
}

export type PageAliveHooks = {
  /** 页面/组件离开栈顶或隐藏时触发，用于同步取消已建立的订阅 */
  onLeave?: () => void
  /** 重新成为栈顶时触发；恢复订阅前仍需自行判断页面是否可见 */
  onEnter?: () => void
}

export interface PageAliveGuard {
  /** 守卫绑定的页面路由（空串表示调用方未提供，退化为仅校验销毁状态） */
  route: string
  /** 页面仍存活、可见且位于路由栈顶 */
  isAlive(): boolean
  isVisible(): boolean
  /** 页面生命周期 onShow/onHide 同步可见状态 */
  setVisible(visible: boolean): void
  /**
   * 延迟执行回调，执行前统一校验存活/可见/栈顶。
   * 返回 false 表示当前已不满足执行条件、未调度。
   */
  run(fn: () => void, delayMs?: number): boolean
  /** 取消所有尚未执行的回调（onHide/onUnmounted/路由离开时调用） */
  cancelPending(): void
  /** 永久销毁：置销毁标记、取消待执行回调、解绑路由监听并触发 onLeave */
  dispose(): void
}

/**
 * 页面存活守卫：把“异步回调执行前必须仍在栈顶”的校验收敛到一处，
 * 避免各页面/组件在 nextTick、setTimeout、await 之后重新订阅已隐藏页面。
 *
 * 关键点：
 * - `run()` 在调度时就记录 token，执行时 token 不一致或页面已 dispose/hide/非栈顶则丢弃；
 * - `onHide`/`onUnmounted` 调用 `setVisible(false)`/`dispose()` 会取消尚未执行的回调；
 * - 即使极快切页导致 onHide 丢失，`bindRouteChange` 与执行前的 `isTopPageRoute` 仍能兜底。
 */
export function createPageAliveGuard(
  route?: string,
  hooks: PageAliveHooks = {}
): PageAliveGuard {
  const resolvedRoute = route || getTopPageRoute()
  let disposed = false
  let visible = true
  let timer: ReturnType<typeof setTimeout> | null = null
  let token = 0

  const clearPending = () => {
    token += 1
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
  }

  const notifyLeave = () => {
    clearPending()
    hooks.onLeave?.()
  }

  const unbind = bindRouteChange(resolvedRoute, (active) => {
    const wasVisible = visible
    visible = active
    if (!active) {
      notifyLeave()
    } else if (!wasVisible) {
      hooks.onEnter?.()
    }
  })

  const guard: PageAliveGuard = {
    route: resolvedRoute,
    isAlive() {
      if (disposed) return false
      if (!isTopPageRoute(resolvedRoute)) return false
      // 路由已回到栈顶时，uni onShow 触发的 onEnter 可能早于子组件的
      // hashchange/popstate 监听，visible 会短暂仍为 false。此时以栈顶路由为准
      // 并自愈 visible，避免该页的恢复订阅（如行情/K 线）被误判为隐藏页而跳过；
      // 页面真正离开栈顶后 isTopPageRoute 为 false，仍会立即停止订阅。
      if (!visible) visible = true
      return true
    },
    isVisible() {
      return visible && !disposed
    },
    setVisible(next: boolean) {
      if (disposed || visible === next) return
      visible = next
      if (!next) {
        notifyLeave()
      } else {
        hooks.onEnter?.()
      }
    },
    run(fn: () => void, delayMs = 0) {
      if (disposed || !visible || !isTopPageRoute(resolvedRoute)) return false
      // 同一时刻只保留最新一次延迟任务，避免旧 timer 覆盖新 timer 导致无法取消
      clearPending()
      const current = ++token
      const execute = () => {
        timer = null
        if (current !== token || !guard.isAlive()) return
        fn()
      }
      // 统一用宏任务：晚于 Vue 的 nextTick DOM flush，且能被 clearTimeout 取消
      timer = setTimeout(execute, Math.max(0, delayMs))
      return true
    },
    cancelPending: clearPending,
    dispose() {
      if (disposed) return
      disposed = true
      visible = false
      clearPending()
      unbind()
      hooks.onLeave?.()
    }
  }

  return guard
}
