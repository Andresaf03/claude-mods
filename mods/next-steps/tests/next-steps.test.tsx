import { expect, mock, test } from 'claude-code/testing'

import { parseSteps, resetBandOrder } from '../hooks/register'

const BAND = {
  plugin: 'next-steps',
  component: 'AbovePrompt',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 120, scroll: { offset: 0, bodyRows: 10 }, view: {} },
} as const

const REPLY = 'Probar el nuevo diseño\nRevisar el desglose del contexto\nQuitar blast-radius'

// Stands for the engine: a session, a model that suggests three prompts, and other bands below.
function engine(on: any) {
  resetBandOrder()
  mock.store(on)
  on('env.get', () => ({ value: undefined }))
  on('fs.exists', () => ({ value: false }))
  on('session.start', (_$: any, e: any) => ({ sessionId: 's', cwd: e.cwd }))
  on('turn.start', (_$: any, e: any) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  on('agent.list', () => ({ value: [] }))
  on('session.messages', () => ({ value: [{ role: 'user', text: 'pule los mods', toolUses: [] }] }))
  on('model.complete', () => ({ value: { isAnswered: true, text: REPLY, usage: { input_tokens: 1, output_tokens: 1 } } }))
  on('ui.render', ($: any, e: any) => {
    const { Text } = $.ui.resolve(e)
    return <Text>below</Text>
  })
}

const settle = () => new Promise(done => (globalThis as any).setTimeout(done, 20))

test('the suggestions sit one per row under one Next label, on every surface', async ($, on) => {
  engine(on)
  await $.session.start({ surface: 'terminal', isInteractive: true, cwd: '/w' })
  await $.turn.start({ text: 'pule los mods', turnId: 't1' })
  await $.turn.complete({ reason: 'answer', answer: 'Listo: alineé las bandas y dejé el contexto en una línea.', durationMs: 1, isAborted: false, turnId: 't1' } as any)
  await settle()

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    expect(await ui.find({ type: 'Text', text: /^Next$/ })).toBeDefined()
    for (const n of ['1', '2', '3']) expect(await ui.find({ type: 'Text', text: new RegExp(`^${n}$`) })).toBeDefined()
    expect((await ui.find({ type: 'Text', text: /^Probar/ }))?.text).toBe('Probar el nuevo diseño')
    expect((await ui.find({ type: 'Text', text: /^Quitar/ }))?.text).toContain('0 ocultar')
    await ui.unmount()
  }
})

test('the model reply is cleaned into at most three lines', () => {
  expect(parseSteps('1. Uno\n- Dos\n* Tres\nCuatro')).toEqual(['Uno', 'Dos', 'Tres'])
})
