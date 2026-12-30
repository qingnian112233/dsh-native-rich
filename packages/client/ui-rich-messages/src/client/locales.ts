/** Localized copy owned by the native rich-message view. */

/** Dictionary namespace owned by this plugin. */
export const NS = 'richMessages'

/** Simplified Chinese dictionary. */
export const zh = {
  'view.eyebrow': '富视图',
  'status.preparing': '正在准备内容',
  'status.running': '正在整理富内容',
  'status.invalid': '富内容参数有误，已退回普通回答',
  'status.unsupported': '部分内容暂时无法显示',
  'choice.sending': '正在把你的选择交给助手',
  'choice.selected': '已记录你的选择',
  'choice.failed': '选择没有送达，请重试',
  'task.pending': '待处理',
  'task.running': '进行中',
  'task.done': '已完成',
  'task.blocked': '受阻',
  'code.label': '代码',
  'table.label': '数据表',
  'timeline.done': '已完成',
} as const

/** Locale key union. */
export type RichMessagesKey = keyof typeof zh

/** English dictionary. */
export const en: Record<RichMessagesKey, string> = {
  'view.eyebrow': 'Rich view',
  'status.preparing': 'Preparing content',
  'status.running': 'Organizing rich content',
  'status.invalid': 'Rich content arguments were invalid; the reply continues as text',
  'status.unsupported': 'Some content is temporarily unavailable',
  'choice.sending': 'Sending your choice to the assistant',
  'choice.selected': 'Your choice was recorded',
  'choice.failed': 'The choice was not delivered. Try again.',
  'task.pending': 'Pending',
  'task.running': 'In progress',
  'task.done': 'Done',
  'task.blocked': 'Blocked',
  'code.label': 'Code',
  'table.label': 'Data table',
  'timeline.done': 'Done',
}
