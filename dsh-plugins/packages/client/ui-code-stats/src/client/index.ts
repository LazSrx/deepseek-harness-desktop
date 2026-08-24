/**
 * Code-stats plugin, browser half: registers the live code-change strip into
 * the composer dock (conversation.composer.dock list), codex-style. It owns
 * no store: the strip folds the conversation snapshot directly, so it ticks
 * forward in real time as tool results stream in and needs no event listener.
 */
import type { ClientContext } from '@deepseek-ai/dsh-client-runtime/client'
// Type-only: pulls the locale plugin's Context merge (ctx.locale).
import type {} from '@deepseek-ai/dsh-client-locale/client'
// Type-only: pulls the ui-conversation SlotMap merge (the composer dock entry).
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import { CodeStatsDock } from './CodeStatsDock.tsx'
import { en, NS, zh, type CodeStatsKey } from './locales.ts'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** The code-stats strip copy. */
    'code-stats': CodeStatsKey
  }
}

export { CodeStatsDock } from './CodeStatsDock.tsx'
export { EMPTY_STATS, foldHunk, narrowDiffs, totalsOf } from './stats.ts'
export type { CodeStatsFile, CodeStatsTotals } from './stats.ts'

/** Required services: slot registration plus the dock dictionaries. */
export const inject = ['slots', 'locale']

/**
 * Client plugin body: register the dictionaries and the composer-dock entry.
 * @param ctx - client root context.
 */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'ui-code-stats: dictionaries')
  ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
    name: 'conversation.composer.dock',
    id: 'code-stats',
    order: 1,
    locale: NS,
  }, CodeStatsDock))
}
