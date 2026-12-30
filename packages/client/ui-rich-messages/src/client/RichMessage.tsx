/** Native semantic rich-message view rendered from the recorded present_rich call. */
import { useId, useState } from 'react'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { ToolChatData } from '@deepseek-ai/dsh-client-ui-chat/client'
import {
  compileRichView,
  type RichBlock, type RichChoiceBlock, type RichCodeBlock, type RichMessagesProjection,
  type RichMetricsBlock, type RichProgressBlock, type RichTableBlock, type RichTasksBlock,
  type RichTimelineBlock, type RichView,
} from '@deepseek-ai/dsh-util-rich-view'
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

const KNOWN_KINDS: ReadonlySet<string> = new Set(['summary', 'metrics', 'tasks', 'choice', 'progress', 'code', 'table', 'timeline'])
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

/** 只读取记录的自有键，避免 constructor 等原型属性被误当成已记录的选项。 */
function ownRecord<T>(record: Readonly<Record<string, T>> | undefined, key: string): T | undefined {
  return record !== undefined && Object.hasOwn(record, key) ? record[key] : undefined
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

/** 原生进度条：值固定为 0-100 的完成百分比，读屏通过 aria-valuetext 听到带单位的数值。 */
function ProgressBlock({ block }: { block: RichProgressBlock }) {
  const id = useId()
  const valueText = `${numberText(block.value)}${block.unit === '%' ? '%' : ` ${block.unit}`}`
  return <div className={css.progress} data-tone={block.tone}>
    <div className={css.progressHead}>
      <label className={css.progressLabel} htmlFor={id}>{block.label}</label>
      <span className={css.progressValue} aria-hidden="true">{valueText}</span>
    </div>
    <progress id={id} className={css.progressBar} max={100} value={block.value} aria-valuetext={valueText} />
  </div>
}

/** 只读代码块：文本按原样交给 React 转义，不解析 HTML 也不执行脚本。 */
function CodeBlock({ block, t }: { block: RichCodeBlock; t: T }) {
  const label = block.title ?? block.language ?? t('code.label')
  return <figure className={css.codeBlock}>
    {(block.title !== undefined || block.language !== undefined) && <figcaption className={css.codeCaption}>
      {block.title !== undefined && <span className={css.codeTitle}>{block.title}</span>}
      {block.language !== undefined && <span className={css.codeLanguage}>{block.language}</span>}
    </figcaption>}
    <pre className={css.codePre} tabIndex={0} aria-label={label}><code>{block.code}</code></pre>
  </figure>
}

/** 只读数据表：表头用 th scope=col，外层可聚焦区域让键盘用户能横向滚动窄屏溢出内容。 */
function TableBlock({ block, t }: { block: RichTableBlock; t: T }) {
  const captionId = useId()
  const caption = block.caption ?? t('table.label')
  return <div className={css.tableRegion} role="region" aria-labelledby={captionId} tabIndex={0}>
    <table className={css.table}>
      <caption id={captionId} className={block.caption === undefined ? css.visuallyHidden : css.tableCaption}>{caption}</caption>
      <thead>
        <tr>{block.columns.map((column, index) => <th scope="col" key={`${column}-${index}`}>{column}</th>)}</tr>
      </thead>
      <tbody>
        {block.rows.map((row, rowIndex) => <tr key={rowIndex}>
          {row.map((cell, cellIndex) => <td key={cellIndex}>{cell}</td>)}
        </tr>)}
      </tbody>
    </table>
  </div>
}

/** 有序时间线：时间、标题和说明都是真实文本，完成项额外显示本地化状态。 */
function TimelineBlock({ block, t }: { block: RichTimelineBlock; t: T }) {
  return <ol className={css.timeline} role="list">
    {block.items.map((item, index) => <li className={css.timelineItem} data-tone={item.tone} data-done={item.done || undefined} key={`${item.time}-${item.title}-${index}`}>
      <span className={css.timelineMarker} aria-hidden="true">{item.done ? '✓' : ''}</span>
      <div className={css.timelineBody}>
        <div className={css.timelineHead}>
          <span className={css.timelineTime}>{item.time}</span>
          <span className={css.timelineTitle}>{item.title}</span>
          {item.done && <span className={css.timelineDone}>{t('timeline.done')}</span>}
        </div>
        {item.text !== undefined && <p className={css.timelineText}>{item.text}</p>}
      </div>
    </li>)}
  </ol>
}

function ChoiceBlock({ block, viewId, selectChoice, t, persistedOptionId }: {
  block: RichChoiceBlock
  viewId: string
  selectChoice: RichMessageInjected['selectChoice']
  t: T
  persistedOptionId?: string | undefined
}) {
  const [pending, setPending] = useState<string | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  // 只认当前选项列表里存在的已记录选项；旧投影里的陌生 id 不锁住按钮。
  const restored = persistedOptionId !== undefined && block.options.some(option => option.id === persistedOptionId)
    ? persistedOptionId : null
  const recorded = selected ?? restored
  const choose = async (optionId: string): Promise<void> => {
    if (pending !== null || recorded !== null) return
    setPending(optionId)
    setFailed(false)
    try {
      const result = await selectChoice(viewId, block.id, optionId)
      if (result.ok) setSelected(optionId)
      else setFailed(true)
    } catch (_choiceDeliveryFailed) {
      setFailed(true)
    } finally {
      setPending(null)
    }
  }
  return <section className={css.choice} aria-label={block.question}>
    <p className={css.choiceQuestion}>{block.question}</p>
    <div className={css.options} role="group" aria-label={block.question}>
      {block.options.map((option) => {
        const chosen = recorded === option.id
        return <button type="button" className={css.option} key={option.id} data-selected={chosen || undefined} aria-pressed={chosen} disabled={pending !== null || recorded !== null} onClick={() => void choose(option.id)}>
          <span className={css.optionLabel}>{option.label}</span>
          {option.description && <span className={css.optionDescription}>{option.description}</span>}
        </button>
      })}
    </div>
    {pending !== null && <span className={css.choiceNote} role="status">{t('choice.sending')}</span>}
    {recorded !== null && <span className={css.choiceNote} data-state="success" role="status">{t('choice.selected')}</span>}
    {failed && recorded === null && <span className={css.choiceNote} data-state="error" role="alert">{t('choice.failed')}</span>}
  </section>
}

function Block({ block, t, viewId, selectChoice, decisions }: {
  block: RichBlock
  t: T
  viewId: string
  selectChoice: RichMessageInjected['selectChoice']
  decisions?: Readonly<Record<string, string>> | undefined
}) {
  switch (block.kind) {
    case 'summary': return <p className={css.summary} data-tone={block.tone}>{block.text}</p>
    case 'metrics': return <MetricsBlock block={block} />
    case 'tasks': return <TasksBlock block={block} t={t} />
    case 'progress': return <ProgressBlock block={block} />
    case 'code': return <CodeBlock block={block} t={t} />
    case 'table': return <TableBlock block={block} t={t} />
    case 'timeline': return <TimelineBlock block={block} t={t} />
    case 'choice': return <ChoiceBlock block={block} viewId={viewId} selectChoice={selectChoice} t={t} persistedOptionId={ownRecord(decisions, block.id)} />
  }
}

function ViewCard({ view, viewId, t, selectChoice, decisions }: {
  view: RichView
  viewId: string
  t: T
  selectChoice: RichMessageInjected['selectChoice']
  decisions?: RichMessagesProjection['decisions'][string] | undefined
}) {
  return <article className={css.card} aria-label={view.title} data-tool="present_rich" data-state="ok">
    <header className={css.header}>
      <span className={css.eyebrow}>{t('view.eyebrow')}</span>
      <h3 className={css.title}>{view.title}</h3>
      {view.subtitle && <p className={css.subtitle}>{view.subtitle}</p>}
    </header>
    <div className={css.blocks}>{view.blocks.map((block, index) => <Block key={`${block.kind}-${'id' in block ? block.id : index}`} block={block} t={t} viewId={viewId} selectChoice={selectChoice} decisions={decisions} />)}</div>
  </article>
}

/**
 * Render one present_rich call: preparation skeleton, native semantic view, or a safe error row.
 * @param props - keyed toolview payload and locale seat.
 * @returns the native rich-message card.
 */
export function RichMessage(props: RichMessageProps) {
  const { t, useProjection } = props
  const projection = useProjection('richMessages')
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
  const viewId = String(props.block.callId)
  return <ViewCard view={view} viewId={viewId} t={t} selectChoice={props.selectChoice} decisions={ownRecord(projection?.decisions, viewId)} />
}

/**
 * Render successful present_rich calls beneath the completed Turn, outside the collapsible process disclosure.
 * @param props - Turn identity, injected live Chat source, localized copy, and Host action callback.
 * @returns a stack of native rich cards, or null when the Turn presented none.
 */
export function RichTurnTail({ turn, useRichCalls, useProjection, selectChoice, t }: RichTurnTailProps) {
  const calls = useRichCalls(String(turn.turn))
  const projection = useProjection('richMessages')
  if (calls === undefined) return null
  const cards = calls.flatMap(({ root }) => {
    if (!('kind' in root) || root.isError || root.name !== 'present_rich') return []
    const view = readView(root.call?.argsRaw ?? '')
    return view === null ? [] : [{ view, callId: String(root.callId) }]
  })
  if (cards.length === 0) return null
  return <div className={css.tailStack} data-native-rich-tail>{cards.map(card => <ViewCard key={`${card.callId}-${card.view.title}`} view={card.view} viewId={card.callId} t={t} selectChoice={selectChoice} decisions={ownRecord(projection?.decisions, card.callId)} />)}</div>
}
