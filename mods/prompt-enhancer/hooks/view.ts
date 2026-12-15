// How much of the dashboard shows above the prompt: every row, a compact few, or only this band.
// Pure: the register file reads and writes the view; this decides what it means.
import type { RenderNode } from 'claude-code'

import type { BandView } from '../types'

// Top to bottom: each press of ▾ moves one step down, ▴ one step up.
export const VIEWS: readonly BandView[] = ['completo', 'compacto', 'oculto']

// The dashboard's mods. Rows of any other plugin are never hidden.
const DASHBOARD = new Set(['mission-control', 'where-am-i', 'next-steps', 'usage-meter', 'context-mini', 'prompt-enhancer'])

// The dashboard rows each view keeps. This band always stays: it holds the buttons that bring the rest back.
const KEPT: Record<BandView, ReadonlySet<string>> = {
  completo: DASHBOARD,
  compacto: new Set(['where-am-i', 'usage-meter', 'prompt-enhancer']),
  oculto: new Set(['prompt-enhancer']),
}

export function isView(value: unknown): value is BandView {
  return typeof value === 'string' && (VIEWS as readonly string[]).includes(value)
}

// The rows a view keeps, in their order; the same array when it hides none.
export function visibleRows<R extends { readonly plugin: string }>(rows: readonly R[], view: BandView): readonly R[] {
  const isShown = (r: R) => !DASHBOARD.has(r.plugin) || KEPT[view].has(r.plugin)
  return rows.every(isShown) ? rows : rows.filter(isShown)
}

// When the rows would not fit, the band would scroll and hide its foot, these buttons with it.
// Rows go instead, the least needed first; this band and other plugins' rows never go.
const DROP_ORDER = ['mission-control', 'context-mini', 'next-steps', 'usage-meter', 'where-am-i']

// The desktop app lays each row out on its own with a gap between, and its buttons stand taller
// than a line of text. In lines, as measured on the app (a line is 20 px, a gap 29 px).
const DESKTOP = { gap: 1.5, button: 1.5, padding: 1 }

// The rows that fit in `maxRows` without scrolling: the same array when all of them do.
export function rowsThatFit<R extends { readonly plugin: string; readonly tree: RenderNode }>(rows: readonly R[], maxRows: number, isDesktop: boolean): readonly R[] {
  let kept = rows
  for (const plugin of DROP_ORDER) {
    if (bandHeight(kept, isDesktop) <= maxRows) break
    if (kept.some(r => r.plugin === plugin)) kept = kept.filter(r => r.plugin !== plugin)
  }
  return kept
}

// Lines the stacked rows take, gaps and padding included.
function bandHeight(rows: readonly { readonly tree: RenderNode }[], isDesktop: boolean): number {
  const own = rows.reduce((sum, r) => sum + treeHeight(r.tree, isDesktop), 0)
  return isDesktop && rows.length > 0 ? own + DESKTOP.gap * (rows.length - 1) + DESKTOP.padding : own
}

// Lines one tree takes: a column adds its children up, a row takes its tallest.
function treeHeight(node: RenderNode, isDesktop: boolean): number {
  if (typeof node === 'string') return 1
  if (node.type === 'Text') return 1
  if (node.type === 'Button') return isDesktop ? DESKTOP.button : 1
  if (node.type !== 'Box') return 0
  const kids = (node.children ?? []).map(k => treeHeight(k, isDesktop))
  return node.props?.flexDirection === 'column' ? kids.reduce((a, b) => a + b, 0) : Math.max(0, ...kids)
}

export function lower(view: BandView): BandView {
  return VIEWS[Math.min(VIEWS.indexOf(view) + 1, VIEWS.length - 1)]!
}

export function raise(view: BandView): BandView {
  return VIEWS[Math.max(VIEWS.indexOf(view) - 1, 0)]!
}

// `/tablero` alone steps down, wrapping from oculto back to completo; a view's name goes straight there.
// Undefined for anything else.
export function parseView(args: string, current: BandView): BandView | undefined {
  const arg = args.trim().toLowerCase()
  if (arg === '') return current === 'oculto' ? 'completo' : lower(current)
  return isView(arg) ? arg : undefined
}
