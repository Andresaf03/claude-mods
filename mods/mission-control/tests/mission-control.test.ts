import { expect, test } from 'claude-code/testing'

import { agentChips } from '../hooks/register'
import type { MissionNode } from '../types'

const node = (n: Partial<MissionNode> & Pick<MissionNode, 'id' | 'kind'>): MissionNode => ({
  parent: null,
  label: n.id,
  family: n.kind,
  status: 'done',
  start: 0,
  ...n,
})

test('the main agent comes first, then subagents with their own tool counts', () => {
  const main = node({ id: 'main', kind: 'main', status: 'running' })
  const list: MissionNode[] = [
    main,
    node({ id: 't1', kind: 'tool', parent: 'main' }),
    node({ id: 't2', kind: 'tool', parent: 'main' }),
    node({ id: 'a1', kind: 'agent', parent: 'main', label: 'Explora el repo', status: 'done', start: 1 }),
    node({ id: 't3', kind: 'tool', parent: 'a1' }),
    node({ id: 'a2', kind: 'agent', parent: 'main', label: 'Revisa el diff con mucho cuidado y detalle', status: 'running', start: 2 }),
  ]
  const chips = agentChips(list, main)
  expect(chips.map(c => c.name)).toEqual(['Principal', 'Revisa el diff con mucho…', 'Explora el repo'])
  expect(chips[0]?.detail).toBe('2 tools')
  expect(chips[2]?.detail).toBe('1 tool ✓')
})

test('past three subagents the rest are counted', () => {
  const agents = [1, 2, 3, 4, 5].map(i => node({ id: `a${i}`, kind: 'agent', start: i }))
  const chips = agentChips(agents, undefined)
  expect(chips.at(-1)?.name).toBe('+2')
})
