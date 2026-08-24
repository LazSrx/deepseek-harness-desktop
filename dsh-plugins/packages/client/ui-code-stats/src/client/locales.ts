/** `code-stats` namespace dictionaries. */

/** Dictionary namespace owned by this plugin. */
export const NS = 'code-stats'

/** Simplified Chinese dictionary (the key-set source of truth). */
export const zh = {
  'dock.live': '正在修改 {count} 个文件 · +{added} −{removed}',
  'dock.totals': '本轮已改 {count} 个文件 · +{added} −{removed}',
  'dock.idle': '共修改 {count} 个文件 · +{added} −{removed}',
}

/** English dictionary (same key set). */
export const en: Record<CodeStatsKey, string> = {
  'dock.live': 'Editing {count} file(s) · +{added} −{removed}',
  'dock.totals': 'This turn: {count} file(s) · +{added} −{removed}',
  'dock.idle': '{count} file(s) changed · +{added} −{removed}',
}

/** Union of this namespace's dictionary keys. */
export type CodeStatsKey = keyof typeof zh
