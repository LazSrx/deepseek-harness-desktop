/**
 * Settings for the DSH desktop shell.
 * Users can edit the values here, or override at runtime via CLI flags
 * and DSH_DESKTOP_* environment variables.
 */
'use strict'

const fs = require('node:fs')
const path = require('node:path')

const defaults = {
  /** Port the DSH web server listens on. */
  port: 3080,
  /** Command used to start the DSH server. `{cmd}` is replaced by `web` args. */
  dshCommand: 'dsh web',
  /** Spawn the server automatically; if false, only connect to an existing one. */
  autoSpawn: true,
  width: 1440,
  height: 900,
  /** Keep app alive in tray when the window is closed. */
  tray: true,
  /** Path to a DSH source checkout to run from source (overrides dshCommand). */
  repoDir: '',
  /** Extra CLI args passed to `dsh web`, e.g. ["--patch", "C:/x.yml"] */
  extraArgs: [],
  /** Hide the menu bar. */
  autoHideMenuBar: true,
  /**
   * Use the system default DSH home (~/.dsh on C:) instead of the portable
   * data\dsh-home next to the exe. Default false = zero C: drive writes.
   */
  useSystemDshHome: false,
  /**
   * Update feed for the built-in updater (Codex/Trae style delta updates).
   * A URL (https://…) or a local folder path that contains `latest.json`
   * plus the `patch-<old>-<new>.zip` it references. Empty = updater off.
   */
  updateFeed: '',
}

function settingsPath(app) {
  return path.join(app.getPath('userData'), 'settings.json')
}

function loadSettings(app) {
  try {
    const raw = fs.readFileSync(settingsPath(app), 'utf8')
    return { ...defaults, ...JSON.parse(raw) }
  } catch {
    return { ...defaults }
  }
}

function saveSettings(app, settings) {
  try {
    fs.mkdirSync(path.dirname(settingsPath(app)), { recursive: true })
    fs.writeFileSync(settingsPath(app), JSON.stringify(settings, null, 2), 'utf8')
  } catch (err) {
    console.error('[dsh-desktop] failed to persist settings:', err.message)
  }
}

function parseArgv(argv) {
  const out = {}
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    const eq = arg.indexOf('=')
    const key = eq >= 0 ? arg.slice(0, eq) : arg
    const val = eq >= 0 ? arg.slice(eq + 1) : argv[i + 1]
    switch (key) {
      case '--port':
        out.port = Number(val)
        i += eq >= 0 ? 0 : 1
        break
      case '--dsh-command':
        out.dshCommand = val
        i += eq >= 0 ? 0 : 1
        break
      case '--repo-dir':
        out.repoDir = val
        i += eq >= 0 ? 0 : 1
        break
      case '--update-feed':
        out.updateFeed = val
        i += eq >= 0 ? 0 : 1
        break
      case '--no-spawn':
        out.autoSpawn = false
        break
      case '--no-tray':
        out.tray = false
        break
      case '--use-system-dsh-home':
        out.useSystemDshHome = true
        break
      case '--save-settings':
        out._saveSettings = true
        break
      case '--dump-settings':
        out._dumpSettings = true
        break
      default:
        break
    }
  }
  return out
}

module.exports = { defaults, settingsPath, loadSettings, saveSettings, parseArgv }
