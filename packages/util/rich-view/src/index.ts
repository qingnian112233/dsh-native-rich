/** Browser-safe semantic rich-view schema, deterministic compiler and persisted choice projection types. */
import type { SessionProjectionSummaryExcluded } from '@deepseek-ai/dsh-session-projection/types'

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
/** Upper bound of a progress value; progress values are completion percentages. */
export const MAX_PROGRESS_VALUE = 100
/** Maximum characters in a progress unit label. */
export const MAX_PROGRESS_UNIT_LENGTH = 16
/** Maximum characters in one code block. */
export const MAX_CODE_LENGTH = 12000
/** Maximum characters in a code block title. */
export const MAX_CODE_TITLE_LENGTH = 120
/** Maximum characters in a code language label. */
export const MAX_CODE_LANGUAGE_LENGTH = 32
/** Maximum columns in one read-only table. */
export const MAX_TABLE_COLUMNS = 8
/** Maximum rows in one read-only table. */
export const MAX_TABLE_ROWS = 30
/** Maximum characters in a table caption. */
export const MAX_TABLE_CAPTION_LENGTH = 120
/** Maximum characters in one table cell. */
export const MAX_TABLE_CELL_LENGTH = 300
/** Maximum entries in one timeline. */
export const MAX_TIMELINE_ITEMS = 20
/** Maximum characters in one timeline timestamp label. */
export const MAX_TIMELINE_TIME_LENGTH = 60
/** Maximum characters in one timeline entry title. */
export const MAX_TIMELINE_TITLE_LENGTH = 120
/** Maximum characters in one timeline entry description. */
export const MAX_TIMELINE_TEXT_LENGTH = 600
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
/** Model-authored completion bar before normalization; value is a 0-100 completion percentage. */
export interface RichProgressInput { kind: 'progress'; label: string; value: number; unit?: string; tone?: string }
/** Model-authored read-only code snippet before normalization; text is never treated as markup. */
export interface RichCodeInput { kind: 'code'; language?: string; title?: string; code: string }
/** Model-authored read-only data table before normalization; every row has one cell per column. */
export interface RichTableInput { kind: 'table'; caption?: string; columns: readonly string[]; rows: readonly (readonly string[])[] }
/** Model-authored ordered timeline before normalization. */
export interface RichTimelineInput {
  kind: 'timeline'
  items: readonly { time: string; title: string; text?: string; tone?: string; done?: boolean }[]
}
/** Any semantic block accepted from the model. */
export type RichBlockInput =
  | RichSummaryInput | RichMetricsInput | RichTasksInput | RichChoiceInput
  | RichProgressInput | RichCodeInput | RichTableInput | RichTimelineInput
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
/** Normalized completion bar; unit defaults to percent when the model omits it. */
export interface RichProgressBlock { kind: 'progress'; label: string; value: number; unit: string; tone: RichTone }
/** Normalized read-only code snippet rendered verbatim as text. */
export interface RichCodeBlock { kind: 'code'; language?: string; title?: string; code: string }
/** Normalized read-only table with one header per column and rectangular rows. */
export interface RichTableBlock { kind: 'table'; caption?: string; columns: readonly string[]; rows: readonly (readonly string[])[] }
/** One normalized timeline entry; done defaults to false and tone defaults to info. */
export interface RichTimelineItem { time: string; title: string; text?: string; tone: RichTone; done: boolean }
/** Normalized ordered timeline. */
export interface RichTimelineBlock { kind: 'timeline'; items: readonly RichTimelineItem[] }
/** Any normalized semantic block rendered by native clients. */
export type RichBlock =
  | RichSummaryBlock | RichMetricsBlock | RichTasksBlock | RichChoiceBlock
  | RichProgressBlock | RichCodeBlock | RichTableBlock | RichTimelineBlock
/** Immutable semantic view shared by Host validation and native rendering. */
export interface RichView { readonly v: 1; readonly title: string; readonly subtitle?: string; readonly blocks: readonly RichBlock[] }

/** Recorded choices for the currently open Session: viewId -> choiceId -> optionId. */
export interface RichMessagesProjection {
  readonly decisions: Readonly<Record<string, Readonly<Record<string, string>>>>
}

declare module '@deepseek-ai/dsh-session-projection/types' {
  interface SessionProjectionMap {
    /** Recorded rich-message choices for the open Session; excluded from Session summaries. */
    richMessages: SessionProjectionSummaryExcluded<RichMessagesProjection>
  }
}

