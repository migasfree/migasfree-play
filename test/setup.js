/**
 * Vitest setup file - Global mocks and configuration
 */

import { vi } from 'vitest'

// Mock window.electronAPI for renderer tests
global.window = global.window || {}
global.window.electronAPI = {
  // App State & Control
  getSyncAfterStart: vi.fn().mockResolvedValue(false),
  getPlatform: vi.fn().mockResolvedValue('linux'),
  getEnvConfig: vi.fn().mockResolvedValue({
    executionsLimit: 5,
    user: 'migasfree-play',
    password: 'migasfree-play',
  }),
  setCanExit: vi.fn(),
  log: vi.fn(),

  // Window Control
  show: vi.fn().mockResolvedValue(undefined),
  isMinimized: vi.fn().mockResolvedValue(false),
  close: vi.fn().mockResolvedValue(undefined),
  onTriggerSync: vi.fn().mockReturnValue(() => {}),

  // Auto Update
  onUpdateAvailable: vi.fn().mockReturnValue(() => {}),
  relaunchApp: vi.fn(),
  startUpdatePolling: vi.fn(),
  stopUpdatePolling: vi.fn(),

  // Command Execution
  spawnCommand: vi.fn(),
  killCommand: vi.fn(),
  getActiveTasks: vi.fn().mockResolvedValue([]),
  onCommandStdout: vi.fn().mockReturnValue(() => {}),
  onCommandStderr: vi.fn().mockReturnValue(() => {}),
  onCommandExit: vi.fn().mockReturnValue(() => {}),
  removeCommandListeners: vi.fn(),
  clearCommandListeners: vi.fn(),

  // Domain APIs (matching src-electron/electron-preload.js 1:1)
  packages: {
    getAvailable: vi.fn(),
    getInstalled: vi.fn(),
    getInventory: vi.fn(),
  },
  preferences: {
    read: vi.fn(),
    write: vi.fn(),
    getServerInfo: vi.fn(),
    getClientInfo: vi.fn(),
    getProtocol: vi.fn(),
    canManageDevices: vi.fn(),
  },
  computer: {
    getId: vi.fn(),
    getInfo: vi.fn(),
    getCidAttribute: vi.fn(),
    getAssignedAttributes: vi.fn(),
    getNetwork: vi.fn(),
    register: vi.fn(),
  },
  token: {
    read: vi.fn(),
    write: vi.fn(),
    request: vi.fn(),
  },
  executions: {
    read: vi.fn(),
    write: vi.fn(),
  },
  tags: {
    get: vi.fn(),
  },
  apps: {
    getAvailable: vi.fn(),
    getCategories: vi.fn(),
  },
  devices: {
    getAvailable: vi.fn(),
    getLogical: vi.fn(),
    getAssigned: vi.fn(),
    assign: vi.fn(),
    setDefault: vi.fn(),
  },
  user: {
    check: vi.fn(),
  },
  theme: {
    shouldUseDarkColors: vi.fn().mockResolvedValue(false),
    onNativeThemeUpdated: vi.fn().mockReturnValue(() => {}),
  },
}

// Mock Quasar plugins
vi.mock('quasar', async () => {
  const actual = await vi.importActual('quasar')
  return {
    ...actual,
    useQuasar: () => ({
      dark: { isActive: false, set: vi.fn() },
      notify: vi.fn(),
      localStorage: {
        getItem: vi.fn(),
        setItem: vi.fn(),
      },
    }),
    copyToClipboard: vi.fn().mockResolvedValue(undefined),
  }
})
