/* eslint no-undef: "off" */

import { fileURLToPath } from 'node:url'
import path from 'node:path'
import os from 'node:os'
import { spawn, execFile } from 'child_process'
import { promisify } from 'node:util'
import {
  app,
  BrowserWindow,
  nativeTheme,
  Menu,
  screen,
  ipcMain,
  shell,
} from 'electron'
import {
  unlinkSync,
  appendFileSync,
  chmodSync,
  lstatSync,
  mkdirSync,
  statSync,
  existsSync,
  writeFileSync,
  promises as fsPromises,
} from 'node:fs'

import { envDefaults } from '../src/config/app.conf.js'
import registerPackagesHandlers from './handlers/packages.js'
import registerPreferencesHandlers from './handlers/preferences.js'
import registerComputerHandlers from './handlers/computer.js'
import registerTokenHandlers from './handlers/token.js'
import registerExecutionsHandlers from './handlers/executions.js'
import registerTagsHandlers from './handlers/tags.js'
import {
  getClientVersion,
  getMigasfreeBinary,
  quoteCmdArg,
  killProcessTree,
  extractHostname,
  getTrustedMigasfreeHost,
} from './python-utils.js'
import registerUserHandlers from './handlers/user.js'
import registerAppsHandlers from './handlers/apps.js'
import registerDevicesHandlers from './handlers/devices.js'
import {
  validateSpawn,
  validateCommandId,
  isAllowedExternalUrl,
  isAllowedNavigation,
} from './ipc-validation.js'
import { platform, isWindows, isDarwin } from './platform-helper.js'
const currentDir = fileURLToPath(new URL('.', import.meta.url))
const runningProcesses = new Map() // Store running command processes for IPC

const execFileAsync = promisify(execFile)
let cachedSudoUid = null

/**
 * Detect the real user's dark mode asynchronously when running as root (sudo).
 * nativeTheme is blind to the user's D-Bus session in that case.
 *
 * Detection cascade (cross-DE):
 *   1. XDG portal — org.freedesktop.portal.Settings (GNOME, KDE Plasma 5.25+)
 *   2. gsettings  — org.gnome.desktop.interface color-scheme (GNOME only)
 *   3. kdeglobals — ~/.config/kdeglobals ColorScheme field (KDE, no D-Bus)
 *
 * Returns true (dark), false (light), or null if not applicable / undetectable.
 */
async function getRealUserDarkMode() {
  if (process.platform !== 'linux' || process.getuid?.() !== 0) return null

  const sudoUser = process.env.SUDO_USER
  if (!sudoUser) return null

  try {
    if (!cachedSudoUid) {
      const { stdout } = await execFileAsync('id', ['-u', sudoUser], {
        timeout: 1000,
      })
      cachedSudoUid = stdout.trim()
    }
    const uid = cachedSudoUid
    const busPath = `/run/user/${uid}/bus`
    if (!existsSync(busPath)) return null

    const userEnv = {
      DBUS_SESSION_BUS_ADDRESS: `unix:path=${busPath}`,
      XDG_RUNTIME_DIR: `/run/user/${uid}`,
      HOME: `/home/${sudoUser}`,
      USER: sudoUser,
      LOGNAME: sudoUser,
    }

    // 1. XDG portal: uint32 0 = no-preference, 1 = dark, 2 = light
    try {
      const { stdout } = await execFileAsync(
        'dbus-send',
        [
          '--session',
          '--dest=org.freedesktop.portal.Desktop',
          '--type=method_call',
          '--print-reply',
          '/org/freedesktop/portal/desktop',
          'org.freedesktop.portal.Settings.Read',
          'string:org.freedesktop.appearance',
          'string:color-scheme',
        ],
        { timeout: 2000, env: userEnv },
      )
      const m = stdout.match(/uint32\s+(\d+)/)
      if (m) {
        const v = parseInt(m[1], 10)
        if (v === 1) return true
        if (v === 2) return false
      }
    } catch {
      // Portal not available (old DE or KDE < 5.25)
    }

    // 2. GNOME gsettings
    try {
      const { stdout } = await execFileAsync(
        'gsettings',
        ['get', 'org.gnome.desktop.interface', 'color-scheme'],
        { timeout: 2000, env: userEnv },
      )
      return stdout.trim().includes('prefer-dark')
    } catch {
      // Not GNOME
    }

    // 3. KDE kdeglobals (plain text file — no D-Bus needed)
    try {
      const cfg = await fsPromises.readFile(
        `/home/${sudoUser}/.config/kdeglobals`,
        'utf8',
      )
      const m = cfg.match(/^ColorScheme=(.+)$/m)
      if (m) return m[1].toLowerCase().includes('dark')
    } catch {
      // Not KDE
    }

    return null
  } catch {
    return null
  }
}

