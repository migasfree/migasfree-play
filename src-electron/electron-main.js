/* eslint no-undef: "off" */

import { fileURLToPath } from 'node:url'
import path from 'node:path'
import os from 'node:os'
import { spawn, execFileSync } from 'child_process'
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
  statSync,
  existsSync,
  writeFileSync,
  readFileSync,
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

/**
 * Detect the real user's dark mode when running as root (sudo).
 * nativeTheme is blind to the user's D-Bus session in that case.
 *
 * Detection cascade (cross-DE):
 *   1. XDG portal — org.freedesktop.portal.Settings (GNOME, KDE Plasma 5.25+)
 *   2. gsettings  — org.gnome.desktop.interface color-scheme (GNOME only)
 *   3. kdeglobals — ~/.config/kdeglobals ColorScheme field (KDE, no D-Bus)
 *
 * Returns true (dark), false (light), or null if not applicable / undetectable.
 */
function getRealUserDarkMode() {
  if (process.platform !== 'linux' || process.getuid?.() !== 0) return null

  const sudoUser = process.env.SUDO_USER
  if (!sudoUser) return null

  try {
    const uid = execFileSync('id', ['-u', sudoUser], { timeout: 1000 })
      .toString()
      .trim()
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
      const out = execFileSync(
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
      ).toString()
      const m = out.match(/uint32\s+(\d+)/)
      if (m) {
        const v = parseInt(m[1], 10)
        if (v === 1) return true
        if (v === 2) return false
        // v === 0: no preference — fall through to gsettings for a precise answer
      }
    } catch {
      // Portal not available (old DE or KDE < 5.25)
    }

    // 2. GNOME gsettings
    // Returns 'prefer-dark', 'prefer-light', or 'default' (treated as light).
    // Once gsettings responds we always return a boolean — never fall through.
    try {
      const s = execFileSync(
        'gsettings',
        ['get', 'org.gnome.desktop.interface', 'color-scheme'],
        { timeout: 2000, env: userEnv },
      )
        .toString()
        .trim()
      // Any value other than 'prefer-dark' (including 'default') means light mode
      return s.includes('prefer-dark')
    } catch {
      // Not GNOME
    }

    // 3. KDE kdeglobals (plain text file — no D-Bus needed)
    try {
      const cfg = readFileSync(`/home/${sudoUser}/.config/kdeglobals`, 'utf8')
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

/**
 * Poll-based hot-switch for root-launched apps.
 *
 * D-Bus security policy allows root to make synchronous calls to the user's
 * session bus (used successfully in getRealUserDarkMode) but blocks signal
 * subscriptions across UIDs. Instead of fighting that restriction, we poll
 * getRealUserDarkMode() every 2 s and send 'theme:native-updated' to the
 * renderer only when the value actually changes.
 */
let themePollInterval = null
let lastPolledDarkMode = null

function startUserThemePoll(win) {
  if (themePollInterval) return

  lastPolledDarkMode = getRealUserDarkMode()
  console.log(
    `[ThemeWatcher] polling started (current: ${
      lastPolledDarkMode === null
        ? 'unknown'
        : lastPolledDarkMode
          ? 'dark'
          : 'light'
    })`,
  )

  themePollInterval = setInterval(() => {
    const current = getRealUserDarkMode()
    if (current !== null && current !== lastPolledDarkMode) {
      lastPolledDarkMode = current
      console.log(
        `[ThemeWatcher] theme changed → ${current ? 'dark' : 'light'}`,
      )
      if (win && !win.isDestroyed()) {
        win.webContents.send('theme:native-updated')
      }
    }
  }, 2000)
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

const logFile = path.join(os.tmpdir(), 'migasfree-play.log')
const logStream = (message, type = 'INFO') => {
  if (!app.debug) return
  const timestamp = new Date().toISOString()
  const logMessage = `[${timestamp}] [${type}] ${message}\n`
  try {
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
  const user = process.env.MFP_USER || envDefaults.user
  const password = process.env.MFP_PASSWORD || envDefaults.password

  let isV5 = false
  try {
    const version = await getClientVersion()
    if (version && !version.startsWith('4.')) {
      isV5 = true
    }
  } catch (err) {
    // Ignore error, assume v4
  }

  if (
    !isV5 &&
    (user === envDefaults.user || password === envDefaults.password)
  ) {
    console.warn(
      '[Security] Application is using default credentials. Set MFP_USER and MFP_PASSWORD environment variables.',
    )
  }

  return {
    executionsLimit:
      parseInt(process.env.MFP_EXECUTIONS_LIMIT) || envDefaults.executionsLimit,
    user,
    password,
  }
})
ipcMain.on('app:set-can-exit', (_, value) => {
  app.canExit = value
})

ipcMain.handle('theme:should-use-dark-colors', () => {
  // When running as root, nativeTheme can't see the real user's theme.
  // Try to read it via gsettings from the user's D-Bus session.
  const realUserDark = getRealUserDarkMode()
  if (realUserDark !== null) return realUserDark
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
        proc.subprocess.kill('SIGKILL')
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
      proc.subprocess.kill('SIGTERM')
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
  // the regular user's session, so we use a gsettings monitor subprocess instead.
  if (
    process.platform === 'linux' &&
    process.getuid?.() === 0 &&
    process.env.SUDO_USER
  ) {
    startUserThemePoll(mainWindow)
  } else {
    nativeTheme.on('updated', () => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send('theme:native-updated')
      }
    })
  }

  // Start the IPC bindings for Auto-Update events
  setupAutoUpdateIPC(mainWindow)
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
    if (themePollInterval) {
      clearInterval(themePollInterval)
      themePollInterval = null
    }
  })
}

let updateNotified = false
let updatePollingInterval = null
let updateTimeout = null
let lastMtime = 0

/**
 * Setup a watcher on the application executable or ASAR bundle.
 * If the package manager updates the app in background, we notify the Renderer
 * to show a "Restart Required" prompt.
 */
function setupAutoUpdateIPC(win) {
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
          if (win && !win.isDestroyed()) {
            win.webContents.send('app:update-available')
          }
        }
        lastMtime = currentMtime
      }
    } catch (err) {
      console.error(`[AutoUpdate] Polling failed: ${err.message}`)
    }
  }

  // Start low-frequency continuous background polling (every 10 seconds)
  setInterval(pollFile, 10000)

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

    // Keep surveying for a minute after the task finished to catch the pkg manager trailing moves
    updateTimeout = setTimeout(() => {
      if (updatePollingInterval) {
        console.log(
          '[AutoUpdate] High-frequency FS polling officially stopped.',
        )
        clearInterval(updatePollingInterval)
        updatePollingInterval = null
      }
    }, 60000)
  })
}
