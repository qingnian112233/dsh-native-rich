/** Localized copy owned by the native rich-message view. */

/** Dictionary namespace owned by this plugin. */
export const NS = 'richMessages'

/** Simplified Chinese dictionary. */
export const zh = {
  'view.eyebrow': '富视图',
  'status.preparing': '正在准备内容',
  'status.running': '正在整理富内容',
  'status.error': '富内容暂时无法显示',
  'status.unsupported': '部分内容暂时无法显示',
  'task.pending': '待处理',
  'task.running': '进行中',
  'task.done': '已完成',
  'task.blocked': '受阻',
} as const

/** Locale key union. */
export type RichMessagesKey = keyof typeof zh

/** English dictionary. */
export const en: Record<RichMessagesKey, string> = {
  'view.eyebrow': 'Rich view',
  'status.preparing': 'Preparing content',
  'status.running': 'Organizing rich content',
  'status.error': 'Rich content is temporarily unavailable',
  'status.unsupported': 'Some content is temporarily unavailable',
  'task.pending': 'Pending',
  'task.running': 'In progress',
  'task.done': 'Done',
  'task.blocked': 'Blocked',
}