let lastCheckedDarkMode = null
let nativeThemeListenerRegistered = false

async function refreshRootUserTheme(win) {
  const current = await getRealUserDarkMode()
  if (current === null) return
  if (lastCheckedDarkMode !== null && current !== lastCheckedDarkMode) {
    console.log(`[ThemeWatcher] theme changed → ${current ? 'dark' : 'light'}`)
    if (win && !win.isDestroyed()) {
      win.webContents.send('theme:native-updated')
    }
  }
  lastCheckedDarkMode = current
}

// Register new IPC handlers
registerPackagesHandlers()
registerPreferencesHandlers()
registerComputerHandlers()
registerTokenHandlers()
registerExecutionsHandlers()
registerTagsHandlers()
registerUserHandlers()
registerAppsHandlers()
registerDevicesHandlers()

app.canExit = true
app.syncAfterStart = process.argv.includes('sync')
app.debug = process.argv.includes('debug')

const logFile = path.join(os.homedir(), '.migasfree-play', 'migasfree-play.log')
const logStream = (message, type = 'INFO') => {
  if (!app.debug) return
  const timestamp = new Date().toISOString()
  const logMessage = `[${timestamp}] [${type}] ${message}\n`
  try {
    mkdirSync(path.dirname(logFile), { recursive: true, mode: 0o700 })
    if (existsSync(logFile) && lstatSync(logFile).isSymbolicLink()) {
      return
    }
    appendFileSync(logFile, logMessage, { mode: 0o600 })
    chmodSync(logFile, 0o600)
  } catch {
    // Ignore write/chmod errors
  }
}

const serializeArg = (arg) => {
  if (arg === null) return 'null'
  if (arg === undefined) return 'undefined'

  if (arg instanceof Error || (typeof arg === 'object' && 'message' in arg)) {
    const errObj = {}
    Object.getOwnPropertyNames(arg).forEach((key) => {
      errObj[key] = arg[key]
    })
    // If it's an Axios error, include response status and data
    if (arg.response) {
      errObj.response = {
        status: arg.response.status,
        data: arg.response.data,
      }
    }
    return JSON.stringify(errObj, null, 2)
  }

  if (typeof arg === 'object') {
    try {
      const str = JSON.stringify(arg, null, 2)
      return str === '{}' ? String(arg) : str
    } catch {
      return String(arg)
    }
  }

  return String(arg)
}

const originalLog = console.log
const originalError = console.error

console.log = (...args) => {
  const message = args.map(serializeArg).join(' ')
  logStream(message, 'INFO')
  originalLog.apply(console, args)
}

console.error = (...args) => {
  const message = args.map(serializeArg).join(' ')
  logStream(message, 'ERROR')
  originalError.apply(console, args)
}

ipcMain.on('app:log', (_, payload) => {
  if (!payload || typeof payload !== 'object') return
  const { message, type } = payload
  if (typeof message !== 'string') return
  logStream(message, typeof type === 'string' ? type : 'INFO')
})

