/** Native semantic rich-message view rendered from the recorded present_rich call. */
import { compileRichView, type RichBlock, type RichChoiceBlock, type RichMetricsBlock, type RichTasksBlock, type RichView } from '@deepseek-ai/dsh-util-rich-view'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { StartedToolCallViewProps, ToolCallViewProps } from '@deepseek-ai/dsh-client-ui-tool/client'
import type { NS } from './locales.ts'
import css from './RichMessage.module.css'

type RichMessageProps = ToolCallViewProps & PropsLocale<typeof NS>
type T = RichMessageProps['t']

const KNOWN_KINDS: ReadonlySet<string> = new Set(['summary', 'metrics', 'tasks', 'choice'])
const TASK_MARKS = { pending: '○', running: '◐', done: '✓', blocked: '×' } as const

/** Parse recorded arguments and compile them; unknown future blocks are skipped by this build. */
function readView(raw: string): RichView | null {
  let parsed: unknown
  try { parsed = JSON.parse(raw) } catch (_truncatedJson) { return null }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null
  const record = parsed as Record<string, unknown>
  if (!Array.isArray(record.blocks)) return null
  const blocks = record.blocks.filter(block => typeof block === 'object' && block !== null
    && 'kind' in block && typeof block.kind === 'string' && KNOWN_KINDS.has(block.kind))
  const candidate = blocks.length !== record.blocks.length
    ? { ...record, title: typeof record.title === 'string' ? record.title : 'Rich view', blocks }
    : record
  try { return compileRichView(candidate) } catch (_invalidSemanticView) { return null }
}

/** Result rows use their recorded call args; streaming rows stay in a calm loading state. */
function rawResultArgs(block: StartedToolCallViewProps['block']): string {
  return ('kind' in block ? block.call?.argsRaw : block.argsRaw) ?? ''
}

/** Compact numeric display that preserves precision for normal business data. */
function numberText(value: number): string {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 }).format(value)
}

function MetricsBlock({ block }: { block: RichMetricsBlock }) {
  return <div className={css.metrics}>
    {block.items.map((item, index) => {
      const direction = item.delta === undefined || item.delta === 0 ? 'flat' : item.delta > 0 ? 'up' : 'down'
      return <div className={css.metric} key={`${item.label}-${index}`}>
        <span className={css.metricLabel}>{item.label}</span>
        <strong className={css.metricValue}>{numberText(item.value)}{item.unit && <span className={css.metricUnit}>{item.unit}</span>}</strong>
        {item.delta !== undefined && <span className={css.metricDelta} data-direction={direction}>
          {direction === 'up' ? '↑ +' : direction === 'down' ? '↓ ' : '± '}{numberText(item.delta)}
        </span>}
      </div>
    })}
  </div>
}

function TasksBlock({ block, t }: { block: RichTasksBlock; t: T }) {
  return <ul className={css.tasks}>
    {block.items.map((item, index) => <li className={css.task} data-status={item.status} key={`${item.title}-${index}`}>
      <span className={css.taskMark} aria-hidden="true">{TASK_MARKS[item.status]}</span>
      <div className={css.taskBody}>
        <div className={css.taskHead}><span className={css.taskTitle}>{item.title}</span><span className={css.taskStatus}>{t(`task.${item.status}`)}</span></div>
        {item.detail && <span className={css.taskDetail}>{item.detail}</span>}
      </div>
    </li>)}
  </ul>
}

function ChoiceBlock({ block }: { block: RichChoiceBlock }) {
  return <section className={css.choice} aria-label={block.question}>
    <p className={css.choiceQuestion}>{block.question}</p>
    <div className={css.options} role="group" aria-label={block.question}>
      {block.options.map(option => <div className={css.option} key={option.id}>
        <span className={css.optionLabel}>{option.label}</span>
        {option.description && <span className={css.optionDescription}>{option.description}</span>}
      </div>)}
    </div>
  </section>
}

function Block({ block, t }: { block: RichBlock; t: T }) {
  switch (block.kind) {
    case 'summary': return <p className={css.summary} data-tone={block.tone}>{block.text}</p>
    case 'metrics': return <MetricsBlock block={block} />
    case 'tasks': return <TasksBlock block={block} t={t} />
    case 'choice': return <ChoiceBlock block={block} />
  }
}

/**
 * Render one present_rich call: preparation skeleton, native semantic view, or a safe error row.
 * @param props - keyed toolview payload and locale seat.
 * @returns the native rich-message card.
 */
export function RichMessage(props: RichMessageProps) {
  const { t } = props
  if (props.phase === 'preparing') {
    return <div className={`${css.card} ${css.loading}`} role="status" aria-busy="true" data-tool="present_rich" data-state="preparing">
      <span className={css.pulse} aria-hidden="true" /><span>{t('status.preparing')}</span>
    </div>
  }
  if (props.phase === 'start') {
    return <div className={`${css.card} ${css.loading}`} role="status" aria-busy="true" data-tool="present_rich" data-state="running">
      <span className={css.pulse} aria-hidden="true" /><span>{t('status.running')}</span>
    </div>
  }
  const { block } = props
  if (block.isError) {
    return <div className={`${css.card} ${css.error}`} role="note" data-tool="present_rich" data-state="error">
      <strong>{t('status.error')}</strong>
    </div>
  }
  const view = readView(rawResultArgs(block))
  if (view === null) {
    return <div className={`${css.card} ${css.error}`} role="note" data-tool="present_rich" data-state="error">
      <strong>{t('status.unsupported')}</strong>
    </div>
  }
  return <article className={css.card} aria-label={view.title} data-tool="present_rich" data-state="ok">
    <header className={css.header}>
      <span className={css.eyebrow}>Rich view</span>
      <h3 className={css.title}>{view.title}</h3>
      {view.subtitle && <p className={css.subtitle}>{view.subtitle}</p>}
    </header>
    <div className={css.blocks}>{view.blocks.map((block, index) => <Block key={`${block.kind}-${'id' in block ? block.id : index}`} block={block} t={t} />)}</div>
  </article>
}
