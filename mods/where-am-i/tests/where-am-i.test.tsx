import { expect, mock, test } from 'claude-code/testing'

import { resetBandOrder } from '../hooks/register'

const BAND = {
  plugin: 'where-am-i',
  component: 'AbovePrompt',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 120, scroll: { offset: 0, bodyRows: 10 }, view: {} },
} as const

// Stands for the engine: the recap is already held, as after a turn.
function engine(on: any) {
  resetBandOrder()
  mock.store(on)
  on('env.get', () => ({ value: undefined }))
  on('fs.exists', () => ({ value: false }))
  on('state.get', (_$: any, e: any) => {
    if (e.plugin === 'where-am-i' && e.key === 'recap') {
      return { value: { value: { goal: 'Instalar mods', now: 'Puliendo bandas', waiting: '', next: '' }, version: 1 } }
    }
    return { value: { value: undefined, version: 0 } }
  })
  on('ui.render', ($: any, e: any) => {
    const { Text } = $.ui.resolve(e)
    return <Text>below</Text>
  })
}

test('Goal and Now are separate label cells of the same column, on every surface', async ($, on) => {
  engine(on)
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    expect(await ui.find({ type: 'Text', text: /^Goal$/ })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: /^Now$/ })).toBeDefined()
    expect((await ui.find({ type: 'Text', text: /^Instalar mods$/ }))?.text).toBe('Instalar mods')
    await ui.unmount()
  }
})
