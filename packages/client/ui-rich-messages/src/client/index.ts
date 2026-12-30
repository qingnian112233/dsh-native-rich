/** Browser-half registration for the native semantic rich-message view. */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-tool/client'
import { en, NS, zh, type RichMessagesKey } from './locales.ts'
import { RichMessage } from './RichMessage.tsx'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** Native semantic rich-message view copy. */
    richMessages: RichMessagesKey
  }
}

/** Required client services. */
export const inject = ['slots', 'locale']

/**
 * Register localized copy and replace the generic row for `present_rich`.
 * @param ctx - client root context.
 */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'ui-rich-messages: dictionaries')
  ctx.slots.inject('tool.call.toolview', () => ctx.slots.register(
    { name: 'tool.call.toolview', key: 'present_rich', locale: NS },
    RichMessage,
  ))
}
