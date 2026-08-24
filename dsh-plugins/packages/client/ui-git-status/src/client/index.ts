/**
 * Git-status plugin, browser half: registers the git-branch chip into the
 * session header utilities row. The chip reads the session's cwd through the
 * sessions list and asks the host `/git.branch` endpoint (served by
 * `dsh-host-git-status`) for the current branch.
 */
import type { ClientContext, SessionId, SessionSummary } from '@deepseek-ai/dsh-client-runtime/client'
// Type-only: pulls the locale plugin's Context merge (ctx.locale).
import type {} from '@deepseek-ai/dsh-client-locale/client'
// Type-only: pulls the ui-conversation SlotMap merge (the header utilities entry).
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import { GitBranchChip, type GitStatusInjected } from './GitBranchChip.tsx'
import { en, NS, zh, type GitStatusKey } from './locales.ts'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** The git-branch chip copy. */
    'git-status': GitStatusKey
  }
}

export { GitBranchChip } from './GitBranchChip.tsx'
export type { GitStatusInjected } from './GitBranchChip.tsx'

/** Required services: slot registration, the sessions list, and dictionaries. */
export const inject = ['slots', 'locale', 'sessions']

/**
 * Client plugin body: register the dictionaries and the header chip.
 * @param ctx - client root context.
 */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'ui-git-status: dictionaries')
  const sessions = ctx.sessions
  ctx.slots.inject('conversation.session.header.utilities', () => ctx.slots.register({
    name: 'conversation.session.header.utilities',
    id: 'git-status',
    order: 10,
    locale: NS,
    inject: (): GitStatusInjected => ({
      cwdOf: (sessionId: SessionId) => {
        const list = sessions.list.getSnapshot()
        const row = (list.byId as Record<string, SessionSummary | undefined>)[String(sessionId)]
        return row === undefined ? undefined : row.cwd
      },
    }),
  }, GitBranchChip))
}
