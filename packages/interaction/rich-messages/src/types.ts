/** 富消息的持久事件、投影状态与对 Client 暴露的选择记录类型。 */
import type { SessionId, SessionLogOffset } from '@deepseek-ai/dsh-session/types'
import type { RichMessagesProjection, RichView } from '@deepseek-ai/dsh-util-rich-view'

/** 一个成功展示的富视图及其归属 Session；只有归属 Session 可以记录选择。 */
export interface RichPresentedView {
  /** 展示该视图的 Session id，重启后据此拒绝替别的 Session 提交。 */
  readonly owner: SessionId
  /** 编译后的完整语义视图，供重启后恢复选项与问题文本。 */
  readonly view: RichView
}

/** `rich-messages/presented` 的持久载荷：成功展示的视图语义与归属。 */
export interface RichPresentedEvent extends RichPresentedView {
  /** 视图 id，等于 present_rich 的 callId。 */
  readonly viewId: string
}

/** `rich-messages/decision` 的持久载荷：一次被接受的选择。 */
export interface RichDecisionEvent {
  /** 目标富视图 id。 */
  readonly viewId: string
  /** choice 块的 id。 */
  readonly choiceId: string
  /** 被选中的 option id。 */
  readonly optionId: string
}

/** 投影内部状态：继承前缀、已展示视图和给 Client 的选择视图。 */
export interface RichMessagesState {
  /** Fork 继承的事件前缀长度；继承事件不产生视图或选择。 */
  readonly inheritedEventCount: SessionLogOffset
  /** 已成功展示的视图，按 viewId 索引。 */
  readonly views: Readonly<Record<string, RichPresentedView>>
  /** 给 Client 的完整选择记录；仅内部 views 变化时复用同一引用。 */
  readonly view: RichMessagesProjection
}

declare module '@deepseek-ai/dsh-session/types' {
  interface SessionEventMap {
    /** present_rich 成功记录一个视图的完整语义和归属 Session，用于重启后恢复与校验。 */
    'rich-messages/presented': RichPresentedEvent
    /** 用户在富视图中选定一个选项；同一 viewId 与 choiceId 只接受第一条记录。 */
    'rich-messages/decision': RichDecisionEvent
  }
}
