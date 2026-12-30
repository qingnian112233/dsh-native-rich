// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ReactElement } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { StartedToolCall, ToolChatData, ToolResultNode } from '@deepseek-ai/dsh-client-ui-chat/client'
import type { ToolCallOwnerProps } from '@deepseek-ai/dsh-client-ui-tool/client'
import { makeTranslate } from '@deepseek-ai/dsh-client-test-runtime'
import { zh as commonZh } from '@deepseek-ai/dsh-client-locale/src/locales/zh.ts'
import { PartialArguments } from '@deepseek-ai/dsh-util-values'
import { RichMessage, RichTurnTail } from '../src/client/RichMessage.tsx'
import { zh } from '../src/client/locales.ts'

type RichMessageProps = Parameters<typeof RichMessage>[0]
const t: RichMessageProps['t'] = makeTranslate(zh, commonZh)
const cleanups: Array<() => void> = []
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup()
  cleanup()
})

const args = {
  title: '经营周报',
  subtitle: '本周摘要',
  blocks: [
    { kind: 'summary', text: '增长质量提高。', tone: 'success' },
    { kind: 'metrics', items: [{ label: '收入', value: 128, unit: '万元', delta: 12.4 }, { label: '客户', value: 42, delta: -1.8 }] },
    { kind: 'tasks', items: [{ title: '验证留存', status: 'running', detail: '观察七天' }, { title: '整理数据', status: 'done' }] },
    { kind: 'choice', id: 'next-step', question: '下一步先看什么？', options: [{ id: 'retention', label: '留存', description: '观察长期质量' }, { id: 'revenue', label: '收入' }] },
  ],
}

function result(raw: unknown, over: Partial<ToolResultNode> = {}): ToolResultNode {
  const argsRaw = typeof raw === 'string' ? raw : JSON.stringify(raw)
  return {
    kind: 'tool-result', seq: 3, time: 3_000, callId: 'call-rich',
    name: 'present_rich', args: PartialArguments.fromText(argsRaw),
    call: { name: 'present_rich', argsRaw }, callTime: 2_000,
    content: [{ type: 'text', text: 'Presented rich view: 2 metrics, 2 tasks, 1 choice' }],
    isError: false, subCalls: [], ...over,
  }
}

function props(block: RichMessageProps['block'], selectChoice = vi.fn<RichMessageProps['selectChoice']>().mockResolvedValue({ ok: true })): RichMessageProps {
  const owner: ToolCallOwnerProps = {
    callId: 'call-rich', toolName: 'present_rich',
    ...('kind' in block ? { phase: 'result' as const, block }
      : block.phase === 'preparing' ? { phase: 'preparing' as const, block } : { phase: 'start' as const, block }),
    useDisclosure: () => ({ expanded: false, setExpanded: vi.fn(), toggle: vi.fn() }),
    loadImage: vi.fn<ToolCallOwnerProps['loadImage']>(),
    openFile: vi.fn(),
  }
  return { ...owner, t, selectChoice } as RichMessageProps
}

