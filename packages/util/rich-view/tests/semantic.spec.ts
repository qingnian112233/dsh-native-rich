import { describe, expect, it } from 'vitest'
import {
  MAX_CODE_LANGUAGE_LENGTH, MAX_CODE_LENGTH, MAX_CODE_TITLE_LENGTH, MAX_METRIC_ITEMS,
  MAX_PROGRESS_UNIT_LENGTH, MAX_PROGRESS_VALUE, MAX_TABLE_CAPTION_LENGTH, MAX_TABLE_CELL_LENGTH,
  MAX_TABLE_COLUMNS, MAX_TABLE_ROWS, MAX_TASK_ITEMS, MAX_TIMELINE_ITEMS, MAX_TIMELINE_TEXT_LENGTH,
  MAX_TIMELINE_TIME_LENGTH, MAX_TITLE_LENGTH, compileRichView, summarizeRichView,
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

function extended(): RichInput {
  return {
    title: '发布复盘',
    blocks: [
      { kind: 'progress', label: '迁移进度', value: 68, unit: '%', tone: 'success' },
      { kind: 'progress', label: '兼容性检查', value: 100 },
      { kind: 'code', language: 'TypeScript', title: '示例', code: '  const answer = 42\n  console.log(answer)\n' },
      { kind: 'table', caption: '季度收入', columns: ['季度', '收入', '同比'], rows: [['Q1', '120', '+8%'], ['Q2', '', '—']] },
      { kind: 'timeline', items: [{ time: '09:00', title: '立项', text: '确认范围', tone: 'success', done: true }, { time: '14:30', title: '评审' }] },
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
    ['duplicate choice id', (v: RichInput) => { v.blocks = [...v.blocks, { kind: 'choice', id: 'next-step', question: 'Again?', options: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }] }] }, 'duplicate'],
    ['empty options', (v: RichInput) => { v.blocks = [{ kind: 'choice', id: 'pick', question: 'Pick', options: [] }] }, 'options'],
    ['duplicate option id', (v: RichInput) => { v.blocks = [{ kind: 'choice', id: 'pick', question: 'Pick', options: [{ id: 'same', label: 'A' }, { id: 'same', label: 'B' }] }] }, 'duplicate'],
    ['non-finite metric', (v: RichInput) => { v.blocks = [{ kind: 'metrics', items: [{ label: 'bad', value: Number.NaN }] }] }, 'value'],
    ['empty metrics', (v: RichInput) => { v.blocks = [{ kind: 'metrics', items: [] }] }, 'items'],
  ])('rejects %s', (_label, mutate, expected) => {
    const input = base()
    mutate(input)
    expect(() => compileRichView(input)).toThrowError(new RegExp(expected, 'i'))
  })

  it('compiles progress, code, table and timeline blocks with normalized defaults', () => {
    const view = compileRichView(extended())
    expect(view.blocks.map(block => block.kind)).toEqual(['progress', 'progress', 'code', 'table', 'timeline'])
    expect(view.blocks[0]).toEqual({ kind: 'progress', label: '迁移进度', value: 68, unit: '%', tone: 'success' })
    expect(view.blocks[1]).toEqual({ kind: 'progress', label: '兼容性检查', value: 100, unit: '%', tone: 'info' })
    expect(view.blocks[2]).toEqual({ kind: 'code', language: 'TypeScript', title: '示例', code: '  const answer = 42\n  console.log(answer)\n' })
    expect(view.blocks[3]).toEqual({
      kind: 'table', caption: '季度收入', columns: ['季度', '收入', '同比'], rows: [['Q1', '120', '+8%'], ['Q2', '', '—']],
    })
    expect(view.blocks[4]).toEqual({
      kind: 'timeline',
      items: [
        { time: '09:00', title: '立项', text: '确认范围', tone: 'success', done: true },
        { time: '14:30', title: '评审', tone: 'info', done: false },
      ],
    })
    expect(Object.isFrozen(view.blocks[4])).toBe(true)
  })

  it('drops model-supplied style and markup fields from the compiled document', () => {
    const view = compileRichView({
      title: '样式过滤',
      blocks: [{ kind: 'summary', text: '完成', style: 'color:red', css: '.x{}', html: '<b>x</b>', className: 'evil' }],
    })
    expect(view.blocks[0]).toEqual({ kind: 'summary', text: '完成', tone: 'info' })
    expect(JSON.stringify(view)).not.toContain('color:red')
    expect(JSON.stringify(view)).not.toContain('<b>')
    expect(JSON.stringify(view)).not.toContain('evil')
  })

  it('summarizes the new blocks without replaying their content', () => {
    const summary = summarizeRichView(compileRichView(extended()))
    expect(summary).toBe('Presented rich view: 2 progress, 1 code, 1 table, 2 timeline items')
    expect(summary).not.toContain('console.log')
  })

  it('accepts exact documented ceilings for the new blocks', () => {
    const input: RichInput = {
      title: '边界',
      blocks: [
        { kind: 'progress', label: 'p', value: 0 },
        { kind: 'progress', label: 'p', value: MAX_PROGRESS_VALUE, unit: 'u'.repeat(MAX_PROGRESS_UNIT_LENGTH) },
        { kind: 'code', language: 'a'.repeat(MAX_CODE_LANGUAGE_LENGTH), title: 't'.repeat(MAX_CODE_TITLE_LENGTH), code: 'x'.repeat(MAX_CODE_LENGTH) },
        {
          kind: 'table',
          caption: 'c'.repeat(MAX_TABLE_CAPTION_LENGTH),
          columns: Array.from({ length: MAX_TABLE_COLUMNS }, (_, i) => `c${i}`),
          rows: Array.from({ length: MAX_TABLE_ROWS }, () => Array.from({ length: MAX_TABLE_COLUMNS }, () => 'x'.repeat(MAX_TABLE_CELL_LENGTH))),
        },
        {
          kind: 'timeline',
          items: Array.from({ length: MAX_TIMELINE_ITEMS }, (_, i) => ({
            time: 't'.repeat(MAX_TIMELINE_TIME_LENGTH), title: `t${i}`, text: 'x'.repeat(MAX_TIMELINE_TEXT_LENGTH),
          })),
        },
      ],
    }
    const view = compileRichView(input)
    expect(view.blocks.map(block => block.kind)).toEqual(['progress', 'progress', 'code', 'table', 'timeline'])
    expect(view.blocks[1]).toMatchObject({ kind: 'progress', value: MAX_PROGRESS_VALUE, unit: 'u'.repeat(MAX_PROGRESS_UNIT_LENGTH) })
  })

  it.each([
    ['progress above 100', { kind: 'progress', label: 'p', value: 101 }, 'between 0 and 100'],
    ['progress below 0', { kind: 'progress', label: 'p', value: -1 }, 'between 0 and 100'],
    ['non-finite progress', { kind: 'progress', label: 'p', value: Number.NaN }, 'finite'],
    ['blank progress label', { kind: 'progress', label: ' ', value: 10 }, 'label'],
    ['overlong progress unit', { kind: 'progress', label: 'p', value: 10, unit: 'u'.repeat(MAX_PROGRESS_UNIT_LENGTH + 1) }, 'unit'],
    ['blank code', { kind: 'code', code: '   ' }, 'code'],
    ['overlong code', { kind: 'code', code: 'x'.repeat(MAX_CODE_LENGTH + 1) }, 'code'],
    ['unsupported language characters', { kind: 'code', language: '<script>', code: 'ok' }, 'language'],
    ['overlong code title', { kind: 'code', title: 't'.repeat(MAX_CODE_TITLE_LENGTH + 1), code: 'ok' }, 'title'],
    ['table without columns', { kind: 'table', columns: [], rows: [['a']] }, 'columns'],
    ['table without rows', { kind: 'table', columns: ['a'], rows: [] }, 'rows'],
    ['table with ragged row', { kind: 'table', columns: ['a', 'b'], rows: [['only']] }, 'rows\\[0\\]'],
    ['table with non-text cell', { kind: 'table', columns: ['a'], rows: [[1]] }, 'rows\\[0\\]\\[0\\]'],
    ['table with overlong cell', { kind: 'table', columns: ['a'], rows: [['x'.repeat(MAX_TABLE_CELL_LENGTH + 1)]] }, 'rows\\[0\\]\\[0\\]'],
    ['table with too many columns', {
      kind: 'table',
      columns: Array.from({ length: MAX_TABLE_COLUMNS + 1 }, (_, i) => `c${i}`),
      rows: [Array.from({ length: MAX_TABLE_COLUMNS + 1 }, () => 'x')],
    }, 'columns'],
    ['table with too many rows', {
      kind: 'table', columns: ['a'], rows: Array.from({ length: MAX_TABLE_ROWS + 1 }, () => ['x']),
    }, 'rows'],
    ['empty timeline', { kind: 'timeline', items: [] }, 'items'],
    ['timeline with non-boolean done', { kind: 'timeline', items: [{ time: 'now', title: 'x', done: 'yes' }] }, 'done'],
    ['timeline with blank time', { kind: 'timeline', items: [{ time: ' ', title: 'x' }] }, 'time'],
    ['timeline with blank title', { kind: 'timeline', items: [{ time: 'now', title: ' ' }] }, 'title'],
    ['timeline with overlong text', { kind: 'timeline', items: [{ time: 'now', title: 'x', text: 'x'.repeat(MAX_TIMELINE_TEXT_LENGTH + 1) }] }, 'text'],
  ])('rejects %s', (_label, block, expected) => {
    expect(() => compileRichView({ title: '坏数据', blocks: [block] })).toThrowError(new RegExp(expected, 'i'))
  })
})
