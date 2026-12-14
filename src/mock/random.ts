/** 确定性伪随机（mulberry32），用于生成每次刷新都可复现的历史 K 线 */
export function createRng(seed: number): () => number {
  let a = seed >>> 0
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.min(max, Math.max(min, value))
}

export function toSafeNumber(value: unknown, fallback = 0): number {
  const num = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(num) ? num : fallback
}

export function roundTo(value: number, digits: number): number {
  const safe = toSafeNumber(value)
  const d = Math.max(0, Math.min(10, Math.trunc(toSafeNumber(digits))))
  const factor = Math.pow(10, d)
  return Math.round((safe + Number.EPSILON) * factor) / factor
}

/** 生成 YYYY-MM-DD HH:mm:ss 本地时间字符串，兼容现有 formatISODate/formatDate */
export function formatDateTime(input: number | Date = Date.now()): string {
  const date = input instanceof Date ? input : new Date(input)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

let sequence = 0
export function nextMockId(prefix = 'MOCK'): string {
  sequence += 1
  return `${prefix}${Date.now().toString(36).toUpperCase()}${String(sequence).padStart(4, '0')}`
}

export function randomAmount(rng: () => number, base: number): number {
  return base * (0.2 + rng() * 1.8)
}
