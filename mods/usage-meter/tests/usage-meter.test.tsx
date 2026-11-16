import { expect, mock, test } from 'claude-code/testing'

import { clockTime, filledCells, parseOffset, resetBandOrder, resetNote, rowsFor, shortCountdown } from '../hooks/register'

const BAND = {
  plugin: 'usage-meter',
  component: 'AbovePrompt',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: 120, scroll: { offset: 0, bodyRows: 10 }, view: {} },
} as const

const NOW = Date.parse('2026-11-08T21:00:00Z') // 15:00 in Mexico City (UTC-6)
const CDMX = -360
const SNAP = {
  rateLimits: [
    { kind: 'seven_day', percentUsed: 18, resetsAt: '2026-11-09T15:00:00Z' },
    { kind: 'five_hour', percentUsed: 53, resetsAt: '2026-11-08T23:35:00Z' },
  ],
  costUsd: 13.06,
}

test('5h first with a countdown, 7d with the day and local time', () => {
  const rows = rowsFor(SNAP, NOW, CDMX)
  expect(rows.map(r => r.label)).toEqual(['5h', '7d'])
  expect(rows[0]?.note).toBe('2h35m')
  expect(rows[1]?.note).toBe('lun 09:00')
  expect(rows[0]?.filled).toBe(5)
})

test('the small rules', () => {
  expect(parseOffset('-0600\n')).toBe(-360)
  expect(parseOffset('+0530')).toBe(330)
  expect(clockTime(NOW, CDMX)).toBe('15:00')
  expect(shortCountdown(35 * 60_000)).toBe('35m')
  expect(shortCountdown(2 * 3_600_000)).toBe('2h')
  expect(shortCountdown(26 * 3_600_000)).toBe('1d2h')
  expect(filledCells(0)).toBe(0)
  expect(filledCells(1)).toBe(1)
  expect(filledCells(100)).toBe(10)
  expect(resetNote('seven_day', Date.parse('2026-11-08T23:00:00Z'), NOW, CDMX)).toBe('17:00')
})

test('both windows and the cost share one row, on every surface', async ($, on) => {
  resetBandOrder()
  mock.store(on)
  on('env.get', () => ({ value: undefined }))
  on('fs.exists', () => ({ value: false }))
  on('clock.now', () => ({ value: NOW }))
  on('state.get', (_$: any, e: any) => {
    if (e.key === 'snapshot') return { value: { value: SNAP, version: 1 } }
    return { value: { value: undefined, version: 0 } }
  })
  on('ui.render', ($: any, e: any) => {
    const { Text } = $.ui.resolve(e)
    return <Text>below</Text>
  })
  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface })
    expect(await ui.find({ type: 'Text', text: /^5h$/ })).toBeDefined()
    const row = (await ui.find({ type: 'Text', text: /53%/ }))?.text ?? ''
    expect(row).toContain('7d')
    expect(row).toContain('18%')
    expect(row).toContain('$13.06')
    expect(row).not.toContain('reinicia')
    await ui.unmount()
  }
})