// IPC Handlers - App State
ipcMain.handle('app:get-sync-after-start', () => app.syncAfterStart)
ipcMain.handle('app:get-platform', () => platform)
ipcMain.handle('app:get-env-config', async () => {
  return {
    executionsLimit:
      parseInt(process.env.MFP_EXECUTIONS_LIMIT, 10) ||
      envDefaults.executionsLimit,
  }
})
ipcMain.on('app:set-can-exit', (_, value) => {
  app.canExit = value
})

ipcMain.handle('theme:should-use-dark-colors', async () => {
  // When running as root, nativeTheme can't see the real user's theme.
  // Try to read it asynchronously from the user's D-Bus session / DE config.
  const realUserDark = await getRealUserDarkMode()
  if (realUserDark !== null) {
    lastCheckedDarkMode = realUserDark
    return realUserDark
  }
  return nativeTheme.shouldUseDarkColors
})

// IPC Handlers - Window Control
ipcMain.handle('window:show', (event) => {
  BrowserWindow.fromWebContents(event.sender)?.show()
})
ipcMain.handle('window:is-minimized', (event) => {
  return BrowserWindow.fromWebContents(event.sender)?.isMinimized() ?? false
})
ipcMain.handle('window:close', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender)
  if (win) {
    win.hide()
    win.close()
  }
})

// IPC Handlers - Auto Update
ipcMain.on('app:relaunch', () => {
  console.log('[AutoUpdate] Restarting application by user request...')
  app.canExit = true
  app.relaunch()
  app.quit()
})

// IPC Handlers - Command Execution
ipcMain.on('command:spawn', (event, payload) => {
  try {
    validateSpawn(payload)
  } catch (err) {
    console.error(`[Security] IPC Validation Failed: ${err.message}`)
    const safeId =
      payload && typeof payload === 'object' && typeof payload.id === 'string'
        ? payload.id
        : null
    if (safeId && !event.sender.isDestroyed()) {
      event.sender.send(`command:stderr:${safeId}`, `Error: ${err.message}`)
      event.sender.send(`command:exit:${safeId}`, 1)
    }
    return
  }

  const { id, command, args, input, env } = payload

  if (runningProcesses.has(id)) {
    console.log(
      `[Process Manager] Process ${id} is already registered. Re-attaching...`,
    )
    const proc = runningProcesses.get(id)
    proc.webContents = event.sender

    // Stream buffered logs back to the new webContents
    if (proc.stdout) {
      event.sender.send(`command:stdout:${id}`, proc.stdout)
    }
    if (proc.stderr) {
      event.sender.send(`command:stderr:${id}`, proc.stderr)
    }
    // If the process has already completed/failed, trigger exit event immediately
    if (proc.status !== 'running') {
      event.sender.send(`command:exit:${id}`, proc.exitCode)
    }
    return
  }

  const resolvedCommand =
    command === 'migasfree' ? getMigasfreeBinary() : command
  const spawnEnv = { ...process.env, MIGASFREE_CLIENT_DEBUG: 'False', ...env }

  const subprocess =
    isWindows && resolvedCommand.endsWith('.cmd')
      ? spawn(resolvedCommand, args.map(quoteCmdArg), {
          shell: true,
          windowsVerbatimArguments: true,
          env: spawnEnv,
        })
      : spawn(resolvedCommand, args, {
          shell: false,
          detached: !isWindows,
          env: spawnEnv,
        })

  // Set safety timeout (30 minutes max) in Main Process to survive Renderer reloads
  const timeoutId = setTimeout(
    () => {
      console.error(
        `[Process Timeout] Process ${id} exceeded max time. Killing...`,
      )
      const proc = runningProcesses.get(id)
      if (proc && proc.subprocess) {
        killProcessTree(proc.subprocess, 'SIGKILL')
      }
      if (proc) {
        proc.status = 'failed'
        proc.exitCode = 1
        proc.stderr += '\n[Command timeout - forced cleanup]\n'
        if (proc.webContents && !proc.webContents.isDestroyed()) {
          proc.webContents.send(
            `command:stderr:${id}`,
            '\n[Command timeout - forced cleanup]\n',
          )
          proc.webContents.send(`command:exit:${id}`, 1)
        }
      }
    },
    30 * 60 * 1000,
  )

  runningProcesses.set(id, {
    subprocess,
    timeoutId,
    stdout: '',
    stderr: '',
    status: 'running',
    exitCode: null,
    command,
    args,
    startTime: Date.now(),
    webContents: event.sender,
  })

  // Write input to stdin if provided (e.g., "y\n" for confirmation)
  if (input) {
    subprocess.stdin.on('error', () => {
      // Ignore EPIPE if child process exits before consuming stdin
    })
    subprocess.stdin.write(input)
    subprocess.stdin.end()
  }

  subprocess.stdout.on('data', (data) => {
    const proc = runningProcesses.get(id)
    if (proc) {
      proc.stdout += data.toString()
      if (proc.webContents && !proc.webContents.isDestroyed()) {
        proc.webContents.send(`command:stdout:${id}`, data.toString())
      }
    }
  })

  subprocess.stderr.on('data', (data) => {
    const proc = runningProcesses.get(id)
    if (proc) {
      proc.stderr += data.toString()
      if (proc.webContents && !proc.webContents.isDestroyed()) {
        proc.webContents.send(`command:stderr:${id}`, data.toString())
      }
    }
  })

  subprocess.on('exit', (code) => {
    const proc = runningProcesses.get(id)
    if (proc) {
      clearTimeout(proc.timeoutId)
      if (proc.status !== 'cancelled') {
        proc.status = code === 0 ? 'completed' : 'failed'
      }
      proc.exitCode = code
      if (proc.webContents && !proc.webContents.isDestroyed()) {
        proc.webContents.send(`command:exit:${id}`, code)
      }
    }
  })

  subprocess.on('error', (err) => {
    const proc = runningProcesses.get(id)
    if (proc) {
      clearTimeout(proc.timeoutId)
      proc.status = 'failed'
      proc.exitCode = 1
      proc.stderr += err.message
      if (proc.webContents && !proc.webContents.isDestroyed()) {
        proc.webContents.send(`command:stderr:${id}`, err.message)
        proc.webContents.send(`command:exit:${id}`, 1)
      }
    }
  })
})

