/** `git-status` namespace dictionaries. */

/** Dictionary namespace owned by this plugin. */
export const NS = 'git-status'

/** Simplified Chinese dictionary (the key-set source of truth). */
export const zh = {
  'branch.label': '分支',
  'branch.title': '当前分支：{branch}',
  'branch.loading': '…',
  'branch.none': '无 Git 分支',
} as const

/** English dictionary (same key set). */
export const en: Record<GitStatusKey, string> = {
  'branch.label': 'Branch',
  'branch.title': 'Current branch: {branch}',
  'branch.loading': '…',
  'branch.none': 'No git branch',
}

/** Union of this namespace's dictionary keys. */
export type GitStatusKey = keyof typeof zh
