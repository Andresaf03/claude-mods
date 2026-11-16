// Context mini: the context window in ONE row above the prompt.
//   Contexto ━━━━━━━━━━──────────────  33%   326k / 1M
// /contexto switches mini <-> detalle (breakdown by category below the row); /contexto off hides it.
// The measuring is context-bar's (Hamza Zafar, MIT): see reading.ts.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { ContextMode, Reading } from '../types'
import { bandsFile, orderRows, parseOrder, stackBands } from './bands'
import { SPLIT, cells, legend, share, tokens, toReading } from './reading'

const NAME = 'context-mini'
const LABEL_WIDTH = 9 // cells: the label column every band of mine shares
const BAR_WIDTH = 10 // cells: the same width as the usage bars, so the bars line up
const MAX_LEGEND_WIDTH = 76
const GREEN = '#9ece6a'
const YELLOW = '#e0af68'
const RED = '#f7768e'

const reading = atom({ plugin: 'context-mini', key: 'reading' } as const, null as Reading | null)
const mode = atom({ plugin: 'context-mini', key: 'mode' } as const, 'mini' as ContextMode)

let bandOrder: Promise<string[]> | undefined // read once per session

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const r = await next(e)
    await $.command.register({
      name: 'contexto',
      description: 'Barra de contexto: alterna mini/detalle, u off para ocultarla',
      argumentHint: 'detalle | mini | off',
    })
    const stored = await $.store.get('mode').catch(() => undefined)
    await update($, mode, () => (isMode(stored) ? stored : 'mini'))
    void refresh($).catch(() => {})
    return r
  })

  on('turn.complete', async ($, e, next) => {
    const r = await next(e)
    if (e.agentId === undefined) await refresh($).catch(() => {})
    return r
  })

  on('session.compact', async ($, e, next) => {
    const r = await next(e)
    if (e.agentId === undefined && 'messages' in r) void refresh($).catch(() => {})
    return r
  })

  on('session.end', async ($, e, next) => {
    const r = await next(e)
    if (e.reason !== 'clear') return r
    await update($, reading, () => null)
    const left = next.budget.remainingMs
    try {
      $.clock.after(Number.isFinite(left) ? left : 0, () => void refresh($).catch(() => {}))
    } catch {
      // no clock: the next turn refreshes
    }
    return r
  })

  on('command.run', { command: 'contexto' }, async ($, e) => {
    const wanted = nextMode(e.args, await read($, mode))
    await update($, mode, () => wanted)
    await $.store.set('mode', wanted).catch(() => {})
    if (wanted !== 'off') await refresh($).catch(() => {})
    return { text: MODE_TEXT[wanted] }
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const rest = await next(e)
    const r = await read($, reading)
    const m = await read($, mode)
    if (e.props.hasSurvey || m === 'off' || !r) return rest
    const { Box, Text } = $.ui.resolve(e)
    const columns = e.props.bodyColumns - 2 // the band's own padding

    const used = `${tokens(r.total)}/${tokens(r.window)}`
    const pct = `${r.percent}%`
    const level = r.compactsAt ? r.total / r.compactsAt : r.total / r.window
    const pctColor = level >= 0.9 ? RED : level >= 0.7 ? YELLOW : GREEN

    // Label column, then a bar as wide as the usage bars above it, then the figures: one row.
    const line = (
      <Box flexDirection="row">
        <Box width={LABEL_WIDTH} flexShrink={0}>
          <Text dimColor>Contexto</Text>
        </Box>
        <Text wrap="truncate-end">
          {barCells(r, BAR_WIDTH).map(c => (
            <Text color={c.color} dimColor={c.kind !== 'used'}>{c.text}</Text>
          ))}
          <Text bold color={pctColor}>{` ${pct}`}</Text>
          <Text dimColor>{` · ${used}`}</Text>
        </Text>
      </Box>
    )
    // Right under the usage row, no blank between: the two read as one block.
    if (m !== 'detalle') {
      return stackBands(rest, NAME, <Box paddingX={1}>{line}</Box>, 'below', await order($))
    }

    const rows = legend(r, Math.min(MAX_LEGEND_WIDTH, columns) - 2)
    const mine = (
      <Box flexDirection="column" paddingX={1}>
        {line}
        <Box flexDirection="column" paddingLeft={LABEL_WIDTH}>
          {rows.map(row => (
            <Text wrap="truncate-end">
              {row.map((s, i) => (
                <Text>
                  {i > 0 && <Text>{SPLIT}</Text>}
                  <Text color={s.color}>{s.kind === 'used' ? '■ ' : '─ '}</Text>
                  <Text dimColor={s.kind !== 'used'}>{`${s.name} `}</Text>
                  <Text bold={s.kind === 'used'}>{tokens(s.tokens)}</Text>
                  {s.kind === 'used' && <Text dimColor>{` ${share(s.tokens, r.window)}`}</Text>}
                </Text>
              ))}
            </Text>
          ))}
          {r.compactsAt !== undefined && <Text dimColor>{`auto-compacta al llegar a ${tokens(r.compactsAt)}`}</Text>}
        </Box>
      </Box>
    )
    return stackBands(rest, NAME, mine, 'below', await order($))
  })

  // Claude Code 2.1.323+: the engine stacks each plugin's row; the band order sorts them here.
  on('ui.render', { component: 'AbovePromptList' }, async ($, e, next) => {
    bandOrder ??= readBandOrder($).catch(() => [])
    const rows = orderRows(e.props.rows, await bandOrder)
    return next(rows ? { ...e, props: { ...e.props, rows } } : e)
  })
}

