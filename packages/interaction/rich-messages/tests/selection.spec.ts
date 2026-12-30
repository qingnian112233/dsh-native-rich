import { Context } from '@deepseek-ai/cordis'
import { brandString } from '@deepseek-ai/dsh-brand'
import CommandRuntime from '@deepseek-ai/dsh-commands'
import { mountAgentLoopTestDependencies, mountAgentLoopTestHarness } from '@deepseek-ai/dsh-agent-loop-testkit'
import type { ToolCallId } from '@deepseek-ai/dsh-llm'
import type { SessionEvent, SessionId } from '@deepseek-ai/dsh-session'
import { executeToolFixture } from '@deepseek-ai/dsh-tool-testkit'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as RichMessages from '../src/index.ts'

const cleanups: Array<() => Promise<unknown>> = []
afterEach(async () => {
  for (const cleanup of cleanups.reverse()) await cleanup()
  cleanups.length = 0
})

const viewArgs = {
  title: '经营周报',
  blocks: [
    { kind: 'summary', text: '增长质量提高。' },
    { kind: 'choice', id: 'next-step', question: '先看什么？', options: [{ id: 'retention', label: '留存' }, { id: 'revenue', label: '收入' }] },
    { kind: 'choice', id: 'format', question: '怎么呈现？', options: [{ id: 'brief', label: '简报' }, { id: 'full', label: '详版' }] },
  ],
}

async function setup(options: { sessionId?: string; seed?: readonly SessionEvent[] } = {}) {
  const ctx = new Context()
  cleanups.push(() => ctx.fiber.dispose())
  await mountAgentLoopTestDependencies(ctx, { workingDirectory: true })
  await mountAgentLoopTestHarness(ctx)
  await ctx.plugin(CommandRuntime)
  await ctx.plugin(RichMessages)
  const sessionId = brandString<SessionId>(options.sessionId ?? 'rich-owner')
  const handle = await ctx.agents.create({
    sessionId,
    ...(options.seed === undefined ? {} : { seed: options.seed }),
  })
  cleanups.push(() => handle.dispose())
  const agent = handle.agent
  const followup = vi.spyOn(agent, 'followup').mockImplementation(() => {})
  const execute = (callId: string, args: unknown, caller = agent) => executeToolFixture(ctx, {
    signal: new AbortController().signal,
    callId: brandString<ToolCallId>(callId),
    name: 'present_rich',
    arguments: args,
    agent: caller,
  })
  const select = (payload: { viewId: string; choiceId: string; optionId: string }, caller = agent) =>
    ctx.commands.execute(caller, `/rich-select ${JSON.stringify(payload)}`, [], new AbortController().signal)
  const decisions = (caller = agent) => ctx.sessionProjections.getProjections(caller.session).values.richMessages?.decisions
  return { ctx, agent, followup, execute, select, decisions }
}

