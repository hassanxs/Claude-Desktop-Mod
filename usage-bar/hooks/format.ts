import type { SessionRateLimit } from 'claude-code'

export const clamp = (n: number) => Math.max(0, Math.min(100, n))

export const duration = (ms: number): string => {
  const minutes = Math.floor(ms / 60_000)
  if (minutes < 1) return '<1m'
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor((minutes % 1440) / 60)
  const rest = minutes % 60
  if (days > 0) return `${days}d ${hours}h`
  return hours > 0 ? `${hours}h ${rest}m` : `${rest}m`
}

// As `duration`, with seconds under an hour: how long something has run.
export const runTime = (ms: number): string => {
  const seconds = Math.max(0, Math.round(ms / 1000))
  if (seconds < 60) return `${seconds}s`
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ${seconds % 60}s`
  return duration(ms)
}

export const tokens = (n: number): string => {
  if (n < 1000) return String(Math.round(n))
  if (n < 999_500) return `${Math.round(n / 1000)}k`
  return `${Number((n / 1_000_000).toFixed(1))}M`
}

// Every dollar figure is Claude Code's local estimate, and says so.
export const dollars = (usd: number) => `est. $${usd.toFixed(2)}`

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const two = (n: number) => String(n).padStart(2, '0')

// The local time, with the weekday unless it is today.
export const exactTime = (at: number, now: number): string => {
  const then = new Date(at)
  const hours = then.getHours()
  const time = `${hours % 12 === 0 ? 12 : hours % 12}:${two(then.getMinutes())} ${hours < 12 ? 'AM' : 'PM'}`
  return dayKey(at) === dayKey(now) ? time : `${DAYS[then.getDay()]} ${time}`
}

// The local day, as 2026-01-31: sorts by date.
export const dayKey = (at: number): string => {
  const day = new Date(at)
  return `${day.getFullYear()}-${two(day.getMonth() + 1)}-${two(day.getDate())}`
}

export const resets = (
  at: string | undefined,
  now: number,
  isExact = false,
): string => {
  const ms = at === undefined ? NaN : Date.parse(at)
  if (Number.isNaN(ms)) return ''
  if (ms <= now) return 'reset due'
  return isExact
    ? `resets ${exactTime(ms, now)}`
    : `resets in ${duration(ms - now)}`
}

// The window's average pace carried on: '' unless it fills before the reset,
// or while too little of it has passed or been used to say.
export const forecast = (
  limit: SessionRateLimit,
  windowMs: number,
  now: number,
): string => {
  const reset = limit.resetsAt === undefined ? NaN : Date.parse(limit.resetsAt)
  if (Number.isNaN(reset) || reset <= now) return ''
  if (limit.percentUsed >= 100) return 'limit reached'
  const elapsed = windowMs - (reset - now)
  if (elapsed < windowMs * 0.05 || limit.percentUsed < 5) return ''
  const left = ((100 - limit.percentUsed) / limit.percentUsed) * elapsed
  return now + left < reset ? `est. full in ${duration(left)}` : ''
}

// `mcp__server__do_thing` reads as `do_thing`.
export const toolName = (tool: string) =>
  tool.startsWith('mcp__') ? (tool.split('__').pop() ?? tool) : tool

export const shortModel = (model: string) => model.replace(/^claude-/, '')

// The last two folders: `…\Projects\Demo Project`.
export const shortPath = (path: string): string => {
  const mark = path.includes('\\') ? '\\' : '/'
  const parts = path.split(mark).filter(part => part !== '')
  return parts.length <= 2 ? path : `…${mark}${parts.slice(-2).join(mark)}`
}

// The last folder alone: `Demo Project`.
export const folderName = (path: string): string =>
  path.split(/[\\/]/).filter(part => part !== '').pop() ?? path

const LEVELS = '▁▂▃▄▅▆▇█'

// The growth between readings, as a running total would only ever climb.
export const spark = (samples: readonly number[]): string => {
  const steps = samples.slice(1).map((n, i) => Math.max(0, n - (samples[i] ?? 0)))
  const top = Math.max(...steps, 0)
  if (top === 0) return ''
  return steps
    .map(n => LEVELS[Math.round((n / top) * (LEVELS.length - 1))] ?? '')
    .join('')
}
