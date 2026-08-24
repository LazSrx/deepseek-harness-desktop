/**
 * Preload: exposes a minimal, safe bridge to the renderer.
 * The DSH GUI itself does not need Node access; this only surfaces
 * desktop-shell metadata for debugging/display purposes.
 */
'use strict'

const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('dshDesktop', {
  getInfo: () => ipcRenderer.invoke('desktop:info'),
})
