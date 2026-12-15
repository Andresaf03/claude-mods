// Prompt Enhancer: a band above the prompt with [Enhance] and [Send].
//   Enhance rewrites the idea in the prompt box into a full prompt (task, skills that fit,
//   project context, decisions to ask first, expected result) and leaves it in the box. Never sends.
//   Send submits what the box holds. Hotkeys e and s once the band holds the keys (ctrl+x tab).
//   /enhance <idea> does the same from a command; /enhance off|on hides or shows Enhance and Send.
// The band also holds the dashboard's view buttons: ▾ lowers it (completo → compacto → oculto), ▴ raises it.
//   /tablero [completo|compacto|oculto] does the same; the view is kept across sessions.
import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { BandView, EnhancerStatus } from '../types'
import { bandsFile, orderRows, parseOrder, stackBands } from './bands'
import { isView, lower, parseView, raise, rowsThatFit, visibleRows } from './view'

const NAME = 'prompt-enhancer'
const MODELS = ['sonnet', 'haiku', 'opus'] as const
const MAX_IDEA_CHARS = 4_000
const MAX_CLAUDE_MD_CHARS = 6_000
const MAX_SKILLS = 400
const MAX_SKILL_DESC_CHARS = 110
const RECENT_MESSAGES = 4
const RECENT_MESSAGE_CHARS = 600
const MAX_TOKENS = 1_400
const TIMEOUT_MS = 90_000

const status = atom({ plugin: 'prompt-enhancer', key: 'status' } as const, 'idle' as EnhancerStatus)
const isEnabled = atom({ plugin: 'prompt-enhancer', key: 'isEnabled' } as const, true)
const view = atom({ plugin: 'prompt-enhancer', key: 'view' } as const, 'completo' as BandView)

// The view buttons each view draws: ▾ unless the band is at the bottom, ▴ unless it is at the top.
const LOWER_LABEL: Partial<Record<BandView, string>> = { completo: '▾ Compactar', compacto: '▾ Ocultar' }
const RAISE_LABEL: Partial<Record<BandView, string>> = { compacto: '▴ Todo', oculto: '▴ Tablero' }
const VIEW_TEXT: Record<BandView, string> = {
  completo: 'Tablero completo.',
  compacto: 'Tablero compacto: Goal/Now, uso y botones. /tablero completo para verlo todo.',
  oculto: 'Tablero oculto: solo esta fila de botones. /tablero completo para volver.',
}

let model: string = 'sonnet'
let bandOrder: Promise<string[]> | undefined // read once per session

export const register: Register = (on, options) => {
  model = pickModel((options as Record<string, unknown> | undefined)?.model)

  on('session.start', async ($, e, next) => {
    await $.command.register({
      name: 'enhance',
      description: 'Mejora una idea corta y la deja como prompt completo en la caja (no envía)',
      argumentHint: '<idea> | on | off',
    })
    await $.command.register({
      name: 'tablero',
      description: 'Muestra el tablero completo, compacto u oculto; sin argumento baja un nivel',
      argumentHint: 'completo | compacto | oculto',
    })
    const stored = await $.store.get('isEnabled')
    if (typeof stored === 'boolean') await update($, isEnabled, () => stored)
    const storedView = await $.store.get('view')
    if (isView(storedView)) await update($, view, () => storedView)
    return next(e)
  })

  on('command.run', { command: 'tablero' }, async ($, e) => {
    const wanted = parseView(e.args, await read($, view))
    if (!wanted) return { text: 'Uso: /tablero completo | compacto | oculto. Sin argumento baja un nivel.' }
    await setView($, wanted)
    return { text: VIEW_TEXT[wanted] }
  })

  on('command.run', { command: 'enhance' }, async ($, e) => {
    const arg = e.args.trim()
    if (arg === 'on' || arg === 'off') {
      const value = arg === 'on'
      await update($, isEnabled, () => value)
      await $.store.set('isEnabled', value)
      return { text: value ? 'Prompt Enhancer: Enhance y Send visibles.' : 'Prompt Enhancer: Enhance y Send ocultos; los botones del tablero siguen. /enhance on para volver.' }
    }
    if (arg === '') {
      return { text: 'Uso: /enhance <idea>, o escribe la idea en la caja y pulsa Enhance. /enhance off|on oculta o muestra los botones.' }
    }
    const result = await enhance($, arg)
    if (!result.ok) return { text: `Prompt Enhancer: ${result.error}` }
    await $.prompt.fill({ text: result.text, mode: 'replace' })
    return { text: 'Prompt mejorado en la caja: revísalo y pulsa Enter.' }
  })

  // Always drawn (a survey aside): the view buttons must stay to bring the dashboard back,
  // also while Claude works, when Enhance and Send step aside.
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const rest = await next(e)
    if (e.props.hasSurvey) return rest

    const { Box, Button, Text } = $.ui.resolve(e)
    const hasActions = !e.props.isWorking && (await read($, isEnabled))
    const isEnhancing = (await read($, status)) === 'working'
    const current = await read($, view)
    const lowerLabel = LOWER_LABEL[current]
    const raiseLabel = RAISE_LABEL[current]
    // No spacer of its own: Claude Code 2.1.323+ separates each plugin's row, which also gives the
    // taller desktop Buttons their room.
    const band = (
      <Box flexDirection="row" paddingX={1}>
        <Box flexDirection="row" flexGrow={1}>
          {hasActions && isEnhancing && <Text color="magenta">Mejorando tu prompt…</Text>}
          {hasActions && !isEnhancing && (
            <Box flexDirection="row">
              <Button key="enhance" label="Enhance" hotkey="e" variant="primary" onPress={() => enhanceLater($)} />
              <Text> </Text>
              <Button key="send" label="Send" hotkey="s" onPress={() => sendLater($)} />
            </Box>
          )}
        </Box>
        {lowerLabel !== undefined && <Button key="lower" label={lowerLabel} hotkey="b" onPress={() => setView($, lower(current))} />}
        {lowerLabel !== undefined && raiseLabel !== undefined && <Text> </Text>}
        {raiseLabel !== undefined && <Button key="raise" label={raiseLabel} hotkey="v" onPress={() => setView($, raise(current))} />}
      </Box>
    )
    const order = await (bandOrder ??= readBandOrder($).catch(() => []))
    return stackBands(rest, NAME, band, 'below', order)
  })

  // Claude Code 2.1.323+: the engine stacks each plugin's row. The view hides dashboard rows,
  // rows that would make the band scroll go, then the band order sorts what is left.
  on('ui.render', { component: 'AbovePromptList' }, async ($, e, next) => {
    bandOrder ??= readBandOrder($).catch(() => [])
    const shown = rowsThatFit(visibleRows(e.props.rows, await read($, view)), e.props.maxRows, e.surface === 'desktop')
    const rows = orderRows(shown, await bandOrder) ?? shown
    return next(rows === e.props.rows ? e : { ...e, props: { ...e.props, rows } })
  })
}

