// Usage Meter: the plan's rate-limit windows and the session's cost, above the prompt.
// Fork of usage-meter by Hamza Zafar (hamzafer/claude-code-mods, MIT License; see LICENSE-claude-code-mods):
// same readings, drawn as short progress bars on ONE row under a fixed label column, with the
// 5-hour reset as a countdown and the weekly one as a day and time.
//
//   5h       ━━━━━━━─── 68% · 2h24m     7d ━━──────── 20% · sáb 02:00     $16.80
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, Timer } from 'claude-code'

import type { UsageMeterSnapshot, UsageMeterWindow } from '../types'
import { bandsFile, orderRows, parseOrder, stackBands } from './bands'

const LABEL_WIDTH = 9 // cells: the label column every band of mine shares
const BAR_WIDTH = 10 // cells: the same width as the context bar, so the bars line up
const GAP = '     ' // between the windows on the row
const NARROW = 80 // columns: under this the cost is left out
const VERY_NARROW = 60 // columns: under this only the first window shows
const TICK_MS = 60_000
const WARN_AT = 90
const LABELS: Record<string, string> = { five_hour: '5h', seven_day: '7d', spend_limit: 'Gasto' }
const ORDER = ['five_hour', 'seven_day', 'spend_limit']
const DAYS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb']
const GREEN = '#9ece6a'
const YELLOW = '#e0af68'
const RED = '#f7768e'

// Held by the host, so they survive a hot reload of this file.
const snapshot = atom({ plugin: 'usage-meter', key: 'snapshot' } as const, null as UsageMeterSnapshot | null)
const tick = atom({ plugin: 'usage-meter', key: 'tick' } as const, 0)
const warned = atom({ plugin: 'usage-meter', key: 'warned' } as const, {} as Record<string, number>)

export type Row = { label: string; percent: number; filled: number; color: string; note: string }

let bandOrder: Promise<string[]> | undefined // read once per session: restart to apply
let offsetMinutes: number | undefined // this machine's UTC offset, read once from `date`

async function readBandOrder($: EngineInterface): Promise<string[]> {
  const file = bandsFile(await $.env.get('CLAUDE_CONFIG_DIR'), await $.env.get('HOME'))
  return file && (await $.fs.exists(file)) ? parseOrder(await $.fs.read(file)) : []
}

// Forgets the cached band order, for tests.
export function resetBandOrder() {
  bandOrder = undefined
}

export const register: Register = on => {
  let timer: Timer | undefined // one countdown timer, even if session.start fires again

  on('session.start', async ($, e, next) => {
    const result = await next(e)
    offsetMinutes = await readOffset($)
    // Moves the countdown on while a window has a reset time.
    timer?.cancel()
    timer = $.clock.every(TICK_MS, () => {
      void (async () => {
        const snap = await read($, snapshot)
        if (snap?.rateLimits.some(w => w.resetsAt)) await update($, tick, n => n + 1)
      })().catch(() => {})
    })
    const usage = await $.session.usage().catch(() => null)
    if (usage) await take($, usage.rateLimits, usage.cost?.usd).catch(() => {})
    return result
  })

  on('session.measure', async ($, e, next) => {
    const result = await next(e)
    await take($, e.rateLimits, e.cost?.usd).catch(() => {})
    return result
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const rest = await next(e) // what other mods and Claude Code draw here stays
    await read($, tick) // redraws on each tick of the countdown
    const snap = await read($, snapshot)
    if (e.props.hasSurvey || !snap) return rest
    const columns = e.props.bodyColumns - 2
    const all = rowsFor(snap, await $.clock.now(), offsetMinutes ?? 0)
    const rows = columns < VERY_NARROW ? all.slice(0, 1) : all
    const first = rows[0]
    if (!first) return rest
    const cost = columns >= NARROW && snap.costUsd !== undefined && snap.costUsd > 0 ? `$${snap.costUsd.toFixed(2)}` : ''

    const { Box, Text } = $.ui.resolve(e)
    // Every window on one row, the first one's label in the label column so its bar starts where
    // the context bar does. No spacer of its own: Claude Code 2.1.323+ separates each plugin's row.
    const mine = (
      <Box flexDirection="column" paddingX={1}>
        <Box flexDirection="row">
          <Box width={LABEL_WIDTH} flexShrink={0}>
            <Text dimColor>{first.label}</Text>
          </Box>
          <Text wrap="truncate-end">
            {rows.map((row, i) => (
              <Text>
                {i > 0 && <Text dimColor>{`${GAP}${row.label} `}</Text>}
                <Text color={row.color}>{'━'.repeat(row.filled)}</Text>
                <Text dimColor>{'─'.repeat(BAR_WIDTH - row.filled)}</Text>
                <Text bold color={row.color}>{` ${row.percent}%`}</Text>
                {row.note !== '' && <Text dimColor>{` · ${row.note}`}</Text>}
              </Text>
            ))}
            {cost !== '' && <Text dimColor>{`${GAP}${cost}`}</Text>}
          </Text>
        </Box>
      </Box>
    )
    bandOrder ??= readBandOrder($).catch(() => [])
    return stackBands(rest, 'usage-meter', mine, 'above', await bandOrder)
  })

  // Claude Code 2.1.323+: the engine stacks each plugin's row; the band order sorts them here.
  on('ui.render', { component: 'AbovePromptList' }, async ($, e, next) => {
    bandOrder ??= readBandOrder($).catch(() => [])
    const rows = orderRows(e.props.rows, await bandOrder)
    return next(rows ? { ...e, props: { ...e.props, rows } } : e)
  })
}

