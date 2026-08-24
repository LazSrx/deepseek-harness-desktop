/** `desktop-pet` namespace dictionaries. */

/** Dictionary namespace owned by this plugin. */
export const NS = 'desktop-pet'

/** Simplified Chinese dictionary (the key-set source of truth). */
export const zh = {
  'turn.done': '回合完成',
  'turn.body': '修改了 {count} 个文件 · +{added} −{removed}',
  'turn.noFiles': '本轮无文件改动',
  'tool.error': '工具出错',
  'tool.errorBody': '{name} 执行失败：{message}',
  'session.ready': '会话就绪',
} as const

/** English dictionary (same key set). */
export const en: Record<DesktopPetKey, string> = {
  'turn.done': 'Turn complete',
  'turn.body': '{count} file(s) changed · +{added} −{removed}',
  'turn.noFiles': 'No files changed this turn',
  'tool.error': 'Tool error',
  'tool.errorBody': '{name} failed: {message}',
  'session.ready': 'Session ready',
}

/** Union of this namespace's dictionary keys. */
export type DesktopPetKey = keyof typeof zh
