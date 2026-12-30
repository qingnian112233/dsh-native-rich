import { describe, expect, it } from 'vitest'
import {
  MAX_METRIC_ITEMS, MAX_TASK_ITEMS, MAX_TITLE_LENGTH, compileRichView, summarizeRichView,
  type RichInput,
} from '../src/index.ts'

function base(): RichInput {
  return {
    title: ' 经营周报 ',
    subtitle: '本周结论',
    blocks: [
      { kind: 'summary', text: '增长质量提高。', tone: 'unexpected' as never },
      { kind: 'metrics', items: [{ label: '收入', value: 128, unit: '万元', delta: 12.4 }, { label: '客户', value: 42 }] },
      { kind: 'tasks', items: [{ title: '验证留存', status: 'running', detail: '观察七天' }, { title: '整理数据', status: 'done' }, { title: '发布计划', status: 'pending' }] },
      { kind: 'choice', id: 'next-step', question: '下一步先看什么？', options: [{ id: 'retention', label: '留存' }, { id: 'revenue', label: '收入' }] },
    ],
  }
}

describe('compileRichView', () => {
  it('normalizes the four semantic blocks without accepting layout fields', () => {
    const input = base()
    const view = compileRichView(input)
    expect(view.v).toBe(1)
    expect(view.title).toBe('经营周报')
    expect(view.blocks.map(block => block.kind)).toEqual(['summary', 'metrics', 'tasks', 'choice'])
    expect(view.blocks[0]).toEqual({ kind: 'summary', text: '增长质量提高。', tone: 'info' })
    expect(view.blocks[1]).not.toBe(input.blocks[1])
    expect(Object.isFrozen(view)).toBe(true)
    expect(Object.isFrozen(view.blocks)).toBe(true)
  })

  it('summarizes for the model without echoing the document', () => {
    expect(summarizeRichView(compileRichView(base()))).toBe('Presented rich view: 2 metrics, 3 tasks, 1 choice')
  })

  it('accepts exact documented ceilings', () => {
    const input = base()
    input.title = 'x'.repeat(MAX_TITLE_LENGTH)
    input.blocks = [
      { kind: 'metrics', items: Array.from({ length: MAX_METRIC_ITEMS }, (_, i) => ({ label: `m${i}`, value: i })) },
      { kind: 'tasks', items: Array.from({ length: MAX_TASK_ITEMS }, (_, i) => ({ title: `t${i}`, status: 'pending' })) },
    ]
    expect(compileRichView(input).title).toHaveLength(MAX_TITLE_LENGTH)
  })

  it('normalizes common task-status aliases instead of rejecting a useful view', () => {
    const input = base()
    input.blocks = [{
      kind: 'tasks',
      items: [
        { title: 'a', status: 'in_progress' as never },
        { title: 'b', status: 'in-progress' as never },
        { title: 'c', status: 'completed' as never },
        { title: 'd', status: 'failed' as never },
      ],
    }]
    const tasks = compileRichView(input).blocks[0]
    expect(tasks?.kind).toBe('tasks')
    if (tasks?.kind !== 'tasks') throw new Error('expected tasks')
    expect(tasks.items.map(item => item.status)).toEqual(['running', 'running', 'done', 'blocked'])
  })

  it.each([
    ['blank title', (v: RichInput) => { v.title = '   ' }, 'title'],
    ['overlong title', (v: RichInput) => { v.title = 'x'.repeat(MAX_TITLE_LENGTH + 1) }, 'title'],
    ['too many blocks', (v: RichInput) => { v.blocks = Array.from({ length: 25 }, () => ({ kind: 'summary', text: 'ok' }) as const) }, 'blocks'],
    ['duplicate choice id', (v: RichInput) => { v.blocks.push({ kind: 'choice', id: 'next-step', question: 'Again?', options: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }] }) }, 'duplicate'],
    ['empty options', (v: RichInput) => { v.blocks = [{ kind: 'choice', id: 'pick', question: 'Pick', options: [] }] }, 'options'],
    ['duplicate option id', (v: RichInput) => { v.blocks = [{ kind: 'choice', id: 'pick', question: 'Pick', options: [{ id: 'same', label: 'A' }, { id: 'same', label: 'B' }] }] }, 'duplicate'],
    ['non-finite metric', (v: RichInput) => { v.blocks = [{ kind: 'metrics', items: [{ label: 'bad', value: Number.NaN }] }] }, 'value'],
    ['empty metrics', (v: RichInput) => { v.blocks = [{ kind: 'metrics', items: [] }] }, 'items'],
  ])('rejects %s', (_label, mutate, expected) => {
    const input = base()
    mutate(input)
    expect(() => compileRichView(input)).toThrowError(new RegExp(expected, 'i'))
  })
})
