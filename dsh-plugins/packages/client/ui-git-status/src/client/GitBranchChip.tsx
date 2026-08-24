/**
 * Git-branch chip for the session header utilities row. Fetches the current
 * branch of the session's working directory from the host `/git.branch`
 * endpoint (served by `dsh-host-git-status`), refreshing on session switch
 * and on click.
 */

import { useEffect, useRef, useState } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-client-runtime/client'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import type { NS } from './locales.ts'

/** Injected face: resolve one session's working directory. */
export interface GitStatusInjected {
  /** The session's working directory, or undefined when unknown. */
  cwdOf: (sessionId: SessionId) => string | undefined
}

/** Props: session runtime, cwd resolver, and the locale seat. */
export type GitBranchChipProps = {
  /** The owning session's id (framework standard kit). */
  sessionId: SessionId
} & GitStatusInjected & PropsLocale<typeof NS>

/** Resolve the host base URL the same way session export does. */
function hostBase(): string {
  const origin = (globalThis as { location?: { origin?: string } }).location?.origin
  return origin !== undefined && origin !== 'null' ? origin : 'http://dsh.internal'
}

/** Fetch one directory's branch from the host; null on any failure. */
async function fetchBranch(cwd: string): Promise<string | null> {
  try {
    const url = new URL('/git.branch', hostBase())
    url.searchParams.set('path', cwd)
    const response = await fetch(url, { method: 'GET', signal: AbortSignal.timeout(5_000) })
    if (!response.ok) return null
    const body = (await response.json()) as { branch?: unknown }
    return typeof body.branch === 'string' && body.branch !== '' ? body.branch : null
  } catch {
    return null
  }
}

/**
 * Render the branch chip: `⛓ main` when the session's directory is in a git
 * repo, nothing otherwise.
 * @param props - session id, cwd resolver, and locale seat.
 * @returns the chip, or null without a resolvable branch.
 */
export function GitBranchChip({ sessionId, cwdOf, t }: GitBranchChipProps) {
  const [branch, setBranch] = useState<string | null | undefined>(undefined)
  const cwd = cwdOf(sessionId)
  const inflight = useRef(0)

  useEffect(() => {
    if (cwd === undefined) {
      setBranch(undefined)
      return
    }
    const id = ++inflight.current
    setBranch(undefined)
    void fetchBranch(cwd).then(value => {
      if (inflight.current === id) setBranch(value)
    })
    return () => { inflight.current += 1 }
  }, [cwd, sessionId])

  if (cwd === undefined) return null
  const label = branch === undefined
    ? t('branch.loading')
    : branch === null
      ? t('branch.none')
      : t('branch.title', { branch })
  return (
    <span
      data-git-branch-chip
      role="img"
      aria-label={label}
      title={cwd}
      onClick={() => { void fetchBranch(cwd).then(setBranch) }}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        height: 32,
        padding: '6px 12px',
        gap: 4,
        border: '1px solid var(--dsw-alias-border-l2)',
        borderRadius: 18,
        color: 'var(--dsw-alias-label-secondary)',
        background: 'transparent',
        font: '400 13px/20px var(--dsw-font-family)',
        whiteSpace: 'nowrap',
        cursor: 'pointer',
      }}
    >
      <span aria-hidden>⛓</span>
      <span>{label}</span>
    </span>
  )
}