const TONES: ReadonlySet<string> = new Set(['info', 'success', 'warn', 'danger', 'tip'])
const STATUS_ALIASES: Readonly<Record<string, TaskStatus>> = {
  pending: 'pending', todo: 'pending',
  running: 'running', in_progress: 'running', 'in-progress': 'running', active: 'running',
  done: 'done', completed: 'done', complete: 'done',
  blocked: 'blocked', failed: 'blocked',
}
const ID_PATTERN = /^[a-z][a-z0-9_-]{0,39}$/
const LANGUAGE_PATTERN = /^[A-Za-z0-9_+#.\- ]+$/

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

/** 表格单元格允许空串，但只接受字符串并限制长度，避免把其它类型直接带进视图。 */
function cellText(value: unknown, path: string, max: number, issues: string[]): string {
  if (typeof value !== 'string') {
    issues.push(`${path} must be text`)
    return ''
  }
  const clean = value.trim()
  if (clean.length > max) issues.push(`${path} exceeds ${max} characters`)
  return clean
}

/** 代码保留原始缩进和换行，只校验类型、非空与总长度。 */
function codeText(value: unknown, path: string, max: number, issues: string[]): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    issues.push(`${path} must be non-empty text`)
    return ''
  }
  if (value.length > max) issues.push(`${path} exceeds ${max} characters`)
  return value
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
    case 'progress': {
      const value = finite(raw.value, `${path}.value`, issues)
      if (value < 0 || value > MAX_PROGRESS_VALUE) issues.push(`${path}.value must be between 0 and ${MAX_PROGRESS_VALUE}`)
      const unit = optionalText(raw.unit, `${path}.unit`, MAX_PROGRESS_UNIT_LENGTH, issues)
      return { kind: 'progress', label: text(raw.label, `${path}.label`, 80, issues), value, unit: unit ?? '%', tone: tone(raw.tone) }
    }
    case 'code': {
      const language = optionalText(raw.language, `${path}.language`, MAX_CODE_LANGUAGE_LENGTH, issues)
      if (language !== undefined && !LANGUAGE_PATTERN.test(language)) issues.push(`${path}.language contains unsupported characters`)
      const title = optionalText(raw.title, `${path}.title`, MAX_CODE_TITLE_LENGTH, issues)
      const code = codeText(raw.code, `${path}.code`, MAX_CODE_LENGTH, issues)
      return {
        kind: 'code',
        ...(language === undefined ? {} : { language }),
        ...(title === undefined ? {} : { title }),
        code,
      }
    }
    case 'table': {
      const caption = optionalText(raw.caption, `${path}.caption`, MAX_TABLE_CAPTION_LENGTH, issues)
      const columns = list(raw.columns, `${path}.columns`, 1, MAX_TABLE_COLUMNS, issues)
        .map((item, i) => text(item, `${path}.columns[${i}]`, 80, issues))
      const rows = list(raw.rows, `${path}.rows`, 1, MAX_TABLE_ROWS, issues).map((row, r) => {
        if (!Array.isArray(row)) {
          issues.push(`${path}.rows[${r}] must be an array`)
          return []
        }
        if (row.length !== columns.length) issues.push(`${path}.rows[${r}] must contain ${columns.length} cells`)
        return row.map((value, c) => cellText(value, `${path}.rows[${r}][${c}]`, MAX_TABLE_CELL_LENGTH, issues))
      })
      return { kind: 'table', ...(caption === undefined ? {} : { caption }), columns, rows }
    }
    case 'timeline': {
      const items = list(raw.items, `${path}.items`, 1, MAX_TIMELINE_ITEMS, issues).map((item, i) => {
        const entry = object(item, `${path}.items[${i}]`, issues)
        const detail = optionalText(entry.text, `${path}.items[${i}].text`, MAX_TIMELINE_TEXT_LENGTH, issues)
        let done = false
        if (entry.done !== undefined) {
          if (typeof entry.done === 'boolean') done = entry.done
          else issues.push(`${path}.items[${i}].done must be a boolean`)
        }
        return {
          time: text(entry.time, `${path}.items[${i}].time`, MAX_TIMELINE_TIME_LENGTH, issues),
          title: text(entry.title, `${path}.items[${i}].title`, MAX_TIMELINE_TITLE_LENGTH, issues),
          ...(detail === undefined ? {} : { text: detail }),
          tone: tone(entry.tone),
          done,
        }
      })
      return { kind: 'timeline', items }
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
  const plural = (amount: number, one: string, many: string) => `${amount} ${amount === 1 ? one : many}`
  const metrics = view.blocks.reduce((sum, block) => sum + (block.kind === 'metrics' ? block.items.length : 0), 0)
  const tasks = view.blocks.reduce((sum, block) => sum + (block.kind === 'tasks' ? block.items.length : 0), 0)
  const timelineItems = view.blocks.reduce((sum, block) => sum + (block.kind === 'timeline' ? block.items.length : 0), 0)
  const tables = count('table')
  const parts = [
    metrics > 0 ? `${metrics} metrics` : '',
    tasks > 0 ? `${tasks} tasks` : '',
    count('progress') > 0 ? `${count('progress')} progress` : '',
    count('code') > 0 ? `${count('code')} code` : '',
    tables > 0 ? plural(tables, 'table', 'tables') : '',
    timelineItems > 0 ? plural(timelineItems, 'timeline item', 'timeline items') : '',
    count('choice') > 0 ? `${count('choice')} choice` : '',
  ].filter(Boolean)
  return `Presented rich view: ${parts.length > 0 ? parts.join(', ') : 'summary only'}`
}
