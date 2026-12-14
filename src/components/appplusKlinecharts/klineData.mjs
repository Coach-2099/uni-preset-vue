/**
 * APP-PLUS renderjs K 线数据契约工具。
 *
 * klinecharts 的 KLineData 必填字段是毫秒 `timestamp`；业务层（trendChart）
 * 传入的是秒级 `time`。所有进入 renderjs 图表的数据必须在这里统一归一化，
 * 保证 chartData / updateData / addData 使用同一套 schema。
 */

export const MAX_CANDLES = 500

/** 秒级时间戳（10 位）转毫秒；毫秒时间戳（13 位）原样返回。 */
export function toMillisecondTimestamp(value) {
  const num = Number(value)
  if (!Number.isFinite(num) || num <= 0) return null
  return num < 1e12 ? Math.round(num * 1000) : Math.round(num)
}

/**
 * 归一化单根 K 线：优先 timestamp，其次 time（秒或毫秒）。
 * 返回 null 表示该条数据不合法，调用方必须过滤。
 */
export function normalizeCandle(raw) {
  if (!raw || typeof raw !== 'object') return null
  const source = raw.timestamp !== undefined && raw.timestamp !== null ? raw.timestamp : raw.time
  const timestamp = toMillisecondTimestamp(source)
  if (timestamp === null) return null

  const open = Number(raw.open)
  const high = Number(raw.high)
  const low = Number(raw.low)
  const close = Number(raw.close)
  const volumeRaw = Number(raw.volume)
  const volume = Number.isFinite(volumeRaw) ? volumeRaw : 0

  if (![open, high, low, close].every((item) => Number.isFinite(item))) return null

  return { timestamp, open, high, low, close, volume }
}

/** 批量归一化并过滤非法项。 */
export function normalizeCandles(list) {
  if (!Array.isArray(list)) return []
  const result = []
  for (const item of list) {
    const candle = normalizeCandle(item)
    if (candle) result.push(candle)
  }
  return result
}

/** 固定上限裁剪，保留最新的 max 根。 */
export function trimCandles(list, max = MAX_CANDLES) {
  if (!Array.isArray(list)) return []
  return list.length > max ? list.slice(list.length - max) : list
}

/** 按毫秒 timestamp 查找（renderjs chartData 只使用 timestamp）。 */
export function findCandleIndex(list, timestamp) {
  if (!Array.isArray(list)) return -1
  return list.findIndex((item) => item && item.timestamp === timestamp)
}
