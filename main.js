/**
 * DeepSeek Harness desktop shell — main process.
 *
 * Responsibilities:
 *  - Spawn `dsh web` as a child process (or attach to an already-running
 *    server on the same port).
 *  - Host the GUI in a native Electron BrowserWindow instead of a browser tab.
 *  - Tray icon, single-instance lock, clean server shutdown on quit.
 *
 * Configuration (in priority order):
 *   1. CLI flags on `electron .` (see parseArgv)
 *   2. Environment variables DSH_DESKTOP_*
 *   3. settings.json in app userData (written by --save-settings / auto-saved)
 *   4. Built-in defaults
 */
'use strict'

const { app, BrowserWindow, Tray, Menu, dialog, ipcMain, nativeImage, shell } = require('electron')
const { spawn } = require('node:child_process')
const http = require('node:http')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { loadSettings, saveSettings, parseArgv } = require('./config.js')

const DEFAULT_PORT = 3080
const READY_TIMEOUT_MS = 90_000
const POLL_INTERVAL_MS = 500
const HTTP_TIMEOUT_MS = 1_500

// ---------------------------------------------------------------------------
// Portable data layout — keep ALL writes off the C: drive.
//
//   <app dir>/
//     data/
//       dsh-home/       <- DSH_HOME (sessions, settings, credentials)
//       user-data/      <- Electron userData (our settings.json)
//       session-data/   <- Chromium session/cache data
//       temp/           <- TEMP for app and dsh child process
//       logs/           <- app logs
// ---------------------------------------------------------------------------

function appRootDir() {
  // Packaged: next to the exe. Dev (npm start): the project dir.
  return app.isPackaged ? path.dirname(process.execPath) : path.join(__dirname)
}

function dataRootDir() {
  return process.env.DSH_DESKTOP_DATA_DIR || path.join(appRootDir(), 'data')
}

const DATA_ROOT = dataRootDir()
const DSH_HOME = path.join(DATA_ROOT, 'dsh-home')

// Must run before app is ready so userData/sessionData resolve into the
// portable tree from the very first access.
setupPortablePaths()

function setupPortablePaths() {
  for (const [name, sub] of [
    ['userData', 'user-data'],
    ['sessionData', 'session-data'],
    ['temp', 'temp'],
    ['logs', 'logs'],
    ['crashDumps', 'crash-dumps'],
  ]) {
    try {
      app.setPath(name, path.join(DATA_ROOT, sub))
    } catch {
      // some names may not be supported on every platform — ignore
    }
  }
  // Pre-create the data tree so mkdtemp etc. always have a parent dir.
  for (const sub of ['dsh-home', 'user-data', 'session-data', 'temp', 'logs', 'crash-dumps']) {
    try {
      fs.mkdirSync(path.join(DATA_ROOT, sub), { recursive: true })
    } catch (err) {
      console.warn(`[dsh-desktop] cannot create ${sub}:`, err.message)
    }
  }
  // Cap the Chromium disk cache so it cannot balloon on C: (or anywhere).
  app.commandLine.appendSwitch('disk-cache-size', String(64 * 1024 * 1024))
}

/**
 * One-time migration of a pre-existing system DSH home (~/.dsh) into the
 * portable data dir, so existing settings/credentials/profiles keep working
 * without any C: drive writes afterwards. Copies configuration only — the
 * (potentially large) session log archive is left in place and a note is
 * logged. Never touches the source. Idempotent: skips if target exists.
 * Also migrates the old %APPDATA%\dsh-desktop\settings.json (pre-portable
 * Electron userData) so previously saved shell settings survive.
 */
