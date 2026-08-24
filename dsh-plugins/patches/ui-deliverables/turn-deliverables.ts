/**
 * Turn-scoped produced-file Definition and readers. Client-only and
 * model-free: the vocabulary is the mutation tools' own follow-along
 * `locations`, never the closing prose. Each produced entry also carries the
 * line counts of its change (from the diff hunks the tools present), so the
 * row can render codex-style `+X −Y` amounts per file.
 */
import type {
  ConversationNodeDefinition, ToolResultNode,
} from '@deepseek-ai/dsh-client-runtime/client'
import { isAppendSurfaceEvent } from '@deepseek-ai/dsh-client-runtime/client'
import type { MarkdownFileMentions } from '@deepseek-ai/dsh-client-ui-primitives'
import type { TurnTailOwnerProps } from '@deepseek-ai/dsh-client-ui-conversation/client'

/** One produced file: the path plus the change's added/removed line counts. */
export interface ProducedPath {
  readonly seq: number
  readonly path: string
  /** Lines added by this turn's changes to the file (0 when the view carried no hunks). */
  readonly added: number
  /** Lines removed by this turn's changes to the file (0 when the view carried no hunks). */
  readonly removed: number
}

/** Immutable produced-file facts published against one Turn. */
export interface DeliverablesTurnData {
  readonly produced: readonly ProducedPath[]
}

declare module '@deepseek-ai/dsh-client-runtime/client' {
  interface ConversationTurnDataMap {
    /** Successful mutation paths accumulated in this Turn. */
    deliverables: DeliverablesTurnData
  }
}

interface DeliverablesState extends DeliverablesTurnData {
  readonly turn: number
  readonly calls: ReadonlyMap<string, ToolResultNode['callView']>
}

/**
 * Count the changed lines of one diff hunk: a create (`oldText: null`) adds
 * the whole new text; an edit adds the new lines and removes the old ones.
 */
function hunkCounts(oldText: string | null, newText: string): { added: number; removed: number } {
  const lines = (text: string): number => (text === '' ? 0 : text.split('\n').length)
  return oldText === null
    ? { added: lines(newText), removed: 0 }
    : { added: lines(newText), removed: lines(oldText) }
}

/** One produced-file candidate: path plus the change's line counts. */
interface ProducedCandidate {
  readonly path: string
  readonly added: number
  readonly removed: number
}

/**
 * Paths and line counts a call view reports having created or changed, by
 * render intent rather than tool name: a diff card carries the applied hunks
 * (path + old/new text); a generic card whose kind is `edit` contributes its
 * locations without counts (the shape `str_replace_editor`'s insert
 * presents). Every other card produces nothing to open — a read looked, a
 * delete removed, a terminal ran. Only root call views enter this Turn
 * accumulator; nested Code Mode dispatches preserve the pre-assembly behavior
 * and do not contribute independently.
 */
function producedStats(
  view: ToolResultNode['callView'] | ToolResultNode['resultView'],
): readonly ProducedCandidate[] {
  if (view === null) return []
  if (view.card === 'diff') {
    // Both the call-time view (derived from the args) and the applied result
    // view carry the same hunk shape.
    return (view.diffs ?? []).map(diff => ({
      path: diff.path,
      added: hunkCounts(diff.oldText ?? null, diff.newText).added,
      removed: hunkCounts(diff.oldText ?? null, diff.newText).removed,
    }))
  }
  // Only the call-time generic view carries `kind`/`locations` (result
  // generic views have no file locations); `'kind' in view` narrows the union.
  if (view.card === 'generic' && 'kind' in view && view.kind === 'edit') {
    return (view.locations ?? []).map(location => ({ path: location.path, added: 0, removed: 0 }))
  }
  return []
}

/**
 * Files produced by one Turn data value.
 *
 * The source is the mutation tools' own follow-along `locations`, not the
 * closing prose: a produced file must be listed whether or not the model
 * remembered to name it. A mutation is recognized by render intent, not by
 * tool name — a diff card, or a generic card whose `kind` is `edit` (the shape
 * `str_replace_editor`'s insert presents) — so a new mutation tool joins by
 * declaring what it does. Reads contribute nothing (looking at a file does not
 * produce it), and neither do deletes (there is nothing left to open) or
 * failed calls. Paths keep first-seen order and appear once, so a file written
 * and then edited in the same turn is one entry.
 *
 * The Conversation Location index owns turn membership before this function
 * runs, so paths cannot spill across turns and this derivation does not infer
 * boundaries from neighboring presentation Nodes.
 * @param data - engine-published Deliverables data for one Turn.
 * @param seq - closing Assistant seq; later Tool settlements are excluded.
 * @returns Produced paths in first-seen order; empty when the turn wrote nothing.
 */
export function producedForClosing(
  data: Readonly<DeliverablesTurnData> | undefined,
  seq = Number.POSITIVE_INFINITY,
): readonly string[] {
  if (data === undefined) return []
  const paths: string[] = []
  const seen = new Set<string>()
  for (const produced of data.produced) {
    if (produced.seq > seq || seen.has(produced.path)) continue
    seen.add(produced.path)
    paths.push(produced.path)
  }
  return paths
}

