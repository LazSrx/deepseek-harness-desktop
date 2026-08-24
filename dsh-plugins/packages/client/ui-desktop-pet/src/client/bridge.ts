/**
 * Desktop-pet notification bridge, browser half. Watches conversation
 * activity through the session snapshot (turn completion, tool errors) and
 * pushes compact notifications to the desktop shell's pet window via
 * `window.dshDesktop.notify` when running inside the desktop shell. In a
 * plain browser tab the bridge is a no-op: every notify call is guarded by
 * the presence of the desktop bridge.
 */

/** The desktop shell's preload bridge, when present. */
export interface DesktopBridge {
  /** Push one notification to the pet window. */
  notify(payload: { title: string; body: string; kind: 'turn' | 'error' }): void
}

declare global {
  interface Window {
    dshDesktop?: DesktopBridge & Record<string, unknown>
  }
}

/**
 * Push a notification to the desktop pet, when the page runs inside the
 * desktop shell (the preload bridge is absent in a plain browser tab).
 * @param payload - the pet bubble's title, body, and visual kind.
 */
export function petNotify(payload: { title: string; body: string; kind: 'turn' | 'error' }): void {
  try {
    globalThis.window?.dshDesktop?.notify(payload)
  } catch {
    // The bridge is best-effort: a throwing shell must not break the GUI.
  }
}
