/**
 * Desktop-pet notification bridge, browser half. Watches the current
 * session's conversation snapshot for turn completion and tool errors, and
 * pushes compact notifications to the desktop shell's pet window via
 * `window.dshDesktop.notify` when running inside the desktop shell. Snapshot
 * driven: baselines are seeded silently, so opening an old session does not
 * replay its history as pet bubbles — only NEW activity announces.
 */
import type {
  ClientContext, ConversationSnapshot, SessionId,
} from '@deepseek-ai/dsh-client-runtime/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import { petNotify } from './bridge.ts'
import { en, NS, zh, type DesktopPetKey } from './locales.ts'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** The pet bridge copy. */
    'desktop-pet': DesktopPetKey
  }
}

/** One session's announcement watermark (replay suppression). */
interface SessionWatermark {
  /** Highest announced turn/end seq. */
  turnEndSeq: number
  /** Highest announced tool-error result seq. */
  errorSeq: number
}

/** Structural view of the deliverables turn data (owned by ui-deliverables). */
interface TurnDeliverables {
  readonly produced: readonly { readonly path: string; readonly added: number; readonly removed: number }[]
}

/** Fold one turn's produced files into the pet summary numbers. */
function foldTurn(data: TurnDeliverables | undefined): { files: number; added: number; removed: number } {
  if (data === undefined) return { files: 0, added: 0, removed: 0 }
  const paths = new Set<string>()
  let added = 0
  let removed = 0
  for (const entry of data.produced) {
    paths.add(entry.path)
    added += entry.added
    removed += entry.removed
  }
  return { files: paths.size, added, removed }
}

/**
 * Diff one snapshot against the session watermark and announce anything new.
 * @param snapshot - the current conversation snapshot.
 * @param watermark - the session's announcement watermark (mutated in place).
 * @param t - the localized translate seat.
 */
function scanSnapshot(
  snapshot: ConversationSnapshot,
  watermark: SessionWatermark,
  t: (key: DesktopPetKey, params?: Record<string, unknown>) => string,
): void {
  // Turn completion: turnEnds maps completed turn numbers to their end seq.
  for (const [turn, seq] of snapshot.turnEnds) {
    if (seq <= watermark.turnEndSeq) continue
    watermark.turnEndSeq = seq
    const turnData = snapshot.chat.timeline.turns.get(turn)?.data
    const deliverables = (turnData?.get as (key: string) => unknown | undefined)('deliverables') as TurnDeliverables | undefined
    const { files, added, removed } = foldTurn(deliverables)
    petNotify({
      title: t('turn.done'),
      body: files === 0
        ? t('turn.noFiles')
        : t('turn.body', { count: String(files), added: String(added), removed: String(removed) }),
      kind: 'turn',
    })
  }
  // Tool errors: any settled tool-result node flagged as an error.
  for (const node of snapshot.chat.legacy.nodes) {
    if (node.kind !== 'tool-result') continue
    if (!node.isError || node.seq <= watermark.errorSeq) continue
    watermark.errorSeq = node.seq
    const name = node.call?.name ?? node.error?.name ?? 'tool'
    petNotify({
      title: t('tool.error'),
      body: t('tool.errorBody', { name }),
      kind: 'error',
    })
  }
}

/** Services required: the sessions list plus the locale seat. */
export const inject = ['sessions', 'locale']

/**
 * Client plugin body: watch the current session's snapshot and forward new
 * activity to the pet window. Baselines seed silently; only post-baseline
 * turn ends and tool errors announce.
 * @param ctx - client root context.
 */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'ui-desktop-pet: dictionaries')
  const t = ctx.locale.bind(NS)
  const sessions = ctx.sessions
  const watermarks = new Map<SessionId, SessionWatermark>()

  const observe = (sessionId: SessionId): (() => void) | undefined => {
    const binding = sessions.binding(sessionId)
    if (binding === undefined) return undefined
    let watermark = watermarks.get(sessionId)
    if (watermark === undefined) {
      watermark = { turnEndSeq: 0, errorSeq: 0 }
      watermarks.set(sessionId, watermark)
    }
    // Seed the watermark from the current snapshot (no announcement for
    // already-present history), then announce future changes.
    const snapshot = binding.session.getSnapshot()
    for (const seq of snapshot.turnEnds.values()) watermark.turnEndSeq = Math.max(watermark.turnEndSeq, seq)
    for (const node of snapshot.chat.legacy.nodes) {
      if (node.kind === 'tool-result' && node.isError) watermark.errorSeq = Math.max(watermark.errorSeq, node.seq)
    }
    return binding.session.subscribe(() => {
      scanSnapshot(binding.session.getSnapshot(), watermark, t)
    })
  }

  // Follow the current session: seed for what is already open, then resubscribe
  // when the selection moves.
  let current = sessions.list.getSnapshot().current
  let disposeCurrent: (() => void) | undefined = current === undefined ? undefined : observe(current)
  ctx.effect(() => sessions.list.subscribe(() => {
    const next = sessions.list.getSnapshot().current
    if (next === current) return
    disposeCurrent?.()
    current = next
    disposeCurrent = next === undefined ? undefined : observe(next)
  }), 'ui-desktop-pet: current session watcher')
  ctx.effect(() => () => { disposeCurrent?.() }, 'ui-desktop-pet: teardown')
}
