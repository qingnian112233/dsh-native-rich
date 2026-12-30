/** Browser-safe semantic rich-view schema and deterministic compiler. */

/** Current semantic document version. */
export const RICH_VIEW_VERSION = 1 as const
/** Maximum characters in a view title. */
export const MAX_TITLE_LENGTH = 180
/** Maximum characters in a view subtitle. */
export const MAX_SUBTITLE_LENGTH = 300
/** Maximum semantic blocks in one view. */
export const MAX_BLOCKS = 24
/** Maximum metric cards contributed by one metrics block. */
export const MAX_METRIC_ITEMS = 12
/** Maximum rows in one tasks block. */
export const MAX_TASK_ITEMS = 30
/** Maximum options in one choice block. */
export const MAX_OPTIONS = 8
/** Task status spellings accepted from models; common aliases normalize to the four canonical states. */
export const INPUT_TASK_STATUSES = ['pending', 'todo', 'running', 'in_progress', 'in-progress', 'active', 'done', 'completed', 'complete', 'blocked', 'failed'] as const

type RichTone = 'info' | 'success' | 'warn' | 'danger' | 'tip'
type TaskStatus = 'pending' | 'running' | 'done' | 'blocked'

/** Model-authored summary block before normalization. */
export interface RichSummaryInput { kind: 'summary'; text: string; tone?: string }
/** Model-authored metrics block before normalization. */
export interface RichMetricsInput {
  kind: 'metrics'
  items: readonly { label: string; value: number; unit?: string; delta?: number; tone?: string }[]
}
/** Model-authored task-progress block before normalization. */
export interface RichTasksInput {
  kind: 'tasks'
  items: readonly { title: string; status: TaskStatus; detail?: string }[]
}
/** Model-authored single-choice block before normalization. */
export interface RichChoiceInput {
  kind: 'choice'
  id: string
  question: string
  options: readonly { id: string; label: string; description?: string }[]
}
/** Any semantic block accepted from the model. */
export type RichBlockInput = RichSummaryInput | RichMetricsInput | RichTasksInput | RichChoiceInput
/** Top-level semantic view authored through the presentation tool. */
export interface RichInput { title: string; subtitle?: string; blocks: readonly RichBlockInput[] }

/** Normalized summary with a known tone. */
export interface RichSummaryBlock { kind: 'summary'; text: string; tone: RichTone }
/** Normalized key metrics with optional finite deltas. */
export interface RichMetricsBlock {
  kind: 'metrics'
  items: readonly { label: string; value: number; unit?: string; delta?: number; tone?: RichTone }[]
}
/** Normalized task progress rows. */
export interface RichTasksBlock {
  kind: 'tasks'
  items: readonly { title: string; status: TaskStatus; detail?: string }[]
}
/** Normalized choice question and selectable options. */
export interface RichChoiceBlock {
  kind: 'choice'
  id: string
  question: string
  options: readonly { id: string; label: string; description?: string }[]
}
/** Any normalized semantic block rendered by native clients. */
export type RichBlock = RichSummaryBlock | RichMetricsBlock | RichTasksBlock | RichChoiceBlock
/** Immutable semantic view shared by Host validation and native rendering. */
export interface RichView { readonly v: 1; readonly title: string; readonly subtitle?: string; readonly blocks: readonly RichBlock[] }

const TONES: ReadonlySet<string> = new Set(['info', 'success', 'warn', 'danger', 'tip'])
const STATUS_ALIASES: Readonly<Record<string, TaskStatus>> = {
  pending: 'pending', todo: 'pending',
  running: 'running', in_progress: 'running', 'in-progress': 'running', active: 'running',
  done: 'done', completed: 'done', complete: 'done',
  blocked: 'blocked', failed: 'blocked',
}
const ID_PATTERN = /^[a-z][a-z0-9_-]{0,39}$/

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null) {
    for (const child of Object.values(value as Record<string, unknown>)) deepFreeze(child)
    Object.freeze(value)
  }
  return value
}

function tone(value: unknown): RichTone {
  return typeof value === 'string' && TONES.has(value) ? value as RichTone : 'info'
}

function object(value: unknown, path: string, issues: string[]): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    issues.push(`${path} must be an object`)
    return {}
  }
  return value as Record<string, unknown>
}

function text(value: unknown, path: string, max: number, issues: string[]): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    issues.push(`${path} must be non-empty text`)
    return ''
  }
  const clean = value.trim()
  if (clean.length > max) issues.push(`${path} exceeds ${max} characters`)
  return clean
}

function optionalText(value: unknown, path: string, max: number, issues: string[]): string | undefined {
  if (value === undefined) return undefined
  if (typeof value !== 'string') {
    issues.push(`${path} must be text`)
    return undefined
  }
  const clean = value.trim()
  if (clean.length === 0) return undefined
  if (clean.length > max) issues.push(`${path} exceeds ${max} characters`)
  return clean
}

function list(value: unknown, path: string, min: number, max: number, issues: string[]): readonly unknown[] {
  if (!Array.isArray(value)) {
    issues.push(`${path} must be an array`)
    return []
  }
  if (value.length < min || value.length > max) issues.push(`${path} must contain ${min} to ${max} items`)
  return value
}

function finite(value: unknown, path: string, issues: string[]): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    issues.push(`${path} value must be a finite number`)
    return 0
  }
  return value
}