ipcMain.on('command:kill', (_, payload) => {
  try {
    validateCommandId(payload)
  } catch (err) {
    console.error(`[Security] Invalid kill payload: ${err.message}`)
    return
  }

  const proc = runningProcesses.get(payload.id)
  if (proc) {
    clearTimeout(proc.timeoutId)
    proc.status = 'cancelled'
    proc.exitCode = 1
    if (proc.subprocess) {
      killProcessTree(proc.subprocess, 'SIGTERM')
    }
  }
})

ipcMain.on('command:cleanup', (_, payload) => {
  try {
    validateCommandId(payload)
  } catch (err) {
    console.error(`[Security] Invalid cleanup payload: ${err.message}`)
    return
  }

  console.log(
    `[Process Manager] Cleaning up command registration: ${payload.id}`,
  )
  runningProcesses.delete(payload.id)
})

ipcMain.handle('command:get-active', () => {
  const tasks = []
  for (const [id, proc] of runningProcesses.entries()) {
    tasks.push({
      id,
      command: proc.command,
      args: proc.args,
      status: proc.status,
      stdout: proc.stdout,
      stderr: proc.stderr,
      exitCode: proc.exitCode,
      startTime: proc.startTime,
    })
  }
  return tasks
})

app.on(
  'certificate-error',
  (event, _webContents, url, _error, _certificate, callback) => {
    const trustedHost = getTrustedMigasfreeHost()
    if (trustedHost && extractHostname(url) === trustedHost) {
      event.preventDefault()
      callback(true)
      return
    }
    callback(false)
  },
)

const gotTheLock = app.requestSingleInstanceLock()

if (isWindows && nativeTheme.shouldUseDarkColors === true) {
  const devToolsExtensions = path.join(
    app.getPath('userData'),
    'DevTools Extensions',
  )
  if (existsSync(devToolsExtensions)) {
    try {
      unlinkSync(devToolsExtensions)
    } catch {
      // Ignore cleanup errors for optional DevTools Extensions file
    }
  }
}

