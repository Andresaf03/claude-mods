import { expect, test } from 'claude-code/testing'

const BAND = {
  plugin: 'prompt-enhancer',
  component: 'AbovePrompt',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 120, scroll: { offset: 0, bodyRows: 10 }, view: {} },
} as const

const DASHBOARD = ['mission-control', 'where-am-i', 'next-steps', 'usage-meter', 'context-mini', 'prompt-enhancer']
const FOREIGN = 'otro-mod'

// Stands for the engine beneath the mod. `stacked` holds the plugins of the rows the band ends up stacking.
function engine(on: any, stored: Record<string, unknown> = {}) {
  const store = { ...stored }
  const seen = { stacked: [] as string[] }
  on('session.start', (_$: any, e: any) => ({ sessionId: 's', cwd: e.cwd }))
  on('command.register', (_$: any, e: any) => ({ value: { command: e.name } }))
  on('store.get', (_$: any, e: any) => ({ value: store[e.key] }))
  on('store.set', (_$: any, e: any) => {
    store[e.key] = e.value
    return { value: undefined }
  })
  on('env.get', () => ({ value: undefined }))
  on('fs.exists', () => ({ value: false }))
  // The band's arrangement is heard only by a hook that names it.
  on('ui.render', { component: 'AbovePromptList' }, ($: any, e: any, next: any) => {
    seen.stacked = e.props.rows.map((r: { plugin: string }) => r.plugin)
    return next(e) // the engine stacks the rows: a mounted band stays drawn
  })
  on('ui.render', ($: any, e: any) => {
    const { Text } = $.ui.resolve(e)
    return <Text>below</Text>
  })
  return { store, seen }
}

type Row = { plugin: string; tree: unknown }

// Hands the band every dashboard row plus another plugin's, the way the engine does,
// with room for all of them unless `maxRows` says otherwise.
async function stack($: any, rows: Row[] = [...DASHBOARD, FOREIGN].map(oneLine), maxRows = 60, surface = 'desktop') {
  await $.ui.render({
    surface,
    component: 'AbovePromptList',
    requestId: 'band',
    props: { ...BAND.props, maxRows, scroll: { offset: 0, bodyRows: maxRows }, rows },
  })
}

const text = (words: string) => ({ type: 'Text', props: {}, children: [words] })
const oneLine = (plugin: string): Row => ({ plugin, tree: text(plugin) })
const lines = (plugin: string, n: number): Row => ({
  plugin,
  tree: { type: 'Box', props: { flexDirection: 'column' }, children: Array.from({ length: n }, (_, i) => ({ type: 'Box', props: { flexDirection: 'row' }, children: [text(`${plugin} ${i}`)] })) },
})
const buttons: Row = {
  plugin: 'prompt-enhancer',
  tree: { type: 'Box', props: { flexDirection: 'row' }, children: [{ type: 'Button', props: { key: 'enhance', label: 'Enhance' } }] },
}
// The dashboard as the screenshot shows it: Agentes, Goal/Now/Tú, three next steps, usage, context, buttons.
const FULL: Row[] = [oneLine('mission-control'), lines('where-am-i', 3), lines('next-steps', 3), oneLine('usage-meter'), oneLine('context-mini'), buttons]

test('each press lowers or raises the dashboard and leaves other plugins alone', async ($, on) => {
  const { seen } = engine(on)
  await $.session.start({ surface: 'desktop', isInteractive: true, cwd: '/work' })
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })

  await stack($)
  expect(seen.stacked).toEqual([...DASHBOARD, FOREIGN])

  await ui.press({ key: 'lower' })
  await stack($)
  expect(seen.stacked).toEqual(['where-am-i', 'usage-meter', 'prompt-enhancer', FOREIGN])

  await ui.press({ key: 'lower' })
  await stack($)
  expect(seen.stacked).toEqual(['prompt-enhancer', FOREIGN])
  expect(await ui.find({ key: 'lower' })).toBeUndefined()

  await ui.press({ key: 'raise' })
  await ui.press({ key: 'raise' })
  await stack($)
  expect(seen.stacked).toEqual([...DASHBOARD, FOREIGN])
  expect(await ui.find({ key: 'raise' })).toBeUndefined()
  await ui.unmount()
})

