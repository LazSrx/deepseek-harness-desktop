/**
 * Git status host plugin: serves the current branch of a working directory
 * over an exact HTTP route (`/git.branch?path=...`). The Web git-branch chip
 * fetches this endpoint; the branch is resolved by running `git
 * branch --show-current` (with a `rev-parse --abbrev-ref HEAD` fallback) in
 * the given directory. Results are cached briefly so a re-render storm cannot
 * spawn a git process per request.
 *
 * @module @deepseek-ai/dsh-host-git-status
 */

import { execFile } from 'node:child_process'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-host-webserver'

export const name = 'git-status'

/** Services required before the route can be registered. */
export const inject = ['webServer']

/** Git resolution cache TTL — short enough to reflect branch switches. */
const CACHE_TTL_MS = 3_000

/** Per-path cache: resolved branch plus the time it was computed. */
const cache = new Map<string, { branch: string | null; at: number }>()

/** Resolve one directory's current git branch, or null when not in a repo. */
function resolveBranch(dir: string): Promise<string | null> {
  return new Promise((resolve) => {
    const run = (args: readonly string[]): Promise<string | null> =>
      new Promise((r) => {
        execFile('git', ['-C', dir, ...args], {
          timeout: 5_000,
          windowsHide: true,
          maxBuffer: 64 * 1024,
        }, (err, stdout) => {
          if (err !== null) { r(null); return }
          const line = stdout.trim()
          r(line === '' ? null : line)
        })
      })
    // branch --show-current answers the current branch (empty on a detached
    // HEAD); fall back to rev-parse so a detached HEAD still shows something.
    void run(['branch', '--show-current']).then(async (branch) => {
      const resolved = branch ?? await run(['rev-parse', '--abbrev-ref', 'HEAD'])
      resolve(resolved)
    })
  })
}

/** Serve `{branch}` for the `path` query parameter. */
async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405)
    res.end()
    return
  }
  const url = new URL(req.url ?? '/', 'http://x')
  const dir = url.searchParams.get('path')
  if (dir === null || dir === '') {
    res.writeHead(400)
    res.end('missing path query parameter')
    return
  }
  const cached = cache.get(dir)
  const now = Date.now()
  let branch: string | null
  if (cached !== undefined && now - cached.at < CACHE_TTL_MS) {
    branch = cached.branch
  } else {
    branch = await resolveBranch(dir)
    cache.set(dir, { branch, at: now })
    // Bound the cache so long-lived sessions cannot leak entries per path.
    if (cache.size > 128) {
      const oldest = [...cache.entries()].sort((a, b) => a[1].at - b[1].at)[0]
      if (oldest !== undefined) cache.delete(oldest[0])
    }
  }
  const body = JSON.stringify({ branch })
  res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' })
  res.end(body)
}

/**
 * Register the `/git.branch` exact route.
 * @param ctx - host context carrying the webserver service.
 */
export function apply(ctx: Context): void {
  ctx.effect(
    () => ctx.webServer.register({ kind: 'exact', path: '/git.branch', handler }),
    'git-status: branch route',
  )
}