// The bar as a thin line, like the usage bars: used categories in their colors, the rest
// (free space and the auto-compact buffer) as a dim track.
function barCells(r: Reading, width: number) {
  return cells(r, width).map(c => ({ ...c, text: (c.kind === 'used' ? '━' : '─').repeat(c.text.length) }))
}

async function order($: EngineInterface): Promise<string[]> {
  return (bandOrder ??= readBandOrder($).catch(() => []))
}

const MODE_TEXT: Record<ContextMode, string> = {
  off: 'Contexto oculto. /contexto para volver.',
  detalle: 'Contexto en detalle: desglose siempre visible. /contexto para volver a mini.',
  mini: 'Contexto en mini: una línea. /contexto detalle para ver el desglose.',
}

// /contexto alone toggles mini <-> detalle; an argument names the mode.
export function nextMode(args: string, current: ContextMode): ContextMode {
  const arg = args.trim().toLowerCase()
  if (arg === 'off') return 'off'
  if (arg === 'detalle') return 'detalle'
  if (arg === 'mini' || arg === 'on') return 'mini'
  return current === 'mini' ? 'detalle' : 'mini'
}

function isMode(value: unknown): value is ContextMode {
  return value === 'mini' || value === 'detalle' || value === 'off'
}

async function readBandOrder($: EngineInterface): Promise<string[]> {
  const file = bandsFile(await $.env.get('CLAUDE_CONFIG_DIR'), await $.env.get('HOME'))
  return file && (await $.fs.exists(file)) ? parseOrder(await $.fs.read(file)) : []
}

// Forgets the cached band order, for tests.
export function resetBandOrder() {
  bandOrder = undefined
}

// Asks the engine for /context's breakdown, estimated locally (no token-count calls).
async function refresh($: EngineInterface) {
  if ((await read($, mode)) === 'off') return
  const usage = await $.session.usage({ breakdown: 'summary' })
  const b = usage.context.breakdown
  if (!b || !(b.rawMaxTokens > 0)) return
  const pct = await $.env.get('CLAUDE_AUTOCOMPACT_PCT_OVERRIDE').catch(() => undefined)
  await update($, reading, () => toReading(b, pct ? parseFloat(pct) : undefined))
}