let mainWindow

async function createWindow() {
  const primaryDisplay = screen.getPrimaryDisplay()
  const { height } = primaryDisplay.workAreaSize

  /**
   * Initial window options
   */
  mainWindow = new BrowserWindow({
    icon: path.resolve(currentDir, 'img', 'migasfree-play.png'),
    width: 800,
    height: Math.min(height, 800),
    show: false,
    useContentSize: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      backgroundThrottling: false,

      // More info: /quasar-cli/developing-electron-apps/electron-preload-script
      preload: path.resolve(
        currentDir,
        path.join(
          process.env.QUASAR_ELECTRON_PRELOAD_FOLDER,
          'electron-preload' + process.env.QUASAR_ELECTRON_PRELOAD_EXTENSION,
        ),
      ),
    },
  })

  mainWindow.webContents.session.setProxy({ mode: 'system' })

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowedExternalUrl(url)) {
      shell.openExternal(url).catch((err) => {
        console.error('[Security] Failed to open external URL:', err)
      })
    } else {
      console.warn(`[Security] Blocked window.open to disallowed URL: ${url}`)
    }
    return { action: 'deny' }
  })

  mainWindow.webContents.on('will-navigate', (event, url) => {
    const allowed = isAllowedNavigation(url, {
      isDev: Boolean(process.env.DEV),
      appUrl: process.env.APP_URL || '',
      currentUrl: mainWindow.webContents.getURL(),
    })
    if (!allowed) {
      console.warn(`[Security] Blocked navigation to disallowed URL: ${url}`)
      event.preventDefault()
    }
  })

  if (process.env.DEV) {
    mainWindow.loadURL(process.env.APP_URL)
  } else {
    mainWindow.loadFile('index.html')
  }

  if (process.env.DEBUGGING) {
    // if on DEV or Production with debug enabled
    mainWindow.webContents.openDevTools()
  } else {
    // we're on production; no access to devtools pls
    mainWindow.webContents.on('devtools-opened', () => {
      mainWindow.webContents.closeDevTools()
    })
  }

  mainWindow.on('closed', () => {
    mainWindow = null
  })

  mainWindow.on('ready-to-show', () => {
    if (app.syncAfterStart) {
      mainWindow.showInactive()
      mainWindow.minimize()
    } else mainWindow.show()
  })

  mainWindow.on('close', (e) => {
    if (!app.canExit) e.preventDefault() // Prevents the window from closing
  })

  Menu.setApplicationMenu(null)

  // Forward OS theme changes to the renderer.
  // When running as root (sudo), nativeTheme.on('updated') never fires for
  // the regular user's session, so we re-check asynchronously on startup & focus.
  if (
    process.platform === 'linux' &&
    process.getuid?.() === 0 &&
    process.env.SUDO_USER
  ) {
    refreshRootUserTheme(mainWindow)
    mainWindow.on('focus', () => {
      refreshRootUserTheme(mainWindow)
    })
  } else if (!nativeThemeListenerRegistered) {
    nativeThemeListenerRegistered = true
    nativeTheme.on('updated', () => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('theme:native-updated')
      }
    })
  }

  // Start the IPC bindings for Auto-Update events (idempotent)
  setupAutoUpdateIPC()
}

