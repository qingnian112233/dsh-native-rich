/** Browser-half registration for the native semantic rich-message view. */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-tool/client'
import { en, NS, zh, type RichMessagesKey } from './locales.ts'
import { RichMessage, type RichMessageInjected } from './RichMessage.tsx'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** Native semantic rich-message view copy. */
    richMessages: RichMessagesKey
  }
}

/** Required client services. */
export const inject = ['slots', 'locale', 'remote', 'remote.commands']

/**
 * Register localized copy and replace the generic row for `present_rich`.
 * @param ctx - client root context.
 */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'ui-rich-messages: dictionaries')
  ctx.slots.inject('tool.call.toolview', () => ctx.slots.register(
    {
      name: 'tool.call.toolview', key: 'present_rich', locale: NS,
      inject: (sessionId): RichMessageInjected => ({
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
      }),
    },
    RichMessage,
  ))
}
