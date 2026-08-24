/**
 * DeepSeek Harness desktop pet — speech-bubble notifications.
 *
 * Receives { title, body, kind } via window.pet.onNotify from the main
 * process (forwarded from the Web GUI's `dshDesktop.notify` bridge). The
 * bubble shows title + a one-line body, collapsible: click the body or the
 * "展开" link to toggle full text. Bubbles auto-hide after a few seconds;
 * a long body truncates to one line until expanded.
 */
'use strict'

const root = document.getElementById('pet-root')
const bubble = document.getElementById('bubble')
const titleEl = document.getElementById('bubble-title')
const kindEl = document.getElementById('bubble-kind')
const bodyEl = document.getElementById('bubble-body')
const moreEl = document.getElementById('bubble-more')

const HIDE_AFTER_MS = 6000
const BODY_PREVIEW_CHARS = 120
const KIND_GLYPH = { turn: '✦', error: '✖', info: '✦' }

let hideTimer = null
let expanded = false

/** Show one notification bubble; a new one replaces the previous. */
function showNotification(payload) {
  const title = String(payload?.title ?? '')
  const body = String(payload?.body ?? '')
  const kind = payload?.kind === 'error' ? 'error' : 'turn'

  titleEl.textContent = title === '' ? 'DeepSeek Harness' : title
  kindEl.textContent = KIND_GLYPH[kind] ?? '✦'
  bubble.dataset.kind = kind
  expanded = false

  const long = body.length > BODY_PREVIEW_CHARS
  bodyEl.textContent = long ? body.slice(0, BODY_PREVIEW_CHARS) + '…' : body
  bodyEl.hidden = body === ''
  moreEl.hidden = !long
  moreEl.textContent = long ? '展开 ▾' : ''

  root.dataset.hidden = 'false'
  restartTimer()
}

/** Toggle the full body of a long notification. */
function toggleExpand() {
  const payload = window.__petLastPayload
  if (!payload || String(payload.body ?? '').length <= BODY_PREVIEW_CHARS) return
  expanded = !expanded
  bodyEl.textContent = expanded ? payload.body : String(payload.body).slice(0, BODY_PREVIEW_CHARS) + '…'
  moreEl.textContent = expanded ? '收起 ▴' : '展开 ▾'
  restartTimer()
}

function restartTimer() {
  if (hideTimer !== null) clearTimeout(hideTimer)
  hideTimer = setTimeout(() => { root.dataset.hidden = 'true' }, HIDE_AFTER_MS)
}

moreEl.addEventListener('click', (e) => { e.stopPropagation(); toggleExpand() })
bubble.addEventListener('click', () => {
  if (!moreEl.hidden) toggleExpand()
  else restartTimer()
})

/** The main process forwards notifications here. */
window.pet = {
  onNotify(payload) {
    window.__petLastPayload = payload ?? null
    showNotification(payload)
  },
}
