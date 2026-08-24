/**
 * Live code-change strip for the composer dock. Folds the conversation
 * snapshot's tool-result nodes (diff cards) into session-wide files/+X −Y
 * totals, updating in real time as tool results stream in — the Web analogue
 * of codex's live file-change counter.
 */

import { memo, useMemo } from 'react'
import type { ConversationNode, ConversationSnapshot } from '@deepseek-ai/dsh-client-runtime/client'
import type { PropsLocale, SnapshotSelectorHook } from '@deepseek-ai/dsh-client-ui-slots'
import { foldHunk, narrowDiffs, totalsOf, type CodeStatsTotals } from './stats.ts'
import type { NS } from './locales.ts'

/** Props: the conversation-snapshot selector plus the owning dock's locale seat. */
export type CodeStatsDockProps = {
  useSession: SnapshotSelectorHook<ConversationSnapshot>
} & PropsLocale<typeof NS>

/**
 * Fold every settled tool-result node whose result view is a diff card.
 * Running calls have no result view yet; each result lands the moment its
 * tool settles, so the strip ticks forward as the agent works.
 * @param nodes - the snapshot's conversation nodes.
 * @returns immutable session totals.
 */
export function foldSnapshot(nodes: readonly ConversationNode[]): CodeStatsTotals {
  const accumulator = new Map<string, { added: number; removed: number }>()
  for (const node of nodes) {
    if (node.kind !== 'tool-result') continue
    if (node.isError) continue
    const view = node.resultView
    if (view === null || view.card !== 'diff') continue
    const hunks = narrowDiffs(view.diffs)
    if (hunks === null) continue
    for (const hunk of hunks) foldHunk(accumulator, hunk)
  }
  return totalsOf(accumulator)
}

/**
 * Render one compact line: files touched with added/removed line counts.
 * @param props - snapshot selector and locale seat.
 * @returns the stats strip, or null while nothing has changed.
 */
export const CodeStatsDock = memo(function CodeStatsDock({ useSession, t }: CodeStatsDockProps) {
  const nodes = useSession(s => s.chat.legacy.nodes)
  const stats = useMemo(() => foldSnapshot(nodes), [nodes])
  if (stats.count === 0) return null
  const label = t('dock.totals', {
    count: String(stats.count),
    added: String(stats.added),
    removed: String(stats.removed),
  })
  return (
    <span
      data-code-stats-dock
      style={{
        color: 'var(--dsw-alias-label-secondary, inherit)',
        fontSize: 12,
        lineHeight: '18px',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
      }}
    >
      {label}
    </span>
  )
})
