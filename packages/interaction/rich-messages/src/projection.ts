/** 富消息投影：从会话日志恢复视图语义、归属与已选答案。 */
import { z } from 'zod'
import { brandString } from '@deepseek-ai/dsh-brand'
import { SessionLogOffset } from '@deepseek-ai/dsh-session'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { RICH_VIEW_VERSION, type RichMessagesProjection, type RichView } from '@deepseek-ai/dsh-util-rich-view'
import type { ProjectionDefinition } from '@deepseek-ai/dsh-session-projection'
import type { RichMessagesState, RichPresentedView } from './types.ts'

/** 只检查持久化视图的外层结构和块标签，保留新版块类型的未知字段。 */
function isStoredRichView(value: unknown): value is RichView {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const record = value as Record<string, unknown>
  if (record['v'] !== RICH_VIEW_VERSION || typeof record['title'] !== 'string' || !Array.isArray(record['blocks'])) return false
  if (record['subtitle'] !== undefined && typeof record['subtitle'] !== 'string') return false
  return record['blocks'].every((block: unknown) => typeof block === 'object' && block !== null && !Array.isArray(block)
    && typeof (block as Record<string, unknown>)['kind'] === 'string')
}

const storedRichViewSchema: z.ZodType<RichView> = z.custom<RichView>(isStoredRichView)
const sessionIdSchema = z.string().min(1).transform(brandString<SessionId>)

const presentedEventSchema = z.object({
  viewId: z.string().min(1),
  owner: sessionIdSchema,
  view: storedRichViewSchema,
}).strict()

const decisionEventSchema = z.object({
  viewId: z.string().min(1),
  choiceId: z.string().min(1),
  optionId: z.string().min(1),
}).strict()

const viewEntrySchema = z.object({
  owner: sessionIdSchema,
  view: storedRichViewSchema,
}).strict()

const wireViewSchema: z.ZodType<RichMessagesProjection> = z.object({
  decisions: z.record(z.string(), z.record(z.string(), z.string())),
}).strict()

const richMessagesStateSchema: z.ZodType<RichMessagesState> = z.object({
  inheritedEventCount: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).transform(SessionLogOffset),
  views: z.record(z.string(), viewEntrySchema),
  view: wireViewSchema,
}).strict()

/**
 * 只读取对象自有属性，避免 `toString` 之类的 id 命中原型链。
 * @param record - 以 id 为键的记录。
 * @param key - 待查 id。
 * @returns 自有属性值，或属性不存在时的 `undefined`。
 */
export function ownEntry<T>(record: Readonly<Record<string, T>>, key: string): T | undefined {
  return Object.hasOwn(record, key) ? record[key] : undefined
}

/** 富消息投影定义：内部状态之外总带有对 Client 的 `{ decisions }` 视图。 */
export type RichMessagesProjectionDefinition = Omit<ProjectionDefinition<'richMessages', RichMessagesState>, 'wire'> & {
  readonly wire: NonNullable<ProjectionDefinition<'richMessages', RichMessagesState>['wire']>
}

/** 富消息会话投影单元：键为 `richMessages`，保留完整视图语义供 Host 校验，只把选择记录发给 Client。 */
export const richMessagesProjection: RichMessagesProjectionDefinition = {
  key: 'richMessages',
  stateVersion: 1,
  stateSchema: richMessagesStateSchema,
  init: (_header, inheritedEventCount) => ({ inheritedEventCount, views: {}, view: { decisions: {} } }),
  apply: (state, event) => {
    if (event.seq < state.inheritedEventCount) return state
    switch (event.type) {
      case 'rich-messages/presented': {
        const parsed = presentedEventSchema.safeParse(event.data)
        if (!parsed.success) return state
        const { viewId, owner, view } = parsed.data
        if (ownEntry(state.views, viewId) !== undefined) return state
        const views: Readonly<Record<string, RichPresentedView>> = { ...state.views, [viewId]: { owner, view } }
        return { ...state, views }
      }
      case 'rich-messages/decision': {
        const parsed = decisionEventSchema.safeParse(event.data)
        if (!parsed.success) return state
        const { viewId, choiceId, optionId } = parsed.data
        const recorded = ownEntry(state.view.decisions, viewId)
        if (recorded !== undefined && ownEntry(recorded, choiceId) !== undefined) return state
        const decisions: Readonly<Record<string, Readonly<Record<string, string>>>> = {
          ...state.view.decisions,
          [viewId]: { ...(recorded ?? {}), [choiceId]: optionId },
        }
        return { ...state, view: { decisions } }
      }
      default:
        return state
    }
  },
  wire: { viewSchema: wireViewSchema, view: state => state.view, summary: false },
}