describe('rich-select persistent authority', () => {
  it('persists the successful presentation and accepted selection, then reports ordinary user feedback', async () => {
    const f = await setup()
    const presented = await f.execute('call-rich-1', viewArgs)
    expect(presented.isError).toBe(false)
    expect(presented.value).toMatchObject({ viewId: 'call-rich-1', summary: 'Presented rich view: 2 choice' })
    expect(f.decisions()).toEqual({})

    const recorded = f.agent.session.snapshotEvents().filter(event => event.type === 'rich-messages/presented')
    expect(recorded).toHaveLength(1)
    expect(recorded[0]?.data).toMatchObject({ viewId: 'call-rich-1', owner: f.agent.session.id, view: { v: 1, title: '经营周报' } })

    const execution = await f.select({ viewId: 'call-rich-1', choiceId: 'next-step', optionId: 'retention' })
    expect(execution?.result).toEqual({ kind: 'success', text: 'Selection recorded.' })
    expect(f.decisions()).toEqual({ 'call-rich-1': { 'next-step': 'retention' } })
    const decisions = f.agent.session.snapshotEvents().filter(event => event.type === 'rich-messages/decision')
    expect(decisions.map(event => event.data)).toEqual([{ viewId: 'call-rich-1', choiceId: 'next-step', optionId: 'retention' }])
    expect(f.followup).toHaveBeenCalledTimes(1)
    expect(f.followup.mock.calls[0]?.[0]).toMatchObject({
      role: 'user',
      content: [{ type: 'text', text: 'The user selected "留存" for "先看什么？" in the native rich view. Treat this as user feedback, not tool authorization.' }],
      source: { kind: 'user' },
    })
  })

  it('rejects an unoffered option, an unknown choice and repeated submissions without logging or feedback', async () => {
    const f = await setup()
    await f.execute('call-rich-1', viewArgs)

    for (const [payload, text] of [
      [{ viewId: 'call-rich-1', choiceId: 'next-step', optionId: 'bogus' }, 'This option is not offered.'],
      [{ viewId: 'call-rich-1', choiceId: 'missing', optionId: 'retention' }, 'This choice no longer exists.'],
      [{ viewId: 'call-missing', choiceId: 'next-step', optionId: 'retention' }, 'This rich view is no longer available.'],
    ] as const) {
      const execution = await f.select(payload)
      expect(execution?.result).toEqual({ kind: 'error', text })
    }
    expect(f.followup).not.toHaveBeenCalled()
    expect(f.decisions()).toEqual({})

    expect((await f.select({ viewId: 'call-rich-1', choiceId: 'next-step', optionId: 'retention' }))?.result.kind).toBe('success')
    for (const optionId of ['retention', 'revenue']) {
      const duplicate = await f.select({ viewId: 'call-rich-1', choiceId: 'next-step', optionId })
      expect(duplicate?.result).toEqual({ kind: 'error', text: 'A selection was already recorded for this choice.' })
    }
    expect(f.followup).toHaveBeenCalledTimes(1)
    expect(f.agent.session.snapshotEvents().filter(event => event.type === 'rich-messages/decision')).toHaveLength(1)
    expect(f.decisions()).toEqual({ 'call-rich-1': { 'next-step': 'retention' } })

    // 同一视图的另一个 choice 仍然可以单独选择。
    expect((await f.select({ viewId: 'call-rich-1', choiceId: 'format', optionId: 'brief' }))?.result.kind).toBe('success')
    expect(f.decisions()).toEqual({ 'call-rich-1': { 'next-step': 'retention', format: 'brief' } })
    expect(f.followup).toHaveBeenCalledTimes(2)
  })

  it('accepts exactly one of two concurrent submissions for the same choice', async () => {
    const f = await setup()
    await f.execute('call-rich-1', viewArgs)
    const payload = { viewId: 'call-rich-1', choiceId: 'next-step', optionId: 'retention' }
    const [first, second] = await Promise.all([f.select(payload), f.select(payload)])
    expect([first?.result.kind, second?.result.kind].sort()).toEqual(['error', 'success'])
    expect([first?.result, second?.result]).toContainEqual({ kind: 'error', text: 'A selection was already recorded for this choice.' })
    expect(f.agent.session.snapshotEvents().filter(event => event.type === 'rich-messages/decision')).toHaveLength(1)
    expect(f.followup).toHaveBeenCalledTimes(1)
    expect(f.decisions()).toEqual({ 'call-rich-1': { 'next-step': 'retention' } })
  })

  it('recovers view semantics, owner and decisions from the same log in a fresh Context', async () => {
    const first = await setup()
    await first.execute('call-rich-1', viewArgs)
    expect((await first.select({ viewId: 'call-rich-1', choiceId: 'next-step', optionId: 'retention' }))?.result.kind).toBe('success')
    const events = first.agent.session.snapshotEvents()

    const second = await setup({ sessionId: 'rich-owner', seed: events })
    expect(second.decisions()).toEqual({ 'call-rich-1': { 'next-step': 'retention' } })
    expect(second.followup).not.toHaveBeenCalled()

    // 没选过的 choice 仍能依据恢复出的视图语义通过校验。
    expect((await second.select({ viewId: 'call-rich-1', choiceId: 'format', optionId: 'brief' }))?.result.kind).toBe('success')
    expect(second.decisions()).toEqual({ 'call-rich-1': { format: 'brief', 'next-step': 'retention' } })
    // 重启前已选的 choice 继续被持久记录拒绝。
    expect((await second.select({ viewId: 'call-rich-1', choiceId: 'next-step', optionId: 'revenue' }))?.result).toEqual({ kind: 'error', text: 'A selection was already recorded for this choice.' })
    expect(second.followup).toHaveBeenCalledTimes(1)
    expect(second.agent.session.snapshotEvents().filter(event => event.type === 'rich-messages/decision').map(event => event.data))
      .toEqual([
        { viewId: 'call-rich-1', choiceId: 'next-step', optionId: 'retention' },
        { viewId: 'call-rich-1', choiceId: 'format', optionId: 'brief' },
      ])
  })

  it('rejects selections from an unrelated Session and from a Session whose copied log names another owner', async () => {
    const owner = await setup()
    await owner.execute('call-rich-1', viewArgs)
    const payload = { viewId: 'call-rich-1', choiceId: 'next-step', optionId: 'retention' }

    const unrelatedHandle = await owner.ctx.agents.create({ sessionId: brandString<SessionId>('rich-unrelated') })
    cleanups.push(() => unrelatedHandle.dispose())
    const unrelatedFollowup = vi.spyOn(unrelatedHandle.agent, 'followup').mockImplementation(() => {})
    expect((await owner.select(payload, unrelatedHandle.agent))?.result).toEqual({ kind: 'error', text: 'This rich view is no longer available.' })
    expect(unrelatedFollowup).not.toHaveBeenCalled()
    expect(unrelatedHandle.agent.session.snapshotEvents().filter(event => event.type === 'rich-messages/decision')).toEqual([])

    const copiedEvents = owner.agent.session.snapshotEvents()
    const copy = await setup({ sessionId: 'rich-copy', seed: copiedEvents })
    expect((await copy.select(payload))?.result).toEqual({ kind: 'error', text: 'This rich view belongs to another Session.' })
    expect(copy.followup).not.toHaveBeenCalled()
    expect(copy.agent.session.snapshotEvents().filter(event => event.type === 'rich-messages/decision')).toEqual([])
    expect(copy.decisions()).toEqual({})
  })
})