if (!gotTheLock) {
  console.log('Another instance is running. Exiting...')
  app.quit()
} else {
  app.on('second-instance', (event, commandLine) => {
    // Someone tried to run a second instance, we should focus our window
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()

      if (commandLine.includes('sync')) {
        mainWindow.webContents.send('app:trigger-sync')
      }
    }
  })

  app.whenReady().then(createWindow)

  app.on('window-all-closed', () => {
    if (!isDarwin) {
      app.quit()
    }
  })

  app.on('activate', () => {
    if (mainWindow === null) {
      createWindow()
    }
  })

  app.on('before-quit', () => {
    if (updateBackgroundInterval) {
      clearInterval(updateBackgroundInterval)
      updateBackgroundInterval = null
    }
    if (updatePollingInterval) {
      clearInterval(updatePollingInterval)
      updatePollingInterval = null
    }
    if (updateTimeout) {
      clearTimeout(updateTimeout)
      updateTimeout = null
    }
    for (const proc of runningProcesses.values()) {
      clearTimeout(proc.timeoutId)
      if (proc.status === 'running' && proc.subprocess) {
        killProcessTree(proc.subprocess, 'SIGTERM')
      }
    }
    runningProcesses.clear()
  })
}

let autoUpdateInitialized = false
let updateNotified = false
let updateBackgroundInterval = null
let updatePollingInterval = null
let updateTimeout = null
let lastMtime = 0

/**
 * Setup a watcher on the application executable or ASAR bundle.
 * If the package manager updates the app in background, we notify the Renderer
 * to show a "Restart Required" prompt.
 */
function setupAutoUpdateIPC() {
  if (autoUpdateInitialized) return
  autoUpdateInitialized = true

  let appPath = app.getAppPath()

  // In development, watch a dummy file
  if (process.env.DEV) {
    appPath = path.join(os.tmpdir(), 'migasfree-play-update.dummy')
    if (!existsSync(appPath)) {
      try {
        writeFileSync(appPath, 'dummy content')
      } catch (e) {
        console.error(`[AutoUpdate] Error creating dummy file: ${e.message}`)
      }
    }
  }

  // Initialize lastMtime immediately at startup
  try {
    if (existsSync(appPath)) {
      lastMtime = statSync(appPath).mtimeMs
      console.log(
        `[AutoUpdate] Initialized file watch on ${appPath} (mtime: ${lastMtime})`,
      )
    }
  } catch (err) {
    console.error(`[AutoUpdate] Initial stat failed: ${err.message}`)
  }

  const pollFile = () => {
    if (updateNotified) return

    try {
      if (existsSync(appPath)) {
        const currentMtime = statSync(appPath).mtimeMs
        if (lastMtime > 0 && currentMtime > lastMtime) {
          updateNotified = true
          console.log(
            `[AutoUpdate] Detected background update at ${appPath}. Notifying UI...`,
          )
          if (mainWindow && !mainWindow.isDestroyed()) {
            mainWindow.webContents.send('app:update-available')
          }
        }
        lastMtime = currentMtime
      }
    } catch (err) {
      console.error(`[AutoUpdate] Polling failed: ${err.message}`)
    }
  }

  // Start low-frequency continuous background polling (every 10 seconds)
  updateBackgroundInterval = setInterval(pollFile, 10000)

  ipcMain.on('app:start-update-polling', () => {
    if (updateNotified) return
    console.log('[AutoUpdate] Starting high-frequency FS polling...')

    // Reset tail timeout if it was cooling down
    if (updateTimeout) {
      clearTimeout(updateTimeout)
      updateTimeout = null
    }

    try {
      if (existsSync(appPath)) lastMtime = statSync(appPath).mtimeMs
    } catch {
      // Ignore if file is briefly missing during update
    }

    // Ensure we don't spawn multiple intervals
    if (!updatePollingInterval) {
      updatePollingInterval = setInterval(pollFile, 2000)
    }
  })

  ipcMain.on('app:stop-update-polling', () => {
    console.log(
      '[AutoUpdate] Stopping high-frequency FS polling in 60 seconds (cooldown tail)...',
    )

    if (updateTimeout) {
      clearTimeout(updateTimeout)
      updateTimeout = null
    }

    // Keep surveying for a minute after the task finished to catch the pkg manager trailing moves
    updateTimeout = setTimeout(() => {
      if (updatePollingInterval) {
        console.log(
          '[AutoUpdate] High-frequency FS polling officially stopped.',
        )
        clearInterval(updatePollingInterval)
        updatePollingInterval = null
      }
      updateTimeout = null
    }, 60000)
  })
}
