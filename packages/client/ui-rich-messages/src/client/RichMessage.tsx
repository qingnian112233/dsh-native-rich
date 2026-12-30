/** Native semantic rich-message view rendered from the recorded present_rich call. */
import { useState } from 'react'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { ToolChatData } from '@deepseek-ai/dsh-client-ui-chat/client'
import { compileRichView, type RichBlock, type RichChoiceBlock, type RichMetricsBlock, type RichTasksBlock, type RichView } from '@deepseek-ai/dsh-util-rich-view'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { StartedToolCallViewProps, ToolCallViewProps } from '@deepseek-ai/dsh-client-ui-tool/client'
import type { NS } from './locales.ts'
import css from './RichMessage.module.css'

/** Host actions injected for one Session-scoped toolview. */
export interface RichMessageInjected {
  /** Deliver one option click to the owning Host Session. */
  selectChoice(viewId: string, choiceId: string, optionId: string): Promise<{ ok: boolean; error?: string }>
}

type RichMessageProps = ToolCallViewProps & PropsLocale<typeof NS> & InjectFace<RichMessageInjected>
type T = RichMessageProps['t']

/** Session-scoped callbacks and live Turn data injected into the native tail. */
export interface RichTurnTailInjected extends RichMessageInjected {
  keyedHooks: {
    /** Successful native presentations recorded by one Turn, in call order. */
    richCalls: (turn: string) => ObservableSnapshot<readonly ToolChatData[]>
  }
}

type RichTurnTailProps = PropsRuntime<'conversation.chat.turnTail'> & PropsLocale<typeof NS> & InjectFace<RichTurnTailInjected>

const KNOWN_KINDS: ReadonlySet<string> = new Set(['summary', 'metrics', 'tasks', 'choice'])
const TASK_MARKS = { pending: '○', running: '◐', done: '✓', blocked: '×' } as const

/** Parse recorded arguments and compile them; unknown future blocks are skipped by this build. */
function readView(raw: string): RichView | null {
  let parsed: unknown
  try { parsed = JSON.parse(raw) } catch (_truncatedJson) { return null }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null
  const record = parsed as Record<string, unknown>
  if (typeof record.title !== 'string' || !Array.isArray(record.blocks)) return null
  const blocks = record.blocks.filter(block => typeof block === 'object' && block !== null
    && 'kind' in block && typeof block.kind === 'string' && KNOWN_KINDS.has(block.kind))
  const candidate = blocks.length !== record.blocks.length
    ? { ...record, blocks }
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

function ChoiceBlock({ block, viewId, selectChoice, t }: { block: RichChoiceBlock; viewId: string; selectChoice: RichMessageInjected['selectChoice']; t: T }) {
  const [pending, setPending] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const choose = async (optionId: string): Promise<void> => {
    if (pending !== null || selected !== null) return
    setPending(optionId)
    setFailed(false)
    const result = await selectChoice(viewId, block.id, optionId)
    setPending(null)
    if (result.ok) setSelected(optionId)
    else setFailed(true)
  }
  return <section className={css.choice} aria-label={block.question}>
    <p className={css.choiceQuestion}>{block.question}</p>
    <div className={css.options} role="group" aria-label={block.question}>
      {block.options.map(option => <button type="button" className={css.option} key={option.id} data-selected={selected === option.id || undefined} aria-pressed={selected === option.id} disabled={pending !== null || selected !== null} onClick={() => void choose(option.id)}>
        <span className={css.optionLabel}>{option.label}</span>
        {option.description && <span className={css.optionDescription}>{option.description}</span>}
      </button>)}
    </div>
    {pending !== null && <span className={css.choiceNote} role="status">{t('choice.sending')}</span>}
    {selected !== null && <span className={css.choiceNote} data-state="success" role="status">{t('choice.selected')}</span>}
    {failed && <span className={css.choiceNote} data-state="error" role="alert">{t('choice.failed')}</span>}
  </section>
}

function Block({ block, t, viewId, selectChoice }: { block: RichBlock; t: T; viewId: string; selectChoice: RichMessageInjected['selectChoice'] }) {
  switch (block.kind) {
    case 'summary': return <p className={css.summary} data-tone={block.tone}>{block.text}</p>
    case 'metrics': return <MetricsBlock block={block} />
    case 'tasks': return <TasksBlock block={block} t={t} />
    case 'choice': return <ChoiceBlock block={block} viewId={viewId} selectChoice={selectChoice} t={t} />
  }
}

function ViewCard({ view, viewId, t, selectChoice }: { view: RichView; viewId: string; t: T; selectChoice: RichMessageInjected['selectChoice'] }) {
  return <article className={css.card} aria-label={view.title} data-tool="present_rich" data-state="ok">
    <header className={css.header}>
      <span className={css.eyebrow}>{t('view.eyebrow')}</span>
      <h3 className={css.title}>{view.title}</h3>
      {view.subtitle && <p className={css.subtitle}>{view.subtitle}</p>}
    </header>
    <div className={css.blocks}>{view.blocks.map((block, index) => <Block key={`${block.kind}-${'id' in block ? block.id : index}`} block={block} t={t} viewId={viewId} selectChoice={selectChoice} />)}</div>
  </article>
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
    return <div className={`${css.card} ${css.error}`} role="note" data-tool="present_rich" data-state="invalid">
      <strong>{t('status.invalid')}</strong>
    </div>
  }
  const view = readView(rawResultArgs(block))
  if (view === null) {
    return <div className={`${css.card} ${css.error}`} role="note" data-tool="present_rich" data-state="error">
      <strong>{t('status.unsupported')}</strong>
    </div>
  }
  return <ViewCard view={view} viewId={String(props.block.callId)} t={t} selectChoice={props.selectChoice} />
}

/**
 * Render successful present_rich calls beneath the completed Turn, outside the collapsible process disclosure.
 * @param props - Turn identity, injected live Chat source, localized copy, and Host action callback.
 * @returns a stack of native rich cards, or null when the Turn presented none.
 */
export function RichTurnTail({ turn, useRichCalls, selectChoice, t }: RichTurnTailProps) {
  const calls = useRichCalls(String(turn.turn))
  if (calls === undefined) return null
  const cards = calls.flatMap(({ root }) => {
    if (!('kind' in root) || root.isError || root.name !== 'present_rich') return []
    const view = readView(root.call?.argsRaw ?? '')
    return view === null ? [] : [{ view, callId: String(root.callId) }]
  })
  if (cards.length === 0) return null
  return <div className={css.tailStack} data-native-rich-tail>{cards.map(card => <ViewCard key={`${card.callId}-${card.view.title}`} view={card.view} viewId={card.callId} t={t} selectChoice={selectChoice} />)}</div>
}