function migrateSystemDshHome() {
  const sysHome = path.join(os.homedir(), '.dsh')
  const target = DSH_HOME
  if (fs.existsSync(sysHome) && !fs.existsSync(path.join(target, 'settings.yaml'))) {
    try {
      fs.mkdirSync(target, { recursive: true })
      const entries = ['settings.yaml', '.credentials.yaml', 'profiles', 'storages', 'agent-presets']
      let copied = 0
      for (const name of entries) {
        const src = path.join(sysHome, name)
        if (!fs.existsSync(src)) continue
        fs.cpSync(src, path.join(target, name), {
          recursive: true,
          force: true,
          filter: (p) => {
            const rel = path.relative(sysHome, p)
            const parts = rel.split(path.sep)
            // Never copy the junction-based profile node_modules cache
            if (parts.includes('node_modules')) return false
            return true
          },
        })
        copied += 1
      }
      console.log(
        `[dsh-desktop] migrated ${copied} config item(s) from ${sysHome} to ${target}; ` +
          `sessions were left in the old home (${path.join(sysHome, 'sessions')})`,
      )
    } catch (err) {
      console.warn('[dsh-desktop] DSH home migration skipped:', err.message)
    }
  }
  // Migrate the pre-portable shell settings.json (old Electron userData).
  const legacySettings = path.join(os.homedir(), 'AppData', 'Roaming', 'dsh-desktop', 'settings.json')
  const newSettings = path.join(app.getPath('userData'), 'settings.json')
  if (fs.existsSync(legacySettings) && !fs.existsSync(newSettings)) {
    try {
      fs.mkdirSync(path.dirname(newSettings), { recursive: true })
      fs.copyFileSync(legacySettings, newSettings)
      console.log(`[dsh-desktop] migrated shell settings to ${newSettings}`)
    } catch (err) {
      console.warn('[dsh-desktop] shell settings migration skipped:', err.message)
    }
  }
}

/** Child env for the dsh server: point DSH_HOME/TEMP into the portable tree. */
function serverEnv(useSystemDshHome) {
  const env = { ...process.env, DSH_LAUNCH_CONTEXT: 'dsh-desktop' }
  if (!useSystemDshHome) {
    env.DSH_HOME = DSH_HOME
  }
  env.TMP = path.join(DATA_ROOT, 'temp')
  env.TEMP = path.join(DATA_ROOT, 'temp')
  return env
}

// ---------------------------------------------------------------------------
// Server process management
// ---------------------------------------------------------------------------

let serverChild = null
let serverWasRunning = false

function probePort(port) {
  return new Promise((resolve) => {
    const req = http.get(
      { host: '127.0.0.1', port, path: '/', timeout: HTTP_TIMEOUT_MS },
      (res) => {
        res.resume()
        resolve(true)
      },
    )
    req.on('timeout', () => req.destroy())
    req.on('error', () => resolve(false))
  })
}

async function waitForServer(port, timeoutMs) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await probePort(port)) return true
    await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS))
  }
  return probePort(port)
}

