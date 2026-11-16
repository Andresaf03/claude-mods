import { expect, mock, test } from 'claude-code/testing'

import { cleanOutput } from '../hooks/register'

const BAND = {
  plugin: 'prompt-enhancer',
  component: 'AbovePrompt',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 120, scroll: { offset: 0, bodyRows: 10 }, view: {} },
} as const

const REWRITE = '**Tarea:** Agregar validación al login.\n\n**Resultado esperado:** tests pasan.'

// Stands for the engine beneath the mod: a prompt box, a model and the session.
function engine(on: any, draft: { text: string }, seen: { prompt: string }) {
  mock.store(on)
  const clock = mock.clock(on)
  on('session.start', (_$: any, e: any) => ({ sessionId: 's', cwd: e.cwd }))
  on('command.register', () => ({ value: { command: 'enhance' } }))
  on('command.list', () => ({ value: [{ name: 'tdd', description: 'Test-driven development', source: 'plugin' }] }))
  on('session.root', () => ({ value: '/work' }))
  on('session.repo', () => ({ value: null }))
  on('session.messages', () => ({ value: [] }))
  on('env.get', () => ({ value: undefined }))
  on('fs.exists', () => ({ value: false }))
  on('prompt.read', () => ({ value: { text: draft.text, cursor: draft.text.length } }))
  on('prompt.fill', (_$: any, e: any) => {
    draft.text = e.text
    return { isFilled: true, text: e.text, cursor: e.text.length }
  })
  on('model.complete', (_$: any, e: any) => {
    seen.prompt = e.prompt
    return { value: { isAnswered: true, text: REWRITE, usage: { input_tokens: 1, output_tokens: 1 } } }
  })
  on('ui.render', ($: any, e: any) => {
    const { Text } = $.ui.resolve(e)
    return <Text>below</Text>
  })
  return clock
}

test('Enhance rewrites the draft in the box and lists the skills to the model', async ($, on) => {
  const draft = { text: 'validar login' }
  const seen = { prompt: '' }
  const clock = engine(on, draft, seen)
  await $.session.start({ surface: 'terminal', isInteractive: true, cwd: '/work' })

  for (const surface of ['terminal', 'desktop'] as const) {
    draft.text = 'validar login'
    const ui = await $.ui.mount({ ...BAND, surface })
    await ui.press({ key: 'enhance' })
    await clock.settle() // the work runs on a timer, outside the press
    expect(draft.text).toBe(REWRITE)
    expect(seen.prompt).toContain('/tdd')
    expect(seen.prompt).toContain('validar login')
    await ui.unmount()
  }
})

test('/enhance off hides the buttons and /enhance on brings them back', async ($, on) => {
  engine(on, { text: '' }, { prompt: '' })
  on('command.run', () => ({ text: '' }))
  await $.session.start({ surface: 'terminal', isInteractive: true, cwd: '/work' })

  await ($.command.run as any)({ command: 'enhance', args: 'off' })
  const hidden = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await hidden.find({ key: 'enhance' })).toBeUndefined()
  await hidden.unmount()

  await ($.command.run as any)({ command: 'enhance', args: 'on' })
  const shown = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await shown.find({ key: 'enhance' })).toBeDefined()
  await shown.unmount()
})

test('a fence around the whole answer is stripped', () => {
  expect(cleanOutput('```markdown\n**Tarea:** x\n```')).toBe('**Tarea:** x')
})