describe('RichMessage native toolview', () => {
  it('shows a calm preparation state without parsing arguments', () => {
    const view = render(<RichMessage {...props({
      phase: 'preparing', args: PartialArguments.EMPTY, callId: 'call-rich', name: 'present_rich', turn: 1, step: 1, time: 1, subCalls: [],
    })} />)
    cleanups.push(() => view.unmount())
    expect(screen.getByRole('status').textContent).toContain('正在准备内容')
    expect(view.container.querySelector('[data-tool="present_rich"]')?.getAttribute('data-state')).toBe('preparing')
  })

  it('stays loading while the call is running even if partial JSON is incomplete', () => {
    const argsRaw = '{"title":"经营周报","blocks":[{"kind":"summary"'
    const running: StartedToolCall = {
      phase: 'start', args: PartialArguments.fromText(argsRaw), callId: 'call-rich', name: 'present_rich',
      argsRaw, turn: 1, step: 1, time: 2_000, subCalls: [],
    }
    const view = render(<RichMessage {...props(running)} />)
    cleanups.push(() => view.unmount())
    expect(screen.getByRole('status').textContent).toContain('正在整理富内容')
    expect(view.queryByText('经营周报')).toBeNull()
  })

  it('renders all four semantic blocks as readable native content without raw JSON', () => {
    const view = render(<RichMessage {...props(result(args))} />)
    cleanups.push(() => view.unmount())
    expect(view.container.querySelector('[data-tool="present_rich"]')?.getAttribute('data-state')).toBe('ok')
    expect(screen.getByRole('article', { name: '经营周报' })).toBeTruthy()
    expect(screen.getByText('本周摘要')).toBeTruthy()
    expect(screen.getByText('增长质量提高。')).toBeTruthy()
    expect(screen.getByText('128')).toBeTruthy()
    expect(screen.getByText('万元')).toBeTruthy()
    expect(screen.getByText('验证留存')).toBeTruthy()
    expect(screen.getByText('进行中')).toBeTruthy()
    expect(screen.getByText('下一步先看什么？')).toBeTruthy()
    expect(screen.getByText('观察长期质量')).toBeTruthy()
    expect(view.container.textContent).not.toContain('"blocks"')
    expect(view.container.querySelectorAll('button')).toHaveLength(2)
  })

  it('sends a choice click to the Host once and reflects the recorded selection', async () => {
    const selectChoice = vi.fn<RichMessageProps['selectChoice']>().mockResolvedValue({ ok: true })
    const view = render(<RichMessage {...props(result(args), selectChoice)} />)
    cleanups.push(() => view.unmount())
    const retention = screen.getByRole('button', { name: /留存/ })
    const revenue = screen.getByRole('button', { name: '收入' })
    fireEvent.click(retention)
    await waitFor(() => expect(retention.getAttribute('aria-pressed')).toBe('true'))
    expect(selectChoice).toHaveBeenCalledTimes(1)
    expect(selectChoice).toHaveBeenCalledWith('call-rich', 'next-step', 'retention')
    expect(retention.hasAttribute('disabled')).toBe(true)
    expect(revenue.hasAttribute('disabled')).toBe(true)
    expect(screen.getByText('已记录你的选择')).toBeTruthy()
    fireEvent.click(revenue)
    expect(selectChoice).toHaveBeenCalledTimes(1)
  })

  it('keeps choices retryable when Host delivery fails', async () => {
    const selectChoice = vi.fn<RichMessageProps['selectChoice']>().mockResolvedValue({ ok: false, error: 'offline' })
    const view = render(<RichMessage {...props(result(args), selectChoice)} />)
    cleanups.push(() => view.unmount())
    const retention = screen.getByRole('button', { name: /留存/ })
    fireEvent.click(retention)
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('选择没有送达'))
    expect(retention.hasAttribute('disabled')).toBe(false)
    expect(retention.getAttribute('aria-pressed')).toBe('false')
  })

  it('ignores unknown future semantic blocks while keeping already valid blocks', () => {
    const future = { ...args, blocks: [...args.blocks, { kind: 'timeline', at: 'tomorrow', label: 'Future' }] }
    const view = render(<RichMessage {...props(result(future))} />)
    cleanups.push(() => view.unmount())
    expect(view.container.querySelector('[data-tool="present_rich"]')?.getAttribute('data-state')).toBe('ok')
    expect(screen.getByText('经营周报')).toBeTruthy()
    expect(view.container.textContent).not.toContain('Future')
  })

  it('maps tool errors and malformed arguments to localized safe rows', () => {
    const first = render(<RichMessage {...props(result(args, { isError: true, content: [{ type: 'text', text: 'Invalid rich view: stack secret' }] }))} />)
    cleanups.push(() => first.unmount())
    expect(first.container.textContent).toContain('富内容参数有误')
    expect(first.container.textContent).not.toContain('暂时无法显示')
    expect(first.container.textContent).not.toContain('stack secret')
    first.unmount()
    const second = render(<RichMessage {...props(result('{"title":'))} />)
    cleanups.push(() => second.unmount())
    expect(second.container.textContent).toContain('部分内容暂时无法显示')
  })
})

describe('RichTurnTail', () => {
  it('renders successful views beneath the Turn and ignores failed attempts', () => {
    const success = { root: result(args) } as ToolChatData
    const failed = { root: result(args, { callId: 'bad-call', isError: true, content: [{ type: 'text', text: 'invalid' }] }) } as ToolChatData
    const running = { root: { phase: 'start', args: PartialArguments.EMPTY, callId: 'running', name: 'present_rich', argsRaw: '', turn: 1, step: 1, time: 1, subCalls: [] } } as ToolChatData
    const component = RichTurnTail as (props: Record<string, unknown>) => ReactElement | null
    const view = render(component({
      turn: { turn: 1 }, seq: 3, openFile: vi.fn(), t,
      selectChoice: vi.fn<RichMessageProps['selectChoice']>().mockResolvedValue({ ok: true }),
      useRichCalls: () => [failed, running, success],
    }))
    cleanups.push(() => view.unmount())
    expect(view.container.querySelector('[data-native-rich-tail]')).not.toBeNull()
    expect(screen.getAllByRole('article')).toHaveLength(1)
    expect(screen.getByText('经营周报')).toBeTruthy()
    expect(view.container.textContent).not.toContain('invalid')
  })

  it('renders nothing for a Turn without successful presentations', () => {
    const component = RichTurnTail as (props: Record<string, unknown>) => ReactElement | null
    const view = render(component({
      turn: { turn: 2 }, seq: 4, openFile: vi.fn(), t,
      selectChoice: vi.fn(), useRichCalls: () => [],
    }))
    cleanups.push(() => view.unmount())
    expect(view.container.textContent).toBe('')
  })
})