// The machine's UTC offset in minutes, from `date +%z` (the hooks runtime may not run in local time).
async function readOffset($: EngineInterface): Promise<number> {
  const r = await $.process.run(['date', '+%z'], { timeoutMs: 3_000 }).catch(() => null)
  return parseOffset(r?.stdout ?? '') ?? -new Date().getTimezoneOffset()
}

export function parseOffset(text: string): number | undefined {
  const m = /^([+-])(\d{2})(\d{2})$/.exec(text.trim())
  if (!m) return undefined
  const minutes = Number(m[2]) * 60 + Number(m[3])
  return m[1] === '-' ? -minutes : minutes
}

async function take($: EngineInterface, rateLimits: readonly UsageMeterWindow[], costUsd: number | undefined) {
  const windows = rateLimits
    .filter(w => Number.isFinite(w.percentUsed))
    .map(w => ({ kind: w.kind, percentUsed: w.percentUsed, resetsAt: w.resetsAt }))
  await update($, snapshot, () => ({ rateLimits: windows, costUsd }))
  await warn($, windows)
}

// One toast per window per reset period, once it passes WARN_AT.
async function warn($: EngineInterface, windows: UsageMeterWindow[]) {
  const done = await read($, warned)
  const now = await $.clock.now()
  const fresh: Record<string, number> = {}
  const rearm: string[] = []
  for (const w of windows) {
    const resetMs = resetTime(w)
    if (w.percentUsed < WARN_AT) {
      if (resetMs === 0 && done[w.kind] !== undefined) rearm.push(w.kind)
      continue
    }
    const last = done[w.kind]
    if (last !== undefined && resetMs <= last + 30 * 60_000) continue
    fresh[w.kind] = resetMs
    const when = resetMs > 0 ? `, reinicia ${countdown(resetMs - now)}` : ''
    $.ui.toast(`Límite de ${label(w.kind)} al ${Math.round(w.percentUsed)}%${when}`)
  }
  if (Object.keys(fresh).length > 0 || rearm.length > 0) {
    await update($, warned, old => {
      const next = { ...old, ...fresh }
      for (const kind of rearm) delete next[kind]
      return next
    })
  }
}

// One entry per live window, in order: 5h, 7d, spend.
export function rowsFor(snap: UsageMeterSnapshot, now: number, offset: number): Row[] {
  return snap.rateLimits
    .filter(w => !isStale(w, now)) // a window past its reset waits for a fresh reading
    .sort((a, b) => rank(a.kind) - rank(b.kind))
    .map((w): Row => {
      const percent = Math.round(Math.min(Math.max(w.percentUsed, 0), 100))
      const resetMs = resetTime(w)
      const note = resetMs > 0 ? resetNote(w.kind, resetMs, now, offset) : ''
      return { label: label(w.kind), percent, filled: filledCells(percent), color: colorFor(percent), note }
    })
}

export function filledCells(percent: number): number {
  const cells = Math.round((percent / 100) * BAR_WIDTH)
  return percent > 0 ? Math.max(1, Math.min(BAR_WIDTH, cells)) : 0
}

// The 5-hour window resets within hours: a countdown ("2h24m"). The others give the day and
// time ("sáb 02:00"), or the time alone when it is today.
export function resetNote(kind: string, resetMs: number, now: number, offset: number): string {
  if (kind === 'five_hour') return shortCountdown(resetMs - now)
  const clock = clockTime(resetMs, offset)
  return dayKey(resetMs, offset) === dayKey(now, offset) ? clock : `${weekday(resetMs, offset)} ${clock}`
}

export function shortCountdown(ms: number): string {
  const minutes = Math.max(0, Math.ceil(ms / 60_000))
  if (minutes < 60) return `${minutes}m`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return minutes % 60 === 0 ? `${hours}h` : `${hours}h${String(minutes % 60).padStart(2, '0')}m`
  return `${Math.floor(hours / 24)}d${hours % 24}h`
}

export function clockTime(ms: number, offset: number): string {
  const d = new Date(ms + offset * 60_000)
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`
}

function weekday(ms: number, offset: number): string {
  return DAYS[new Date(ms + offset * 60_000).getUTCDay()] ?? ''
}

function dayKey(ms: number, offset: number): number {
  return Math.floor((ms + offset * 60_000) / 86_400_000)
}

export function countdown(ms: number): string {
  const minutes = Math.max(0, Math.ceil(ms / 60_000))
  if (minutes < 1) return 'ya'
  if (minutes < 60) return `en ${minutes} min`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return minutes % 60 === 0 ? `en ${hours} h` : `en ${hours} h ${minutes % 60} min`
  return `en ${Math.floor(hours / 24)} d ${hours % 24} h`
}

export function colorFor(percent: number): string {
  if (percent >= 90) return RED
  if (percent >= 75) return YELLOW
  return GREEN
}

function resetTime(w: UsageMeterWindow): number {
  const ms = w.resetsAt ? Date.parse(w.resetsAt) : NaN
  return Number.isFinite(ms) ? ms : 0
}

function isStale(w: UsageMeterWindow, now: number): boolean {
  const resetMs = resetTime(w)
  return resetMs > 0 && resetMs <= now
}

function label(kind: string): string {
  return LABELS[kind] ?? kind.replace(/_/g, ' ')
}

function rank(kind: string): number {
  const i = ORDER.indexOf(kind)
  return i < 0 ? ORDER.length : i
}
