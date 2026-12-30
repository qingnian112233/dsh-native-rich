/** 原生语义富消息工具：展示富视图、持久化选择并恢复重启后的交互状态。 */
import type { Context } from '@deepseek-ai/cordis'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { CommandResult } from '@deepseek-ai/dsh-commands'
import type { MessageId } from '@deepseek-ai/dsh-llm'
import { ToolArgsError, defineTool, type ToolExecution } from '@deepseek-ai/dsh-tools'
import {
  INPUT_TASK_STATUSES, MAX_CODE_LANGUAGE_LENGTH, MAX_CODE_LENGTH, MAX_CODE_TITLE_LENGTH, MAX_PROGRESS_UNIT_LENGTH,
  MAX_PROGRESS_VALUE, MAX_TABLE_CAPTION_LENGTH, MAX_TABLE_CELL_LENGTH, MAX_TABLE_COLUMNS, MAX_TABLE_ROWS,
  MAX_TIMELINE_ITEMS, MAX_TIMELINE_TEXT_LENGTH, MAX_TIMELINE_TIME_LENGTH, MAX_TIMELINE_TITLE_LENGTH,
  compileRichView, summarizeRichView, type RichView,
} from '@deepseek-ai/dsh-util-rich-view'
import type {} from '@deepseek-ai/dsh-session-projection'
import { randomUUID } from 'node:crypto'
import { ownEntry, richMessagesProjection } from './projection.ts'
export type * from './types.ts'

/** Stable Loader identity. */
export const name = 'rich-messages'

/** Services used by the native presentation tool. */
export const inject = ['tools', 'sessionProjections']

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
    {
      type: 'object', additionalProperties: false,
      properties: {
        kind: { type: 'string', required: true, enum: ['progress'], description: 'A completion bar for one goal or process.' },
        label: { type: 'string', required: true, description: 'Short label for what is progressing.' },
        value: { type: 'number', required: true, description: `Completion percentage from 0 to ${MAX_PROGRESS_VALUE}.` },
        unit: { type: 'string', description: `Optional unit label up to ${MAX_PROGRESS_UNIT_LENGTH} characters; defaults to %.` },
        tone: { type: 'string', enum: TONES, description: 'Optional meaning tone.' },
      },
    },
    {
      type: 'object', additionalProperties: false,
      properties: {
        kind: { type: 'string', required: true, enum: ['code'], description: 'Read-only code or configuration snippet shown verbatim.' },
        code: { type: 'string', required: true, description: `Text to display verbatim, never interpreted as markup; up to ${MAX_CODE_LENGTH} characters.` },
        language: { type: 'string', description: `Optional language label, up to ${MAX_CODE_LANGUAGE_LENGTH} characters.` },
        title: { type: 'string', description: `Optional short title, up to ${MAX_CODE_TITLE_LENGTH} characters.` },
      },
    },
    {
      type: 'object', additionalProperties: false,
      properties: {
        kind: { type: 'string', required: true, enum: ['table'], description: 'Read-only data table with one header per column.' },
        caption: { type: 'string', description: `Optional table caption, up to ${MAX_TABLE_CAPTION_LENGTH} characters.` },
        columns: {
          type: 'array', required: true, description: `One to ${MAX_TABLE_COLUMNS} column headers.`,
          items: { type: 'string', description: 'Column header text.' },
        },
        rows: {
          type: 'array', required: true, description: `One to ${MAX_TABLE_ROWS} rows; each row has exactly one cell per column.`,
          items: {
            type: 'array', description: 'Row cells in column order.',
            items: { type: 'string', description: `Cell text, possibly empty, up to ${MAX_TABLE_CELL_LENGTH} characters.` },
          },
        },
      },
    },
    {
      type: 'object', additionalProperties: false,
      properties: {
        kind: { type: 'string', required: true, enum: ['timeline'], description: 'Ordered timeline of events or milestones.' },
        items: {
          type: 'array', required: true, description: `One to ${MAX_TIMELINE_ITEMS} timeline entries.`,
          items: {
            type: 'object', additionalProperties: false,
            properties: {
              time: { type: 'string', required: true, description: `Short timestamp or phase label, up to ${MAX_TIMELINE_TIME_LENGTH} characters.` },
              title: { type: 'string', required: true, description: `Entry title, up to ${MAX_TIMELINE_TITLE_LENGTH} characters.` },
              text: { type: 'string', description: `Optional supporting detail, up to ${MAX_TIMELINE_TEXT_LENGTH} characters.` },
              tone: { type: 'string', enum: TONES, description: 'Optional meaning tone.' },
              done: { type: 'boolean', description: 'Whether the entry is completed.' },
            },
          },
        },
      },
    },
  ],
} as const

