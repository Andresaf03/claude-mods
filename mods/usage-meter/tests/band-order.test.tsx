import { expect, mock, test } from 'claude-code/testing'

import { resetBandOrder } from '../hooks/register'

// Claude Code 2.1.323+ stacks one row per plugin itself and hands the rows to an
// `AbovePromptList` hook: the band order file must sort them there.
test('the band order file sorts the rows the engine stacks', async ($, on) => {
  resetBandOrder()
  mock.store(on)
  on('env.get', (_$: any, e: any) => ({ value: e.name === 'HOME' ? '/home/me' : undefined }))
  on('fs.exists', (_$: any, e: any) => ({ value: e.path === '/home/me/.claude/claude-code-mods/bands.json' }))
  on('fs.read', () => ({ value: JSON.stringify({ order: ['where-am-i', 'next-steps', 'usage-meter', 'context-mini', 'prompt-enhancer'] }) }))
  let stacked: string[] = []
  on('ui.render', { component: 'AbovePromptList' }, ($: any, e: any) => {
    stacked = e.props.rows.map((r: { plugin: string }) => r.plugin)
    const { Text } = $.ui.resolve(e)
    return <Text>band</Text>
  })

  const row = (plugin: string) => ({ plugin, tree: { type: 'Text', props: {}, children: [plugin] } })
  await ($.ui.render as any)({
    surface: 'desktop',
    component: 'AbovePromptList',
    requestId: 'band',
    props: {
      rows: [row('prompt-enhancer'), row('context-mini'), row('where-am-i'), row('next-steps'), row('usage-meter')],
      hasSurvey: false,
      isCollapsed: false,
      isWorking: false,
      maxRows: 20,
      bodyColumns: 120,
      scroll: { offset: 0, bodyRows: 20 },
      view: {},
    },
  })

  expect(stacked).toEqual(['where-am-i', 'next-steps', 'usage-meter', 'context-mini', 'prompt-enhancer'])
})
