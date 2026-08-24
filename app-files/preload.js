/**
 * Preload: exposes a minimal, safe bridge to the renderer.
 * The DSH GUI itself does not need Node access; this only surfaces
 * desktop-shell metadata for debugging/display purposes, plus the
 * pet-notification bridge the Web pet plugin pushes through.
 */
'use strict'

const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('dshDesktop', {
  getInfo: () => ipcRenderer.invoke('desktop:info'),
  /**
   * Push one notification to the desktop pet window.
   * Payload: { title, body, kind: 'turn' | 'error' }.
   */
  notify: (payload) => ipcRenderer.send('pet:notify', payload),
})