// Shows the view now and keeps it for the next session.
async function setView($: EngineInterface, wanted: BandView): Promise<void> {
  await update($, view, () => wanted)
  await $.store.set('view', wanted)
}

// A press hook has 10 s of its own time, and a model call made through the drawing's `$`
// is not paused out of it. The work runs on a timer instead, outside the press.
function enhanceLater($: EngineInterface): void {
  $.clock.after(0, () => {
    void enhanceDraft($).catch(err => reportError($, err))
  })
}

function sendLater($: EngineInterface): void {
  $.clock.after(0, () => {
    void sendDraft($).catch(err => reportError($, err))
  })
}

function reportError($: EngineInterface, err: unknown): void {
  $.ui.toast(`Prompt Enhancer: ${err instanceof Error ? err.message : String(err)}`)
}

export function pickModel(value: unknown): string {
  return typeof value === 'string' && (MODELS as readonly string[]).includes(value) ? value : 'sonnet'
}

// Rewrites the draft in the box, unless the person changed it meanwhile.
async function enhanceDraft($: EngineInterface): Promise<void> {
  if ((await read($, status)) === 'working') return
  const box = await $.prompt.read()
  const idea = box.text.trim()
  if (idea === '') {
    $.ui.toast('Escribe primero una idea corta en la caja.')
    return
  }
  const result = await enhance($, idea)
  if (!result.ok) {
    $.ui.toast(`Prompt Enhancer: ${result.error}`)
    return
  }
  const now = await $.prompt.read()
  if (now.text.trim() !== idea) {
    $.ui.toast('Cambiaste el borrador mientras se mejoraba: no lo sobrescribí. Pulsa Enhance otra vez.')
    return
  }
  const filled = await $.prompt.fill({ text: result.text, mode: 'replace' })
  $.ui.toast(filled.isFilled ? 'Prompt mejorado: revísalo y pulsa Send o Enter.' : 'No pude escribir en la caja del prompt.')
}

// Submits the draft as typed, then empties the box. Puts it back if the submit is refused.
async function sendDraft($: EngineInterface): Promise<void> {
  const box = await $.prompt.read()
  const text = box.text.trim()
  if (text === '') {
    $.ui.toast('La caja está vacía.')
    return
  }
  await $.prompt.fill({ text: '', mode: 'replace' })
  try {
    await $.prompt.submit({ text, asUser: true })
  } catch (err) {
    await $.prompt.fill({ text: box.text, mode: 'replace' })
    $.ui.toast(`No se pudo enviar: ${err instanceof Error ? err.message : String(err)}`)
  }
}

type Enhanced = { ok: true; text: string } | { ok: false; error: string }