function spawnServer(settings) {
  const port = settings.port
  let command
  let args
  let env = serverEnv(!!settings.useSystemDshHome)

  // Priority 1: bundled runtime shipped inside the installer/resources
  // (dsh-runtime/ is copied by electron-builder extraResources).
  const fs = require('node:fs')
  const runtimeRoot = path.join(process.resourcesPath, 'dsh-runtime')
  const bundledNode = path.join(runtimeRoot, 'node', 'node.exe')
  const bundledBin = path.join(
    runtimeRoot,
    'node_modules',
    '@deepseek-ai',
    'dsh',
    'lib',
    'bin.js',
  )
  if (fs.existsSync(bundledNode) && fs.existsSync(bundledBin)) {
    // Use the bundled Node 24 runtime. DSH requires Node >= 22.19 (it uses
    // node:zlib zstd APIs); Electron's internal Node (20.x) is too old, so
    // ship a real Node alongside the app. End users need no installation.
    command = bundledNode
    args = [bundledBin, 'web', '--port', String(port), ...settings.extraArgs]
    console.log('[dsh-desktop] using bundled node + dsh runtime')
  } else if (fs.existsSync(bundledBin)) {
    // Fallback: reuse Electron's own Node runtime (ELECTRON_RUN_AS_NODE)
    // for DSH versions that don't need the newer Node APIs.
    command = process.execPath
    args = [bundledBin, 'web', '--port', String(port), ...settings.extraArgs]
    env = { ...env, ELECTRON_RUN_AS_NODE: '1' }
    console.log('[dsh-desktop] using bundled dsh runtime (electron-node fallback)')
  } else if (settings.repoDir) {
    // Priority 2: run from a DSH source checkout.
    // DSH needs Node >= 22.19 (node:zlib zstd APIs). Prefer the system
    // node if available, else the bundled node, else Electron's node
    // (may fail on newer DSH versions).
    const bin = path.join(settings.repoDir, 'apps', 'cli', 'src', 'bin.ts')
    const systemNode = findSystemNode()
    if (systemNode) {
      command = systemNode
      args = ['--import', 'tsx/esm', bin, 'web', '--port', String(port), ...settings.extraArgs]
      console.log(`[dsh-desktop] using system node: ${systemNode}`)
    } else {
      command = process.execPath
      args = ['--import', 'tsx/esm', bin, 'web', '--port', String(port), ...settings.extraArgs]
    }
  } else {
    // Priority 3: `dshCommand` from PATH (e.g. global npm install)
    const parts = settings.dshCommand.trim().split(/\s+/)
    command = parts[0]
    args = [...parts.slice(1), '--port', String(port), ...settings.extraArgs]
  }

  console.log(`[dsh-desktop] starting: ${command} ${args.join(' ')}`)
  serverChild = spawn(command, args, {
    cwd: settings.repoDir || undefined,
    env,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  })

  serverChild.stdout.on('data', (d) => process.stdout.write(`[dsh] ${d}`))
  serverChild.stderr.on('data', (d) => process.stderr.write(`[dsh] ${d}`))

  serverChild.on('exit', (code, signal) => {
    console.log(`[dsh-desktop] dsh web exited (code=${code} signal=${signal})`)
    if (code !== 0 && code !== null && mainWindow && !app.isQuitting) {
      dialog.showErrorBox(
        'DeepSeek Harness 已退出',
        `dsh web 进程异常退出（code=${code}）。\n\n请检查上方日志，或确认已安装 CLI：\nnpm i -g @deepseek-ai/dsh`,
      )
    }
    serverChild = null
  })

  serverChild.on('error', (err) => {
    console.error('[dsh-desktop] failed to spawn dsh:', err)
    if (mainWindow && !app.isQuitting) {
      dialog.showErrorBox(
        '无法启动 dsh web',
        `启动命令失败：${command}\n\n${err.message}\n\n请确认已安装 CLI：npm i -g @deepseek-ai/dsh\n或在设置中指定 --dsh-command / --repo-dir。`,
      )
    }
  })
}

/** Locate a modern Node executable (DSH needs >= 22.19), preferring PATH. */
function findSystemNode() {
  const fs = require('node:fs')
  const { execFileSync } = require('node:child_process')
  const candidates = [process.env.DSH_DESKTOP_SYSTEM_NODE, 'node'].filter(Boolean)
  for (const cand of candidates) {
    try {
      const resolved = cand.includes('\\') || cand.includes('/') ? cand : process.env.ComSpec ? undefined : cand
      const out = execFileSync(
        resolved || (process.platform === 'win32' ? 'node' : 'node'),
        ['--version'],
        { encoding: 'utf8', timeout: 5000, windowsHide: true },
      )
      const m = /v(\d+)\./.exec(out)
      if (m && Number(m[1]) >= 22) {
        // resolve to absolute path if found on PATH
        if (!resolved) {
          const where = execFileSync('where', ['node'], { encoding: 'utf8', timeout: 5000, windowsHide: true })
          const first = where.split(/\r?\n/).find((l) => l.trim())
          if (first) return first.trim()
        }
        return resolved
      }
    } catch {
      // try next candidate
    }
  }
  return null
}

function stopServer() {  if (serverChild && serverChild.exitCode === null && serverChild.signalCode === null) {
    console.log('[dsh-desktop] stopping dsh web…')
    serverChild.kill()
  }
  serverChild = null
}

// ---------------------------------------------------------------------------
// Window
// ---------------------------------------------------------------------------

let mainWindow = null
let tray = null

function createWindow(port) {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    autoHideMenuBar: true,
    title: 'DeepSeek Harness',
    icon: path.join(__dirname, 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })

  mainWindow.loadURL(`http://127.0.0.1:${port}`)

  mainWindow.webContents.on('did-finish-load', () => {
    console.log('[dsh-desktop] page loaded')
    if (process.argv.includes('--smoke')) {
      console.log('SMOKE_OK')
      app.isQuitting = true
      // app.exit() bypasses window close handling (tray-hide), so the
      // process always terminates — important for CI/smoke runs.
      app.exit(0)
    }
  })

  mainWindow.on('page-title-updated', (e) => e.preventDefault())

  mainWindow.on('close', (e) => {
    if (app.isQuitting || !settings.tray) return
    // Minimize to tray instead of quitting
    e.preventDefault()
    mainWindow.hide()
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    // Open external links in the default browser, keep app pages in-app
    if (url.startsWith(`http://127.0.0.1:${port}`) || url.startsWith(`http://localhost:${port}`)) {
      return { action: 'allow' }
    }
    shell.openExternal(url)
    return { action: 'deny' }
  })
}

