import { Context } from '@deepseek-ai/cordis'
import AgentRegistry from '@deepseek-ai/dsh-agent'
import { MemorySessionDataService } from '@deepseek-ai/dsh-agent-loop-testkit'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { ToolCallId } from '@deepseek-ai/dsh-llm'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import * as NativeToolRegistry from '@deepseek-ai/dsh-tool-registry-native'
import { executeToolFixture } from '@deepseek-ai/dsh-tool-testkit'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import { afterEach, describe, expect, it } from 'vitest'
import * as RichMessages from '../src/index.ts'

const cleanups: Array<() => Promise<unknown>> = []
afterEach(async () => {
  for (const cleanup of cleanups.reverse()) await cleanup()
  cleanups.length = 0
})

async function setup() {
  const ctx = new Context()
  cleanups.push(() => ctx.fiber.dispose())
  await ctx.plugin(MemorySessionDataService)
  await ctx.plugin(SessionProjectionRegistry)
  await ctx.plugin(SystemPrompt)
  await ctx.plugin(ToolRuntime)
  await ctx.plugin(NativeToolRegistry)
  await ctx.plugin(AgentRegistry)
  const fiber = ctx.plugin(RichMessages)
  await fiber
  const execute = (callId: string, args: unknown) => executeToolFixture(ctx, {
    signal: new AbortController().signal,
    callId: brandString<ToolCallId>(callId),
    name: 'present_rich',
    arguments: args,
  })
  return { ctx, fiber, execute }
}

const valid = {
  title: '经营周报',
  blocks: [
    { kind: 'summary', text: '增长质量提高。' },
    { kind: 'metrics', items: [{ label: '收入', value: 128, unit: '万元' }, { label: '客户', value: 42 }] },
    { kind: 'choice', id: 'next-step', question: '先看什么？', options: [{ id: 'retention', label: '留存' }, { id: 'revenue', label: '收入' }] },
  ],
}

describe('present_rich', () => {
  it('exposes only semantic blocks and returns a short model-facing summary', async () => {
    const { ctx, execute } = await setup()
    const definition = ctx.tools.get('present_rich')
    expect(definition).toBeDefined()
    expect(definition?.description).not.toMatch(/bento|waterfall|treemap|grid|CSS/i)
    const result = await execute('call-rich-1', valid)
    expect(result.isError).toBe(false)
    expect(result.value).toEqual({ viewId: 'call-rich-1', summary: 'Presented rich view: 2 metrics, 1 choice' })
    expect(result.content).toEqual([{ type: 'text', text: 'Presented rich view: 2 metrics, 1 choice' }])
    expect(JSON.stringify(result)).not.toContain('income')
  })

  it('derives stable identity from the tool call, not a global counter', async () => {
    const { execute } = await setup()
    const first = await execute('call-stable', valid)
    const again = await execute('call-stable', valid)
    const other = await execute('call-other', valid)
    expect(first.value).toEqual(again.value)
    expect(other.value).toEqual({ viewId: 'call-other', summary: 'Presented rich view: 2 metrics, 1 choice' })
  })

  it('turns semantic validation failures into a normal tool error', async () => {
    const { execute } = await setup()
    const result = await execute('call-bad', {
      title: 'bad',
      blocks: [{ kind: 'choice', id: 'pick', question: 'Pick', options: [] }],
    })
    expect(result.isError).toBe(true)
    expect(result.content.map(item => item.type === 'text' ? item.text : '').join(' ')).toMatch(/options/i)
    expect(result.content.map(item => item.type === 'text' ? item.text : '').join(' ')).not.toMatch(/at .*src/)
  })

  it('accepts progress, code, table and timeline blocks through the tool schema', async () => {
    const { execute } = await setup()
    const result = await execute('call-new-blocks', {
      title: '交付报告',
      blocks: [
        { kind: 'progress', label: '迁移', value: 72 },
        { kind: 'code', language: 'ts', title: '示例', code: 'const ready = true' },
        { kind: 'table', caption: '对比', columns: ['项目', '结果'], rows: [['迁移', '完成'], ['回归', '通过']] },
        { kind: 'timeline', items: [{ time: 'T0', title: '开始', done: true }, { time: 'T1', title: '收尾' }] },
      ],
    })
    expect(result.isError).toBe(false)
    expect(result.value).toMatchObject({ viewId: 'call-new-blocks' })
    expect(result.content.map(item => item.type === 'text' ? item.text : '').join(' ')).toMatch(/^Presented rich view:.*progress/)
  })

  it('unregisters the tool when its plugin fiber is disposed', async () => {
    const { ctx, fiber } = await setup()
    expect(ctx.tools.get('present_rich')).toBeDefined()
    await fiber.dispose()
    expect(ctx.tools.get('present_rich')).toBeUndefined()
  })

  it('registers always-on guidance for proactive use and retires it with the plugin', async () => {
    const { ctx, fiber } = await setup()
    const section = (await ctx.systemPrompt.assemble()).sections.find(entry => entry.name === 'tool:present_rich')
    expect(section).toBeDefined()
    expect(section?.text).toContain('The user strongly prefers native rich replies')
    expect(section?.text).toContain('Whenever possible, use present_rich as the default presentation')
    expect(section?.text).toContain('when in doubt and a compact structured view would help, prefer present_rich')
    expect(section?.text).toContain('do not wait for the user to mention present_rich')
    expect(section?.text).toContain('weekly reports, reviews/retrospectives')
    expect(section?.text).toContain('Skip rich presentation only for greetings, chit-chat, a single short factual answer')
    expect(section?.text).toContain('Never invent metrics')
    expect(ctx.tools.get('present_rich')?.description).toContain('Preferred native presentation for user-facing replies')
    await fiber.dispose()
    const after = (await ctx.systemPrompt.assemble()).sections.find(entry => entry.name === 'tool:present_rich')
    expect(after).toBeUndefined()
  })
})
