import { describe, it, expect, beforeEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { useProgramStore } from 'src/stores/program'

// Mock dependencies
vi.mock('boot/axios', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
  },
}))

vi.mock('boot/gettext', () => ({
  gettext: {
    $gettext: (key) => key,
    interpolate: (str) => str,
  },
}))

vi.mock('src/stores/envConfig', () => ({
  useEnvConfigStore: vi.fn(() => ({
    load: vi.fn().mockResolvedValue(true),
    user: 'test-user',
    password: 'test-pass',
  })),
}))

vi.mock('src/stores/preferences', () => ({
  usePreferencesStore: vi.fn(() => ({
    readPreferences: vi.fn(),
    showApps: false,
    showDevices: false,
    showTags: false,
  })),
}))

vi.mock('src/stores/ui', () => ({
  useUiStore: () => ({
    loading: vi.fn(),
    loadingFinished: vi.fn(),
    notifyError: vi.fn(),
    setLoadingNetworkErrorHandler: vi.fn(),
  }),
}))

// Mock other stores called in init
vi.mock('src/stores/apps', () => ({
  useAppsStore: () => ({ loadApps: vi.fn() }),
}))
vi.mock('src/stores/computer', () => ({
  useComputerStore: () => ({
    cid: 123,
    get isRegistered() {
      return !!this.cid && this.cid !== '0'
    },
    computerInfo: vi.fn(),
    computerId: vi.fn(),
    computerNetwork: vi.fn(),
    computerLabel: vi.fn(),
    computerData: vi.fn(),
    computerAttribute: vi.fn(),
    computerAssignedAttributes: vi.fn(),
  }),
}))
vi.mock('src/stores/devices', () => ({
  useDevicesStore: () => ({ computerDevices: vi.fn() }),
}))
vi.mock('src/stores/executions', () => ({
  useExecutionsStore: () => ({ getExecutions: vi.fn() }),
}))
vi.mock('src/stores/filters', () => ({
  useFiltersStore: () => ({ setCategories: vi.fn() }),
}))
vi.mock('src/stores/packages', () => ({
  usePackagesStore: () => ({
    get availableSet() {
      return new Set()
    },
    get installedSet() {
      return new Set()
    },
    setAvailablePackages: vi.fn(),
    setInstalledPackages: vi.fn(),
    setInventory: vi.fn(),
  }),
}))
vi.mock('src/stores/tags', () => ({
  useTagsStore: () => ({ getTags: vi.fn() }),
}))

import { api } from 'boot/axios'

describe('Program Store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()

    // Setup electronAPI mocks for ServerStore calls
    window.electronAPI.preferences.getClientInfo.mockResolvedValue({
      version: '5.0.0',
    })
    window.electronAPI.preferences.getProtocol.mockResolvedValue('http')
    window.electronAPI.preferences.canManageDevices.mockResolvedValue(true)
    window.electronAPI.preferences.getServerInfo.mockResolvedValue({
      server: 'migasfree.org',
    })
    // Setup Auth mocks
    window.electronAPI.token.request = vi
      .fn()
      .mockResolvedValue({ token: 'valid-token' })
    window.electronAPI.token.read.mockResolvedValue('')
    window.electronAPI.token.write.mockResolvedValue(undefined)
    window.electronAPI.getEnvConfig.mockResolvedValue({
      user: 'test-user',
      password: 'test-pass',
    })

    // Setup Axios mocks for External API calls (Server Info Only)
    api.get.mockImplementation((url) => {
      // Server Info (Public API)
      if (url.includes('/info'))
        return Promise.resolve({
          data: { version: '5.0.0', organization: 'Test Org' },
        })
      return Promise.resolve({ data: {} })
    })
  })

  it('init() flow runs successfully', async () => {
    const store = useProgramStore()

    await store.init()

    // Import the real stores to verify state was set correctly
    const { useServerStore } = await import('src/stores/server')
    const { useAuthStore } = await import('src/stores/auth')
    const serverStore = useServerStore()
    const authStore = useAuthStore()

    expect(serverStore.clientVersion).toBe('5.0.0')
    expect(serverStore.protocol).toBe('http')
    expect(serverStore.host).toBe('migasfree.org')
    expect(authStore.token).toBe('Token valid-token')
    expect(authStore.isTokenChecked).toBe(true)
    expect(api.get).not.toHaveBeenCalledWith(
      expect.stringContaining('/rest-auth/user/'),
      expect.anything(),
    )
  })

  it('init() stops app if client version is too low', async () => {
    // Override mock for this test
    window.electronAPI.preferences.getClientInfo.mockResolvedValue({
      version: '0.0.1',
    })

    const store = useProgramStore()

    await store.init()

    expect(store.appIsStopped).toBe(true)
    expect(store.status).toContain('requires at least')
  })

  it('init() stops app on invalid credentials', async () => {
    // Mock authStore.requestToken to return invalid_credentials error
    window.electronAPI.token.request.mockRejectedValue({
      response: { status: 400 },
    })

    const store = useProgramStore()

    await store.init()

    expect(store.appIsStopped).toBe(true)
    expect(store.status).toContain('Credentials are not valid')
  })

  it('setStatus() updates status value', () => {
    const store = useProgramStore()

    store.setStatus('Loading...')

    expect(store.status).toBe('Loading...')
  })

  it('setStopApp() stops the app', () => {
    const store = useProgramStore()

    expect(store.appIsStopped).toBe(false)
    store.setStopApp()
    expect(store.appIsStopped).toBe(true)
  })
})
