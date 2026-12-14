import { onUnmounted } from 'vue'
import {
  createPageAliveGuard,
  type PageAliveGuard,
  type PageAliveHooks
} from '@/utils/pageVisibility'

/**
 * 页面/组件存活守卫的组合式封装。
 *
 * - `route` 不传时取组件创建时的栈顶路由；
 * - 组件卸载时自动 `dispose()`，即使 onHide 丢失也能取消所有未执行的异步订阅；
 * - 页面需在 `onShow`/`onHide` 中同步调用 `setVisible()`，非页面组件通常只需 `isAlive()`。
 */
export function usePageAlive(route?: string, hooks?: PageAliveHooks): PageAliveGuard {
  const guard = createPageAliveGuard(route, hooks)
  onUnmounted(() => guard.dispose())
  return guard
}
