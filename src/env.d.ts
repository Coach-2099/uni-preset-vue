/// <reference types="vite/client" />

declare module '*.vue' {
  import { DefineComponent } from 'vue'
  // eslint-disable-next-line @typescript-eslint/no-explicit-any, @typescript-eslint/ban-types
  const component: DefineComponent<{}, {}, any>
  export default component
}

interface ImportMetaEnv {
  readonly VITE_USE_MOCK?: string
  readonly VITE_APP_BASE_URL: string
  readonly VITE_WEBSOCKET_BASE_URL: string
  readonly VITE_IS_MICRO: string
  readonly VITE_IS_TOC: string
}

declare module 'qs' {
  const qs: {
    parse(str: string, options?: Record<string, any>): any
    stringify(obj: any, options?: Record<string, any>): string
  }
  export default qs
}