function identifier(value: unknown, path: string, issues: string[]): string {
  if (typeof value !== 'string' || !ID_PATTERN.test(value)) {
    issues.push(`${path} must match ${ID_PATTERN.source}`)
    return ''
  }
  return value
}

function compileBlock(value: unknown, index: number, choiceIds: Set<string>, issues: string[]): RichBlock | undefined {
  const path = `blocks[${index}]`
  const raw = object(value, path, issues)
  switch (raw.kind) {
    case 'summary': return { kind: 'summary', text: text(raw.text, `${path}.text`, 4000, issues), tone: tone(raw.tone) }
    case 'metrics': {
      const items = list(raw.items, `${path}.items`, 1, MAX_METRIC_ITEMS, issues).map((item, i) => {
        const entry = object(item, `${path}.items[${i}]`, issues)
        const unit = optionalText(entry.unit, `${path}.items[${i}].unit`, 24, issues)
        const delta = entry.delta === undefined ? undefined : finite(entry.delta, `${path}.items[${i}].delta`, issues)
        const itemTone = entry.tone === undefined ? undefined : tone(entry.tone)
        return {
          label: text(entry.label, `${path}.items[${i}].label`, 80, issues),
          value: finite(entry.value, `${path}.items[${i}]`, issues),
          ...(unit === undefined ? {} : { unit }),
          ...(delta === undefined ? {} : { delta }),
          ...(itemTone === undefined ? {} : { tone: itemTone }),
        }
      })
      return { kind: 'metrics', items }
    }
    case 'tasks': {
      const items = list(raw.items, `${path}.items`, 1, MAX_TASK_ITEMS, issues).map((item, i) => {
        const entry = object(item, `${path}.items[${i}]`, issues)
        const status = typeof entry.status === 'string' ? STATUS_ALIASES[entry.status] : undefined
        if (status === undefined) issues.push(`${path}.items[${i}].status must describe pending, running, done or blocked work`)
        const detail = optionalText(entry.detail, `${path}.items[${i}].detail`, 500, issues)
        return {
          title: text(entry.title, `${path}.items[${i}].title`, 160, issues),
          status: status ?? 'pending',
          ...(detail === undefined ? {} : { detail }),
        }
      })
      return { kind: 'tasks', items }
    }
    case 'choice': {
      const id = identifier(raw.id, `${path}.id`, issues)
      if (id && choiceIds.has(id)) issues.push(`${path}.id duplicate choice id "${id}"`)
      if (id) choiceIds.add(id)
      const optionIds = new Set<string>()
      const options = list(raw.options, `${path}.options`, 2, MAX_OPTIONS, issues).map((item, i) => {
        const entry = object(item, `${path}.options[${i}]`, issues)
        const optionId = identifier(entry.id, `${path}.options[${i}].id`, issues)
        if (optionId && optionIds.has(optionId)) issues.push(`${path}.options duplicate option id "${optionId}"`)
        if (optionId) optionIds.add(optionId)
        const description = optionalText(entry.description, `${path}.options[${i}].description`, 300, issues)
        return {
          id: optionId,
          label: text(entry.label, `${path}.options[${i}].label`, 80, issues),
          ...(description === undefined ? {} : { description }),
        }
      })
      return { kind: 'choice', id, question: text(raw.question, `${path}.question`, 300, issues), options }
    }
    default:
      issues.push(`${path} has an unsupported kind`)
      return undefined
  }
}

/**
 * Validate semantic input and produce an immutable view for both Host and Client.
 * @param input - untrusted model arguments accepted at the tool boundary.
 * @returns a frozen semantic document with no layout or component fields.
 */
export function compileRichView(input: unknown): RichView {
  const issues: string[] = []
  const raw = object(input, 'rich view', issues)
  const title = text(raw.title, 'title', MAX_TITLE_LENGTH, issues)
  const subtitle = optionalText(raw.subtitle, 'subtitle', MAX_SUBTITLE_LENGTH, issues)
  const choiceIds = new Set<string>()
  const blocks = list(raw.blocks, 'blocks', 1, MAX_BLOCKS, issues)
    .map((block, i) => compileBlock(block, i, choiceIds, issues))
    .filter((block): block is RichBlock => block !== undefined)
  if (issues.length > 0) throw new Error(`Invalid rich view: ${issues.join('; ')}`)
  return deepFreeze({ v: RICH_VIEW_VERSION, title, ...(subtitle === undefined ? {} : { subtitle }), blocks })
}

/**
 * Describe how much structured content was presented without replaying its data to the model.
 * @param view - compiled semantic document.
 * @returns one short model-facing summary line.
 */
export function summarizeRichView(view: RichView): string {
  const count = (kind: RichBlock['kind']) => view.blocks.filter(block => block.kind === kind).length
  const metrics = view.blocks.reduce((sum, block) => sum + (block.kind === 'metrics' ? block.items.length : 0), 0)
  const tasks = view.blocks.reduce((sum, block) => sum + (block.kind === 'tasks' ? block.items.length : 0), 0)
  const parts = [
    metrics > 0 ? `${metrics} metrics` : '',
    tasks > 0 ? `${tasks} tasks` : '',
    count('choice') > 0 ? `${count('choice')} choice` : '',
  ].filter(Boolean)
  return `Presented rich view: ${parts.length > 0 ? parts.join(', ') : 'summary only'}`
}