test('the view buttons stay while Claude works, without Enhance and Send', async ($, on) => {
  engine(on)
  await $.session.start({ surface: 'desktop', isInteractive: true, cwd: '/work' })

  const ui = await $.ui.mount({ ...BAND, props: { ...BAND.props, isWorking: true }, surface: 'desktop' })
  expect(await ui.find({ key: 'lower' })).toBeDefined()
  expect(await ui.find({ key: 'enhance' })).toBeUndefined()
  expect(await ui.find({ key: 'send' })).toBeUndefined()
  await ui.unmount()
})

test('/enhance off hides Enhance and Send but keeps the view buttons', async ($, on) => {
  engine(on)
  await $.session.start({ surface: 'terminal', isInteractive: true, cwd: '/work' })
  await ($.command.run as any)({ command: 'enhance', args: 'off' })

  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await ui.find({ key: 'enhance' })).toBeUndefined()
  expect(await ui.find({ key: 'lower' })).toBeDefined()
  await ui.unmount()
})

test('the view chosen in an earlier session comes back', async ($, on) => {
  const { seen } = engine(on, { view: 'oculto' })
  await $.session.start({ surface: 'desktop', isInteractive: true, cwd: '/work' })

  await stack($)
  expect(seen.stacked).toEqual(['prompt-enhancer', FOREIGN])
})

test('a pressed view is saved for the next session', async ($, on) => {
  const { store } = engine(on)
  await $.session.start({ surface: 'desktop', isInteractive: true, cwd: '/work' })
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })

  await ui.press({ key: 'lower' })
  expect(store.view).toBe('compacto')
  await ui.unmount()
})

test('/tablero lowers one step, or goes straight to the view it names', async ($, on) => {
  const { seen } = engine(on)
  await $.session.start({ surface: 'desktop', isInteractive: true, cwd: '/work' })
  const tablero = (args: string) => ($.command.run as any)({ command: 'tablero', args })

  expect((await tablero('')).text).toContain('compacto')
  await stack($)
  expect(seen.stacked).toEqual(['where-am-i', 'usage-meter', 'prompt-enhancer', FOREIGN])

  await tablero('oculto')
  await tablero('') // from oculto it wraps back to completo
  await stack($)
  expect(seen.stacked).toEqual([...DASHBOARD, FOREIGN])

  expect((await tablero('enorme')).text).toContain('completo | compacto | oculto')
})

test('a dashboard taller than the band drops its least needed rows instead of scrolling', async ($, on) => {
  const { seen } = engine(on)
  await $.session.start({ surface: 'desktop', isInteractive: true, cwd: '/work' })

  await stack($, FULL, 40)
  expect(seen.stacked).toEqual(DASHBOARD)

  await stack($, FULL, 17) // a short window: the agents row goes first
  expect(seen.stacked).toEqual(['where-am-i', 'next-steps', 'usage-meter', 'context-mini', 'prompt-enhancer'])
})

test('the buttons and other plugins stay however short the band is', async ($, on) => {
  const { seen } = engine(on)
  await $.session.start({ surface: 'desktop', isInteractive: true, cwd: '/work' })

  await stack($, [...FULL, oneLine(FOREIGN)], 3)
  expect(seen.stacked).toEqual(['prompt-enhancer', FOREIGN])
})

test('the terminal puts no gap between rows, so the same dashboard fits in fewer rows', async ($, on) => {
  const { seen } = engine(on)
  await $.session.start({ surface: 'terminal', isInteractive: true, cwd: '/work' })

  await stack($, FULL, 10, 'terminal')
  expect(seen.stacked).toEqual(DASHBOARD)
})
