/** Native semantic presentation tool. */
import type { Context } from '@deepseek-ai/cordis'
import { brandString } from '@deepseek-ai/dsh-brand'
import type {} from '@deepseek-ai/dsh-commands'
import type { MessageId } from '@deepseek-ai/dsh-llm'
import { ToolArgsError, defineTool, type ToolExecution } from '@deepseek-ai/dsh-tools'
import { INPUT_TASK_STATUSES, compileRichView, summarizeRichView, type RichView } from '@deepseek-ai/dsh-util-rich-view'
import { randomUUID } from 'node:crypto'

/** Stable Loader identity. */
export const name = 'rich-messages'

/** Services used by the native presentation tool. */
export const inject = ['tools']

const TONES = ['info', 'success', 'warn', 'danger', 'tip'] as const

const BLOCK_SCHEMAS = {
  oneOf: [
    {
      type: 'object', additionalProperties: false,
      properties: {
        kind: { type: 'string', required: true, enum: ['summary'], description: 'Short conclusion shown as a callout.' },
        text: { type: 'string', required: true, description: 'One concise conclusion.' },
        tone: { type: 'string', enum: TONES, description: 'Optional meaning tone.' },
      },
    },
    {
      type: 'object', additionalProperties: false,
      properties: {
        kind: { type: 'string', required: true, enum: ['metrics'], description: 'A compact group of key numbers.' },
        items: {
          type: 'array', required: true, description: 'One to twelve headline metrics.',
          items: {
            type: 'object', additionalProperties: false,
            properties: {
              label: { type: 'string', required: true, description: 'Metric name.' },
              value: { type: 'number', required: true, description: 'Finite numeric value.' },
              unit: { type: 'string', description: 'Optional unit such as %, ms or 万元.' },
              delta: { type: 'number', description: 'Optional change; positive or negative.' },
              tone: { type: 'string', enum: TONES, description: 'Optional meaning tone.' },
            },
          },
        },
      },
    },
    {
      type: 'object', additionalProperties: false,
      properties: {
        kind: { type: 'string', required: true, enum: ['tasks'], description: 'Progress or checklist items.' },
        items: {
          type: 'array', required: true, description: 'One to thirty tasks.',
          items: {
            type: 'object', additionalProperties: false,
            properties: {
              title: { type: 'string', required: true, description: 'Short task title.' },
              status: { type: 'string', required: true, enum: INPUT_TASK_STATUSES, description: 'Current task state. Prefer pending, running, done or blocked; common aliases are normalized.' },
              detail: { type: 'string', description: 'Optional supporting detail.' },
            },
          },
        },
      },
    },
    {
      type: 'object', additionalProperties: false,
      properties: {
        kind: { type: 'string', required: true, enum: ['choice'], description: 'Ask the user to choose one option.' },
        id: { type: 'string', required: true, description: 'Stable lowercase identifier unique within this view.' },
        question: { type: 'string', required: true, description: 'One clear question.' },
        options: {
          type: 'array', required: true, description: 'Two to eight selectable options.',
          items: {
            type: 'object', additionalProperties: false,
            properties: {
              id: { type: 'string', required: true, description: 'Stable lowercase option identifier.' },
              label: { type: 'string', required: true, description: 'Short option label.' },
              description: { type: 'string', description: 'Optional tradeoff or explanation.' },
            },
          },
        },
      },
    },
  ],
} as const

/**
 * Register the high-level presentation tool. Layout and native components are runtime-owned.
 * @param ctx - context carrying the Tool registry.
 */
export function apply(ctx: Context): void {
  const presented = new Map<string, { view: RichView; owner?: string; decisions: Map<string, string> }>()
  ctx.tools.register(defineTool({
    name: 'present_rich',
    description: 'Present a rich native view for the user. Use it for progress reports, structured summaries, '
      + 'key metrics, task status, or asking the user to choose among options. Supply only meaning through '
      + 'summary, metrics, tasks and choice blocks; the Host chooses layout and appearance. For ordinary short '
      + 'replies use normal Markdown instead. To choose, provide 2-8 options with stable lowercase ids. This '
      + 'records the user selection as feedback; it does not execute the selected action.',
    parameters: {
      title: { type: 'string', required: true, description: 'Short title for the view.' },
      subtitle: { type: 'string', description: 'Optional one-line context.' },
      blocks: { type: 'array', required: true, description: 'One to twenty-four semantic blocks in reading order.', items: BLOCK_SCHEMAS },
    },
    output: {
      schema: {
        type: 'object', additionalProperties: false,
        properties: {
          viewId: { type: 'string', required: true, description: 'Stable identity for this view, derived from the tool call.' },
          summary: { type: 'string', required: true, description: 'Short model-facing confirmation.' },
        },
      },
      render: (_args, value) => [{ type: 'text', text: value.summary }],
    },
    async execute(args: unknown, exec: ToolExecution) {
      try {
        const view = compileRichView(args)
        const viewId = String(exec.callId)
        if (presented.size >= 256) {
          const oldest = presented.keys().next().value
          if (oldest !== undefined) presented.delete(oldest)
        }
        presented.set(viewId, { view, ...(exec.agent === undefined ? {} : { owner: String(exec.agent.session.id) }), decisions: new Map() })
        return { viewId, summary: summarizeRichView(view) }
      } catch (error) {
        throw new ToolArgsError([error instanceof Error ? error.message : 'Invalid rich view'])
      }
    },
  }))
  ctx.inject(['commands'], (commandCtx) => {
    commandCtx.commands.register({
      name: 'rich-select',
      description: 'Record a choice from a native rich message',
      input: { hint: '{viewId,choiceId,optionId}' },
      recordInput: false,
      handler({ agent, rawInput }) {
        let payload: unknown
        try { payload = JSON.parse(rawInput.trim()) } catch (_malformedChoice) { return { kind: 'error' as const, text: 'Invalid rich selection payload.' } }
        if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) return { kind: 'error' as const, text: 'Invalid rich selection payload.' }
        const { viewId, choiceId, optionId } = payload as Record<string, unknown>
        if (typeof viewId !== 'string' || typeof choiceId !== 'string' || typeof optionId !== 'string') return { kind: 'error' as const, text: 'Invalid rich selection fields.' }
        const entry = presented.get(viewId)
        if (entry === undefined) return { kind: 'error' as const, text: 'This rich view is no longer available.' }
        if (entry.owner !== undefined && entry.owner !== String(agent?.session?.id)) return { kind: 'error' as const, text: 'This rich view belongs to another Session.' }
        const choice = entry.view.blocks.find((block): block is Extract<typeof block, { kind: 'choice' }> => block.kind === 'choice' && block.id === choiceId)
        if (choice === undefined) return { kind: 'error' as const, text: 'This choice no longer exists.' }
        const option = choice.options.find(item => item.id === optionId)
        if (option === undefined) return { kind: 'error' as const, text: 'This option is not offered.' }
        if (entry.decisions.has(choiceId)) return { kind: 'error' as const, text: 'A selection was already recorded for this choice.' }
        entry.decisions.set(choiceId, optionId)
        agent.followup({
          id: brandString<MessageId>(randomUUID()),
          role: 'user',
          content: [{ type: 'text', text: `The user selected "${option.label}" for "${choice.question}" in the native rich view. Treat this as user feedback, not tool authorization.` }],
          source: { kind: 'user' },
        })
        return { kind: 'success' as const, text: 'Selection recorded.' }
      },
    })
  })
}