/**
 * Register the high-level presentation tool. Layout and native components are runtime-owned.
 * @param ctx - context carrying the Tool and Session projection registries.
 * @returns when the projection registration and tool registration are ready.
 */
export async function apply(ctx: Context): Promise<void> {
  const ready = ctx.sessionProjections.register(richMessagesProjection)
  const projection = await ready
  ctx.tools.register(defineTool({
    name: 'present_rich',
    description: 'Present a rich native view for the user. Use it for progress reports, structured summaries, '
      + 'key metrics, task and progress status, read-only code, tables, timelines, or asking the user to choose among options. Supply only meaning through '
      + 'summary, metrics, tasks, progress, code, table, timeline and choice blocks; the Host chooses layout and appearance. For ordinary short '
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
    execute(args: unknown, exec: ToolExecution) {
      let view: RichView
      try {
        view = compileRichView(args)
      } catch (error) {
        throw new ToolArgsError([error instanceof Error ? error.message : 'Invalid rich view'])
      }
      const viewId = String(exec.callId)
      if (exec.agent !== undefined) {
        const { session } = exec.agent
        // 同一 callId 只记录第一次成功展示；重复执行不覆盖已选答案或改动后的语义。
        if (ownEntry(projection.stateOf(session).views, viewId) === undefined) {
          session.append('rich-messages/presented', { viewId, owner: session.id, view })
        }
      }
      return Promise.resolve({ viewId, summary: summarizeRichView(view) })
    },
  }))
  ctx.inject(['commands'], (commandCtx) => {
    commandCtx.commands.register({
      name: 'rich-select',
      description: 'Record a choice from a native rich message',
      input: { hint: '{viewId,choiceId,optionId}' },
      recordInput: false,
      async handler({ agent, rawInput }): Promise<CommandResult> {
        let payload: unknown
        try { payload = JSON.parse(rawInput.trim()) } catch (_malformedChoice) { return { kind: 'error' as const, text: 'Invalid rich selection payload.' } }
        if (typeof payload !== 'object' || payload === null || Array.isArray(payload)) return { kind: 'error' as const, text: 'Invalid rich selection payload.' }
        const { viewId, choiceId, optionId } = payload as Record<string, unknown>
        if (typeof viewId !== 'string' || typeof choiceId !== 'string' || typeof optionId !== 'string') return { kind: 'error' as const, text: 'Invalid rich selection fields.' }
        // 等待投影注册完成，再从当前会话日志推导出的状态校验；进程内不保留权威副本。
        const handle = await ready
        const state = handle.stateOf(agent.session)
        const entry = ownEntry(state.views, viewId)
        if (entry === undefined) return { kind: 'error' as const, text: 'This rich view is no longer available.' }
        if (entry.owner !== agent.session.id) return { kind: 'error' as const, text: 'This rich view belongs to another Session.' }
        const choice = entry.view.blocks.find((block): block is Extract<typeof block, { kind: 'choice' }> => block.kind === 'choice' && block.id === choiceId)
        if (choice === undefined) return { kind: 'error' as const, text: 'This choice no longer exists.' }
        const option = choice.options.find(item => item.id === optionId)
        if (option === undefined) return { kind: 'error' as const, text: 'This option is not offered.' }
        const recorded = ownEntry(state.view.decisions, viewId)
        if (recorded !== undefined && ownEntry(recorded, choiceId) !== undefined) return { kind: 'error' as const, text: 'A selection was already recorded for this choice.' }
        // 校验通过后同步追加事件；并发提交会在后到者恢复执行时看到已落盘的第一条记录。
        agent.session.append('rich-messages/decision', { viewId, choiceId, optionId })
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