/**
 * Produced files with their change line counts, for the row's chips.
 * Same ordering/dedup rules as {@link producedForClosing}; counts are summed
 * across a file's multiple settlements in the turn.
 * @param data - engine-published Deliverables data for one Turn.
 * @param seq - closing Assistant seq; later Tool settlements are excluded.
 * @returns Produced entries in first-seen order; empty when the turn wrote nothing.
 */
export function producedStatsForClosing(
  data: Readonly<DeliverablesTurnData> | undefined,
  seq = Number.POSITIVE_INFINITY,
): readonly ProducedPath[] {
  if (data === undefined) return []
  const out: ProducedPath[] = []
  const seen = new Map<string, number>()
  for (const produced of data.produced) {
    if (produced.seq > seq) continue
    const at = seen.get(produced.path)
    if (at === undefined) {
      seen.set(produced.path, out.length)
      out.push({ ...produced })
    } else {
      const entry = out[at]!
      out[at] = {
        ...entry,
        added: entry.added + produced.added,
        removed: entry.removed + produced.removed,
      }
    }
  }
  return out
}

/** Claim the turn-tail chain only when its closing turn produced files. */
export function selectProducedFiles(owner: TurnTailOwnerProps): readonly string[] | null {
  const paths = producedForClosing(owner.turn.data.get('deliverables'), owner.seq)
  return paths.length === 0 ? null : paths
}

/** Claim the turn-tail chain with counts; the row renders per-file +X −Y. */
export function selectProducedStats(owner: TurnTailOwnerProps): readonly ProducedPath[] | null {
  const stats = producedStatsForClosing(owner.turn.data.get('deliverables'), owner.seq)
  return stats.length === 0 ? null : stats
}

/** Turn-local successful mutation accumulator; it publishes no view Node. */
export const deliverablesDefinition: ConversationNodeDefinition<DeliverablesState> = {
  kind: 'deliverables',
  match: (event) => {
    if (event.type === 'turn/start') return { id: String(event.data.turn), role: 'start' }
    if (event.type === 'tool/call') return { id: String(event.data.turn), role: 'update' }
    if (event.type === 'tool/result' && isAppendSurfaceEvent(event)) {
      return { id: String(event.data.turn), role: 'update' }
    }
    return null
  },
  start: (_context, match) => {
    if (match.event.type !== 'turn/start') throw new Error('deliverables start requires turn/start')
    return { turn: match.event.data.turn, calls: new Map(), produced: [] }
  },
  update: (context, match) => {
    if (match.event.type === 'tool/call') {
      const calls = new Map(context.state.calls)
      calls.set(
        String(match.event.data.callId),
        match.view?.for === 'call' ? match.view.view : null,
      )
      return { ...context.state, calls }
    }
    if (match.event.type !== 'tool/result') return context.state
    const result = match.event.data.message.content[0]
    if (result.isError === true) return context.state
    const callId = String(match.event.data.message.source.callId)
    // The result view is authoritative once the call settles: the write/edit
    // tools return the applied hunks there. Fall back to the call-time view
    // (derived from the args) when the result carried no presentation view.
    const view = match.view?.for === 'result' ? match.view.view : context.state.calls.get(callId) ?? null
    const additions = producedStats(view)
      .map(stat => ({ seq: match.event.seq, path: stat.path, added: stat.added, removed: stat.removed }))
    return additions.length === 0
      ? context.state
      : { ...context.state, produced: [...context.state.produced, ...additions] }
  },
  buildLocationData: (context, scope) => scope !== 'turn' || context.state === undefined
    ? null
    : {
      kind: 'turn',
      turn: context.state.turn,
      key: 'deliverables',
      value: { produced: context.state.produced },
    },
}

/**
 * Trailing path segment, the part that identifies the file at a glance.
 * @param path - Slash- or backslash-separated path.
 * @returns The final segment, or the whole string when separator-free.
 */
export function basename(path: string): string {
  const at = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'))
  return at === -1 ? path : path.slice(at + 1)
}

/**
 * File-mention vocabulary over one turn's produced paths, for the closing
 * message's prose: an inline-code token opens the file it names. A token
 * resolves by exact path, or by being exactly the basename of exactly one
 * produced path — a basename two paths share stays inert rather than
 * guessing, so a mention link can never open the wrong file or 404.
 * @param paths - The turn's produced paths (tool order, already deduped).
 * @param openFile - The chat view's file opener.
 * @param label - Localizes the accessible open-label for a resolved path.
 * @returns The resolver MarkdownText consumes; the full path rides `title`,
 * the same disambiguator the row's chips carry.
 */
export function producedFileMentions(
  paths: readonly string[],
  openFile: (path: string) => void,
  label: (path: string) => string,
): MarkdownFileMentions {
  return {
    resolve(value) {
      const path = paths.includes(value) ? value : onlyPathWithBasename(paths, value)
      if (path === undefined) return undefined
      return { open: () => { openFile(path) }, label: label(path), title: path }
    },
  }
}

/** The single produced path whose basename is exactly `value`, else undefined. */
function onlyPathWithBasename(paths: readonly string[], value: string): string | undefined {
  const matches = paths.filter(path => basename(path) === value)
  return matches.length === 1 ? matches[0] : undefined
}
