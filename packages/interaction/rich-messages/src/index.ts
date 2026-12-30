/** Native semantic presentation tool. */
import type { Context } from '@deepseek-ai/cordis'
import { ToolArgsError, defineTool, type ToolExecution } from '@deepseek-ai/dsh-tools'
import { compileRichView, summarizeRichView } from '@deepseek-ai/dsh-util-rich-view'

/** Stable Loader identity. */
export const name = 'rich-messages'

/** Services used by the native presentation tool. */
export const inject = ['tools']

const TONES = ['info', 'success', 'warn', 'danger', 'tip'] as const
const STATUSES = ['pending', 'running', 'done', 'blocked'] as const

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
              status: { type: 'string', required: true, enum: STATUSES, description: 'Current task state.' },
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
        return { viewId: String(exec.callId), summary: summarizeRichView(view) }
      } catch (error) {
        throw new ToolArgsError([error instanceof Error ? error.message : 'Invalid rich view'])
      }
    },
  }))
}
