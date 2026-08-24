/**
 * Pure line-counting and fold helpers for live code-change stats.
 *
 * The client receives a `ToolEventView` for each tool event; mutation tools
 * present a `card: 'diff'` view whose `diffs` carry per-path before/after
 * text. We fold those hunks into files-touched and +added/−removed line
 * counts, mirroring the durable `sessionStats` projection's posture: the
 * figures live on the conversation snapshot, so paging/compaction can only
 * change what the loaded window shows (the live strip reflects the current
 * surface, exactly like StatsLine's window fallback).
 */

import type { DiffHunk } from '@deepseek-ai/dsh-client-ui-primitives'

/** One file's accumulated change counts within a fold window. */
export interface CodeStatsFile {
  readonly path: string
  readonly added: number
  readonly removed: number
}

/** Folded totals: unique files plus summed added/removed lines. */
export interface CodeStatsTotals {
  readonly files: readonly CodeStatsFile[]
  /** Unique file count (deduped by path). */
  readonly count: number
  readonly added: number
  readonly removed: number
}

/** Empty totals (stable reference for the no-activity state). */
export const EMPTY_STATS: CodeStatsTotals = Object.freeze({
  files: Object.freeze([]),
  count: 0,
  added: 0,
  removed: 0,
})

/** Count the lines of one text chunk; an absent chunk counts zero. */
export function countLines(text: string | null | undefined): number {
  if (text === undefined || text === null || text === '') return 0
  return text.split('\n').length
}

/**
 * Fold one diff hunk into a running per-path accumulator. `oldText === null`
 * means a new-file create: the whole `newText` is added, nothing removed.
 * @param files - mutable accumulator keyed by path (caller-owned).
 * @param hunk - the diff hunk to fold.
 */
export function foldHunk(files: Map<string, { added: number; removed: number }>, hunk: DiffHunk): void {
  const entry = files.get(hunk.path) ?? { added: 0, removed: 0 }
  entry.added += countLines(hunk.newText)
  entry.removed += countLines(hunk.oldText)
  files.set(hunk.path, entry)
}

/** Materialize a map accumulator into immutable totals. */
export function totalsOf(accumulator: ReadonlyMap<string, { added: number; removed: number }>): CodeStatsTotals {
  if (accumulator.size === 0) return EMPTY_STATS
  let added = 0
  let removed = 0
  const files: CodeStatsFile[] = []
  for (const [path, entry] of accumulator) {
    added += entry.added
    removed += entry.removed
    files.push(Object.freeze({ path, added: entry.added, removed: entry.removed }))
  }
  return Object.freeze({ files: Object.freeze(files), count: files.length, added, removed })
}

/**
 * Extract well-formed diff hunks from an unverified `card: 'diff'` view.
 * Mirrors ui-tool's narrowing: a malformed payload routes to no stats rather
 * than crashing the dock row.
 * @param diffs - the view's `diffs` field, unverified.
 * @returns the usable hunks, or null when the payload is not a diff list.
 */
export function narrowDiffs(diffs: unknown): DiffHunk[] | null {
  if (!Array.isArray(diffs) || diffs.length === 0) return null
  const out: DiffHunk[] = []
  for (const hunk of diffs) {
    if (typeof hunk !== 'object' || hunk === null) return null
    const { path, oldText, newText } = hunk as Record<string, unknown>
    if (typeof path !== 'string') return null
    if (oldText !== null && typeof oldText !== 'string') return null
    if (typeof newText !== 'string') return null
    out.push({ path, oldText, newText })
  }
  return out
}
