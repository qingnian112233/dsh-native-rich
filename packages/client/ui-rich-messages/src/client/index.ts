/** Browser-half registration for the native semantic rich-message view. */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-tool/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { ToolChatData } from '@deepseek-ai/dsh-client-ui-chat/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { en, NS, zh, type RichMessagesKey } from './locales.ts'
import { RichTurnTail, type RichMessageInjected, type RichTurnTailInjected } from './RichMessage.tsx'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** Native semantic rich-message view copy. */
    richMessages: RichMessagesKey
  }
}

/** Required client services. */
export const inject = ['slots', 'locale', 'remote', 'remote.commands', 'uiConversation']

/**
 * Register localized copy and replace the generic row for `present_rich`.
 * @param ctx - client root context.
 */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'ui-rich-messages: dictionaries')
  const selection = (sessionId: SessionId): RichMessageInjected => ({
    selectChoice: async (viewId, choiceId, optionId) => {
      try {
        const result = await ctx.remote.commands.execute(sessionId, `/rich-select ${JSON.stringify({ viewId, choiceId, optionId })}`, [])
        if (result?.ok === true) return { ok: true }
        const message = result && typeof result === 'object' && 'error' in result ? (result as { error?: { message?: string } }).error?.message : undefined
        return { ok: false, ...(message === undefined ? {} : { error: message }) }
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : 'Choice delivery failed' }
      }
    },
  })
  // 内联工具行只保留审计记录，不再重复渲染被折叠、裁切的业务卡片。
  ctx.slots.inject('tool.call.toolview', () => ctx.slots.register(
    { name: 'tool.call.toolview', key: 'present_rich', locale: NS },
    () => null,
  ))
  ctx.slots.inject('conversation.chat.turnTail', () => ctx.slots.register({
    name: 'conversation.chat.turnTail', id: '@deepseek-ai/dsh-client-ui-rich-messages', locale: NS,
    inject: (sessionId): RichTurnTailInjected => ({
      ...selection(sessionId),
      keyedHooks: {
        richCalls: (turn): ObservableSnapshot<readonly ToolChatData[]> => {
          const snapshot = ctx.uiConversation.binding(sessionId).target('chat').getSnapshot()
          if (snapshot === undefined) throw new Error('ui-rich-messages: Chat target is unavailable')
          return snapshot.nodes.turnDataSource(Number(turn), 'tool-call')
        },
      },
    }),
  }, RichTurnTail))
}