export async function enhance($: EngineInterface, rawIdea: string): Promise<Enhanced> {
  const idea = rawIdea.slice(0, MAX_IDEA_CHARS)
  await update($, status, () => 'working')
  try {
    const [root, repo, commands, messages] = await Promise.all([
      $.session.root().catch(() => ''),
      $.session.repo().catch(() => null),
      $.command.list().catch(() => []),
      $.session.messages().catch(() => []),
    ])
    const claudeMd = await readProjectMemory($, root)
    const skills = commands
      .filter(c => c.source !== 'builtin')
      .slice(0, MAX_SKILLS)
      .map(c => `/${c.name}: ${oneLine(c.description).slice(0, MAX_SKILL_DESC_CHARS)}`)
    const recent = messages
      .filter(m => m.text.trim() !== '')
      .slice(-RECENT_MESSAGES)
      .map(m => `[${m.role === 'user' ? 'person' : 'assistant'}] ${m.text.slice(0, RECENT_MESSAGE_CHARS)}`)

    const r = await $.model.complete({
      model,
      maxTokens: MAX_TOKENS,
      timeoutMs: TIMEOUT_MS,
      system: SYSTEM,
      prompt: [
        // Fixed between calls in a session: cached, so a second Enhance reads it cheaply.
        { text: `<available_skills>\n${skills.join('\n') || '(none listed)'}\n</available_skills>`, cache: true },
        {
          text: [
            `<project>\nroot: ${root || 'unknown'}\nrepo: ${repo?.name ?? repo?.remote ?? 'none'}\n${claudeMd ? `CLAUDE.md:\n${claudeMd}` : 'No CLAUDE.md found.'}\n</project>`,
            `<recent_conversation>\n${recent.join('\n') || '(new session)'}\n</recent_conversation>`,
            `<idea>\n${idea}\n</idea>`,
            'Rewrite the idea into the complete prompt now. Output the prompt only.',
          ].join('\n\n'),
        },
      ],
    })
    if (!r.isAnswered) return { ok: false, error: failure(r.reason) }
    const text = cleanOutput(r.text)
    return text === '' ? { ok: false, error: 'el modelo no devolvió texto.' } : { ok: true, text }
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) }
  } finally {
    await update($, status, () => 'idle')
  }
}

async function readProjectMemory($: EngineInterface, root: string): Promise<string> {
  if (!root) return ''
  for (const name of ['CLAUDE.md', '.claude/CLAUDE.md', 'AGENTS.md']) {
    const path = `${root.replace(/\/+$/, '')}/${name}`
    const exists = await $.fs.exists(path).catch(() => false)
    if (exists) return (await $.fs.read(path).catch(() => '')).slice(0, MAX_CLAUDE_MD_CHARS)
  }
  return ''
}

function failure(reason: string): string {
  if (reason === 'aborted') return 'tardó demasiado; inténtalo de nuevo.'
  if (reason === 'empty-reply') return 'el modelo no devolvió texto.'
  return `la llamada al modelo falló (${reason}).`
}

// Strips a fence the model wrapped the whole prompt in, and stray preambles.
export function cleanOutput(text: string): string {
  let out = text.trim()
  const fenced = /^```[a-z]*\n([\s\S]*?)\n```$/i.exec(out)
  if (fenced?.[1] !== undefined) out = fenced[1].trim()
  return out.replace(/^(here(?:'s| is) (?:the|your) (?:rewritten |improved )?prompt:?|aquí (?:está|tienes) (?:el|tu) prompt(?: mejorado)?:?)\s*/i, '').trim()
}

function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

async function readBandOrder($: EngineInterface): Promise<string[]> {
  const file = bandsFile(await $.env.get('CLAUDE_CONFIG_DIR'), await $.env.get('HOME'))
  return file && (await $.fs.exists(file)) ? parseOrder(await $.fs.read(file)) : []
}

const SYSTEM = [
  'You rewrite a person\'s short idea into a complete prompt for Claude Code, the agentic coding assistant working in their project.',
  'Output ONLY the rewritten prompt, ready to send, in the SAME language as the idea (a Spanish idea gives a Spanish prompt). No preamble, no closing remarks, no fence around the whole prompt.',
  'Use these short sections, with bold labels in the idea\'s language:',
  '1. Task: what to do, concrete, in one short paragraph. Keep the person\'s intent; do not widen the scope.',
  '2. Skills: the 1 to 4 skills or slash commands from <available_skills> that fit this task, written as /name, each with a short clause on why. Only names that appear in that list. Leave the section out when none fits.',
  '3. Context: what matters from <project> and <recent_conversation>: stack, files, conventions, constraints. Never invent files, paths or facts that are not given; when something is unknown, say what Claude should inspect first.',
  '4. Ask me before starting: the 2 to 4 key decisions Claude must ask the person before working. Real, task-specific choices only.',
  '5. Expected result: what the finished result looks like and how to verify it (tests to run, commands, files changed, what to report).',
  'Keep the whole prompt under 350 words.',
].join('\n')