function createTray(port) {
  const icon = nativeImage.createFromPath(path.join(__dirname, 'build', 'icon.png'))
  tray = new Tray(icon.resize({ width: 16, height: 16 }))
  tray.setToolTip('DeepSeek Harness')
  tray.setContextMenu(
    Menu.buildFromTemplate([
      {
        label: '显示主窗口',
        click: () => {
          if (!mainWindow) createWindow(port)
          mainWindow.show()
          mainWindow.focus()
        },
      },
      { type: 'separator' },
      {
        label: '退出（停止服务）',
        click: () => {
          app.isQuitting = true
          app.quit()
        },
      },
    ]),
  )
  tray.on('double-click', () => {
    if (!mainWindow) createWindow(port)
    mainWindow.show()
    mainWindow.focus()
  })
}

// ---------------------------------------------------------------------------
// App lifecycle
// ---------------------------------------------------------------------------

let settings = null

// Single instance: focus the existing window instead of starting a second server
const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.show()
      mainWindow.focus()
    }
  })

  app.on('before-quit', () => {
    app.isQuitting = true
    stopServer()
  })

  app.whenReady().then(async () => {
    app.setAppUserModelId('com.deepseek.dsh-desktop')

    // Migrate legacy C: data into the portable tree BEFORE reading settings.
    migrateSystemDshHome()

    const cli = parseArgv(process.argv.slice(1))
    settings = loadSettings(app)

    // Environment overrides
    for (const key of ['port', 'dshCommand', 'repoDir']) {
      const envKey = `DSH_DESKTOP_${key.replace(/([A-Z])/g, '_$1').toUpperCase()}`
      if (process.env[envKey] !== undefined) {
        if (key === 'port') settings.port = Number(process.env[envKey])
        else settings[key] = process.env[envKey]
      }
    }
    // CLI overrides (skip internal flags like _saveSettings)
    for (const [k, v] of Object.entries(cli)) {
      if (!k.startsWith('_')) settings[k] = v
    }

    if (cli._dumpSettings) {
      const out = { ...settings }
      for (const k of Object.keys(out)) if (k.startsWith('_')) delete out[k]
      console.log(JSON.stringify(out, null, 2))
      app.quit()
      return
    }
    if (cli._saveSettings) {
      saveSettings(app, settings)
      console.log(`settings saved to ${require('./config.js').settingsPath(app)}`)
      app.quit()
      return
    }

    const port = settings.port

    serverWasRunning = await probePort(port)
    if (!serverWasRunning) {
      if (settings.autoSpawn) {
        spawnServer(settings)
        const ok = await waitForServer(port, READY_TIMEOUT_MS)
        if (!ok && !app.isQuitting) {
          dialog.showErrorBox(
            'DeepSeek Harness 启动超时',
            `等待 http://127.0.0.1:${port} 就绪超时（${READY_TIMEOUT_MS / 1000}s）。\n请查看控制台中的 [dsh] 日志。`,
          )
          app.quit()
          return
        }
      } else {
        dialog.showErrorBox(
          '未检测到 DSH 服务',
          `http://127.0.0.1:${port} 没有响应，且已配置 --no-spawn。\n请先手动运行：dsh web --port ${port}`,
        )
        app.quit()
        return
      }
    } else {
      console.log(`[dsh-desktop] detected existing server on port ${port}`)
    }

    createWindow(port)
    if (settings.tray) createTray(port)

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow(port)
      else mainWindow.show()
    })
  })

  app.on('window-all-closed', () => {
    if (!settings || !settings.tray) app.quit()
    // with tray: keep alive
  })

  ipcMain.handle('desktop:info', () => ({
    version: app.getVersion(),
    port: settings ? settings.port : DEFAULT_PORT,
  }))
}
