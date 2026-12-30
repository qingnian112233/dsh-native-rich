import { Context } from '@deepseek-ai/cordis'
import { brandString } from '@deepseek-ai/dsh-brand'
import {
  SESSION_FORMAT_VERSION, SessionLogOffset, SessionSeq,
  type SessionEvent, type SessionHeader, type SessionId,
} from '@deepseek-ai/dsh-session'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import {
  checkpointRowsOf, createUnpublishedSession, MemorySessionDataService, restoreCheckpoint,
} from '@deepseek-ai/dsh-agent-loop-testkit'
import type { RichView } from '@deepseek-ai/dsh-util-rich-view'
import { onTestFinished, expect, it } from 'vitest'
import { richMessagesProjection } from '../src/projection.ts'
import type { RichMessagesState } from '../src/types.ts'

const owner = brandString<SessionId>('rich-owner')
const view: RichView = {
  v: 1,
  title: '经营周报',
  blocks: [
    { kind: 'summary', text: '增长质量提高。', tone: 'info' },
    {
      kind: 'choice', id: 'next-step', question: '先看什么？',
      options: [{ id: 'retention', label: '留存' }, { id: 'revenue', label: '收入' }],
    },
  ],
}

function init(inherited = 0): RichMessagesState {
  const header: SessionHeader = {
    version: SESSION_FORMAT_VERSION, id: owner, createdAt: 0, isSeeded: inherited > 0,
  }
  return richMessagesProjection.init(header, SessionLogOffset(inherited))
}

function presented(seq: number, viewId = 'call-1', title = '经营周报'): SessionEvent<'rich-messages/presented'> {
  return {
    type: 'rich-messages/presented', seq: SessionSeq(seq), time: 0,
    data: { viewId, owner, view: { ...view, title } },
  }
}

function decision(seq: number, viewId = 'call-1', choiceId = 'next-step', optionId = 'retention'): SessionEvent<'rich-messages/decision'> {
  return {
    type: 'rich-messages/decision', seq: SessionSeq(seq), time: 0,
    data: { viewId, choiceId, optionId },
  }
}

const fold = (events: readonly SessionEvent[], state = init()) => events.reduce(richMessagesProjection.apply, state)

it('folds presentations and first-wins decisions while leaving unrelated, inherited and malformed events untouched', () => {
  const start = init()
  const unrelated: SessionEvent<'turn/start'> = { type: 'turn/start', seq: SessionSeq(0), time: 0, data: { turn: 1 } }
  expect(richMessagesProjection.apply(start, unrelated)).toBe(start)

  const shown = richMessagesProjection.apply(start, presented(0))
  expect(Object.keys(shown.views)).toEqual(['call-1'])
  expect(shown.views['call-1']).toEqual({ owner, view })
  // 仅增加内部视图时，给 Client 的 { decisions } 引用不变。
  expect(shown.view).toBe(start.view)

  // 重复的展示不覆盖第一次记录的语义。
  expect(richMessagesProjection.apply(shown, presented(1, 'call-1', '改名'))).toBe(shown)

  const decided = richMessagesProjection.apply(shown, decision(2))
  expect(decided.view.decisions).toEqual({ 'call-1': { 'next-step': 'retention' } })
  expect(decided.views).toBe(shown.views)
  expect(decided.view).not.toBe(shown.view)

  // 同一 choice 以第一条记录为准，后来的重复或恶意覆盖不改变状态引用。
  expect(richMessagesProjection.apply(decided, decision(3, 'call-1', 'next-step', 'revenue'))).toBe(decided)
  const otherChoice = richMessagesProjection.apply(decided, decision(4, 'call-1', 'format', 'brief'))
  expect(otherChoice.view.decisions).toEqual({ 'call-1': { 'next-step': 'retention', format: 'brief' } })

  // 新视图复用已经发布的 decisions 引用。
  const secondView = richMessagesProjection.apply(decided, presented(5, 'call-2'))
  expect(secondView.view).toBe(decided.view)
  expect(secondView.view.decisions).toEqual(decided.view.decisions)

  // 持久载荷在运行时可能损坏：空 id 能通过类型检查，但必须被投影校验跳过。
  const malformedPresented: SessionEvent<'rich-messages/presented'> = {
    type: 'rich-messages/presented', seq: SessionSeq(6), time: 0, data: { viewId: '', owner, view },
  }
  const malformedDecision: SessionEvent<'rich-messages/decision'> = {
    type: 'rich-messages/decision', seq: SessionSeq(7), time: 0, data: { viewId: 'call-1', choiceId: 'next-step', optionId: '' },
  }
  expect(richMessagesProjection.apply(decided, malformedPresented)).toBe(decided)
  expect(richMessagesProjection.apply(decided, malformedDecision)).toBe(decided)

  // Fork 继承前缀里的展示与选择都不产生新状态。
  const inherited = init(8)
  expect(fold([presented(0), decision(1), presented(2)], inherited)).toBe(inherited)
  expect(fold([presented(8), decision(9)], inherited).view.decisions).toEqual({ 'call-1': { 'next-step': 'retention' } })
})

it('publishes only the decisions view and validates the persisted state and wire value', () => {
  const start = init()
  expect(richMessagesProjection.wire.view(start)).toBe(start.view)
  expect(richMessagesProjection.wire.viewSchema.parse(start.view)).toEqual({ decisions: {} })
  expect(richMessagesProjection.stateSchema.parse(start)).toEqual(start)

  const decided = fold([presented(0), decision(1)])
  const wire = richMessagesProjection.wire.view(decided)
  expect(wire).toBe(decided.view)
  expect(wire).toEqual({ decisions: { 'call-1': { 'next-step': 'retention' } } })
  expect(Object.keys(wire)).toEqual(['decisions'])
})

it('restores a saved checkpoint row and replaying its suffix equals a full replay', async () => {
  const ctx = new Context()
  onTestFinished(() => ctx.fiber.dispose())
  await ctx.plugin(MemorySessionDataService)
  await ctx.plugin(SessionProjectionRegistry)
  await ctx.sessionProjections.register(richMessagesProjection)
  const session = await createUnpublishedSession(ctx, { id: owner })
  session.append('rich-messages/presented', { viewId: 'call-1', owner, view })
  const prefix = checkpointRowsOf(ctx, session)
  session.append('rich-messages/decision', { viewId: 'call-1', choiceId: 'next-step', optionId: 'retention' })
  session.append('rich-messages/presented', { viewId: 'call-2', owner, view: { ...view, title: '第二张' } })
  const events = session.snapshotEvents()
  expect(prefix['richMessages']?.ver).toBe(1)

  const replayCtx = new Context()
  onTestFinished(() => replayCtx.fiber.dispose())
  await replayCtx.plugin(MemorySessionDataService)
  await replayCtx.plugin(SessionProjectionRegistry)
  await replayCtx.sessionProjections.register(richMessagesProjection)
  const restore = (rows: typeof prefix) => restoreCheckpoint(replayCtx, rows, {
    header: session.header, events, inheritedEventCount: session.inheritedEventCount, eventState: 'shared-frozen',
  })
  const full = restore({})
  const resumed = restore(prefix)
  expect(resumed).toEqual(full)
  expect(resumed.snapshot.values.richMessages).toEqual({ decisions: { 'call-1': { 'next-step': 'retention' } } })
  const state = richMessagesProjection.stateSchema.parse(resumed.checkpoint['richMessages']?.val)
  expect(Object.keys(state.views)).toEqual(['call-1', 'call-2'])
  expect(Object.keys(state.view)).toEqual(['decisions'])
})
