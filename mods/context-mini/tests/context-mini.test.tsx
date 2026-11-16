import { expect, mock, test } from 'claude-code/testing'

import { nextMode, resetBandOrder } from '../hooks/register'

const BAND = {
  plugin: 'context-mini',
  component: 'AbovePrompt',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 20, bodyColumns: 120, scroll: { offset: 0, bodyRows: 20 }, view: {} },
} as const

const BREAKDOWN = {
  categories: [
    { name: 'System prompt', tokens: 11_000, color: 'x', kind: 'used' },
    { name: 'Messages', tokens: 239_000, color: 'x', kind: 'used' },
    { name: 'Free space', tokens: 641_000, color: 'x', kind: 'free' },
  ],
  totalTokens: 326_000,
  rawMaxTokens: 1_000_000,
  percentage: 33,
  autoCompactThreshold: 967_000,
  isAutoCompactEnabled: true,
}

// Stands for the engine: a store and a context breakdown.
function engine(on: any) {
  resetBandOrder()
  mock.store(on)
  on('session.start', (_$: any, e: any) => ({ sessionId: 's', cwd: e.cwd }))
  on('command.register', () => ({ value: { command: 'contexto' } }))
  on('command.run', () => ({ text: '' }))
  on('env.get', () => ({ value: undefined }))
  on('fs.exists', () => ({ value: false }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { tokens: 326_000, window: 1_000_000, percent: 33, breakdown: BREAKDOWN }, rateLimits: [] } }))
  on('ui.render', ($: any, e: any) => {
    const { Text } = $.ui.resolve(e)
    return <Text>above</Text>
  })
}

const settle = () => new Promise(done => (globalThis as any).setTimeout(done, 20))

test('mini is one short row; detalle adds the breakdown below it', async ($, on) => {
  engine(on)
  await $.session.start({ surface: 'terminal', isInteractive: true, cwd: '/w' })
  await settle()

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    expect(await ui.find({ type: 'Text', text: /^Contexto$/ })).toBeDefined()
    const row = await ui.find({ type: 'Text', text: /326k\/1M/ })
    expect(row?.text).toContain('33%')
    expect(row?.text).toContain('━')
    expect(row?.text).not.toContain('compacta')
    expect(await ui.find({ type: 'Text', text: /messages/ })).toBeUndefined()
    await ui.unmount()
  }

  await ($.command.run as any)({ command: 'contexto', args: 'detalle' })
  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /messages/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /auto-compacta al llegar a 967k/ })).toBeDefined()
  await ui.unmount()
})

test('/contexto toggles and names modes', () => {
  expect(nextMode('', 'mini')).toBe('detalle')
  expect(nextMode('', 'detalle')).toBe('mini')
  expect(nextMode('off', 'mini')).toBe('off')
  expect(nextMode('on', 'off')).toBe('mini')
})
