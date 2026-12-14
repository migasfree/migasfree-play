import { describe, it, expect, beforeEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { useAppsStore } from 'src/stores/apps'
import { useFiltersStore } from 'src/stores/filters'
import { usePackagesStore } from 'src/stores/packages'
import { useComputerStore } from 'src/stores/computer'
import { useAuthStore } from 'src/stores/auth'
import { useServerStore } from 'src/stores/server'

import { api } from 'boot/axios'

// Define shared state objects to ensure singleton behavior in mocks
// We use a setup helper or just define them here because we can't easily hoist refs into vi.mock
// Strategy: use vi.mock with a factory that returns a consistent object.
// But we need to access 'vue' inside the factory.

vi.mock('boot/axios', () => ({
  api: { get: vi.fn() },
}))

vi.mock('config/app.conf', () => ({
  publicApi: { prefix: '/api/v1/public' },
  tokenApi: { prefix: '/api/v1/token', apps: '/apps/' },
  minimumClientVersion: '4.20',
}))

vi.mock('src/stores/computer', async () => {
  const { ref, computed } = await import('vue')
  const cid = ref(123)
  const project = ref('migasfree')
  const isRegisteredComp = computed(
    () => !!cid.value && cid.value !== '0' && cid.value !== 0,
  )
  const store = {
    cid,
    project,
    get isRegistered() {
      return isRegisteredComp.value
    },
    computerId: vi.fn(),
    computerData: vi.fn(),
    computerNetwork: vi.fn(),
    computerLabel: vi.fn(),
    computerAttribute: vi.fn(),
    registerComputer: vi.fn(),
  }
  return {
    useComputerStore: () => store,
  }
})

vi.mock('src/stores/program', async () => {
  const { ref } = await import('vue')
  const state = {
    initialUrl: ref({ token: 'http://api' }),
    token: ref('valid-token'),
  }
  return { useProgramStore: () => state }
})

vi.mock('src/stores/filters', async () => {
  const { ref } = await import('vue')
  const state = {
    searchApp: ref(''),
    selectedCategory: ref(null),
    appStatusFilter: ref(null),
  }
  return { useFiltersStore: () => state }
})

vi.mock('src/stores/packages', async () => {
  const { ref } = await import('vue')
  const installed = ref([])
  const available = ref([])
  const state = {
    installed,
    available,
    get installedSet() {
      return new Set(installed.value)
    },
    get availableSet() {
      return new Set(available.value)
    },
    setAvailablePackages: vi.fn(),
    setInstalledPackages: vi.fn(),
    setInventory: vi.fn(),
  }
  return { usePackagesStore: () => state }
})

vi.mock('src/stores/ui', () => ({
  useUiStore: () => ({ notifyError: vi.fn() }),
}))

const mockAppsData = [
  {
    id: 1,
    name: 'Firefox',
    description: 'Web browser',
    category: { id: 1, name: 'Internet' },
    packages_by_project: [
      { project: { name: 'migasfree' }, packages_to_install: ['firefox'] },
      { project: { name: 'other' }, packages_to_install: ['firefox-nightly'] },
    ],
  },
  {
    id: 2,
    name: 'VLC',
    description: 'Media player',
    category: { id: 2, name: 'Multimedia' },
    packages_by_project: [
      { project: { name: 'migasfree' }, packages_to_install: ['vlc'] },
    ],
  },
  {
    id: 3,
    name: 'GIMP',
    description: 'Image editor',
    category: { id: 3, name: 'Graphics' },
    packages_by_project: [
      { project: { name: 'migasfree' }, packages_to_install: ['gimp'] },
    ],
  },
]

describe('Apps Store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()
    api.get.mockResolvedValue({ data: { results: mockAppsData } })

    window.electronAPI = {
      apps: {
        getAvailable: vi.fn().mockResolvedValue(mockAppsData),
      },
    }

    // Reset mock stores state
    const filters = useFiltersStore()
    filters.searchApp.value = ''
    filters.selectedCategory.value = null
    filters.appStatusFilter.value = null

    const packages = usePackagesStore()
    packages.installed.value = []

    const computer = useComputerStore()
    computer.cid.value = 'computer-123'
    computer.project.value = 'migasfree'

    const server = useServerStore()
    server.protocol = ''
    server.host = ''
  })

  it('loadApps() fetches and processes apps correctly', async () => {
    const store = useAppsStore()
    await store.loadApps()

    expect(store.filteredApps.length).toBe(3)
    expect(store.filteredApps[0].name).toBe('Firefox')
    expect(store.filteredApps[0].packages_to_install).toEqual(['firefox'])
  })

  it('filters apps by search text', async () => {
    const store = useAppsStore()
    const filtersStore = useFiltersStore()
    await store.loadApps()

    filtersStore.searchApp.value = 'web'
    store.filterApps()
    expect(store.filteredApps.length).toBe(1)
    expect(store.filteredApps[0].name).toBe('Firefox')

    filtersStore.searchApp.value = 'vlc'
    store.filterApps()
    expect(store.filteredApps[0].name).toBe('VLC')
  })

  it('filters apps by category', async () => {
    const store = useAppsStore()
    const filtersStore = useFiltersStore()
    await store.loadApps()

    filtersStore.selectedCategory.value = { id: 2, name: 'Multimedia' }
    store.filterApps()
    expect(store.filteredApps.length).toBe(1)
    expect(store.filteredApps[0].name).toBe('VLC')
  })

  it('filters by app status: installed', async () => {
    const store = useAppsStore()
    const filtersStore = useFiltersStore()
    const packagesStore = usePackagesStore()
    await store.loadApps()

    // All packages available so none are 'unavailable'
    packagesStore.available.value = ['firefox', 'vlc', 'gimp']

    // Only VLC installed
    packagesStore.installed.value = ['vlc']
    filtersStore.appStatusFilter.value = 'installed'
    store.filterApps()
    expect(store.filteredApps.length).toBe(1)
    expect(store.filteredApps[0].name).toBe('VLC')
  })

  it('filters by app status: not_installed', async () => {
    const store = useAppsStore()
    const filtersStore = useFiltersStore()
    const packagesStore = usePackagesStore()
    await store.loadApps()

    packagesStore.available.value = ['firefox', 'vlc', 'gimp']
    packagesStore.installed.value = ['vlc']
    filtersStore.appStatusFilter.value = 'not_installed'
    store.filterApps()
    // Firefox and GIMP are available and not installed (level U assumed)
    expect(store.filteredApps.length).toBe(2)
    const names = store.filteredApps.map((a) => a.name)
    expect(names).toContain('Firefox')
    expect(names).toContain('GIMP')
  })

  it('filters by app status: unavailable', async () => {
    const store = useAppsStore()
    const filtersStore = useFiltersStore()
    const packagesStore = usePackagesStore()
    await store.loadApps()

    // GIMP package not in available
    packagesStore.available.value = ['firefox', 'vlc']
    packagesStore.installed.value = []
    filtersStore.appStatusFilter.value = 'unavailable'
    store.filterApps()
    expect(store.filteredApps.length).toBe(1)
    expect(store.filteredApps[0].name).toBe('GIMP')
  })

  it('shows all apps when status filter is null', async () => {
    const store = useAppsStore()
    const filtersStore = useFiltersStore()
    await store.loadApps()

    filtersStore.appStatusFilter.value = null
    store.filterApps()
    expect(store.filteredApps.length).toBe(3)
  })

  it('computes all packages from apps', async () => {
    const store = useAppsStore()
    await store.loadApps()
    const pkgs = store.getAppsPackages
    expect(pkgs).toContain('firefox')
    expect(pkgs).toContain('vlc')
    expect(pkgs).toContain('gimp')
  })

  it('automatically refilters when userIsPrivileged changes', async () => {
    const store = useAppsStore()
    const authStore = useAuthStore()
    const packagesStore = usePackagesStore()
    const filtersStore = useFiltersStore()

    mockAppsData[2].level = { id: 'A', name: 'Administrator' }
    await store.loadApps()

    packagesStore.available.value = ['firefox', 'vlc', 'gimp']
    packagesStore.installed.value = []

    filtersStore.appStatusFilter.value = 'privileged'
    store.filterApps()

    expect(store.filteredApps.length).toBe(1)
    expect(store.filteredApps[0].name).toBe('GIMP')

    authStore.user.isPrivileged = true

    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(store.filteredApps.length).toBe(0)
  })

  it('resolves relative app icon URLs against server baseDomain while preserving absolute URLs', async () => {
    const store = useAppsStore()
    const serverStore = useServerStore()
    serverStore.protocol = 'https'
    serverStore.host = 'migasfree.example.com'

    window.electronAPI.apps.getAvailable.mockResolvedValue([
      {
        id: 10,
        name: 'Relative Root Icon',
        description: 'Desc',
        icon: '/pub/catalog_icons/app_10.png',
        category: { id: 1, name: 'Internet' },
        packages_by_project: [
          { project: { name: 'migasfree' }, packages_to_install: ['app10'] },
        ],
      },
      {
        id: 11,
        name: 'Relative Path Icon',
        description: 'Desc',
        icon: 'pub/catalog_icons/app_11.png',
        category: { id: 1, name: 'Internet' },
        packages_by_project: [
          { project: { name: 'migasfree' }, packages_to_install: ['app11'] },
        ],
      },
      {
        id: 12,
        name: 'Absolute Icon',
        description: 'Desc',
        icon: 'https://cdn.example.com/icon.png',
        category: { id: 1, name: 'Internet' },
        packages_by_project: [
          { project: { name: 'migasfree' }, packages_to_install: ['app12'] },
        ],
      },
      {
        id: 13,
        name: 'Data URI Icon',
        description: 'Desc',
        icon: 'data:image/png;base64,AAAA',
        category: { id: 1, name: 'Internet' },
        packages_by_project: [
          { project: { name: 'migasfree' }, packages_to_install: ['app13'] },
        ],
      },
      {
        id: 14,
        name: 'Missing Icon',
        description: 'Desc',
        icon: null,
        category: { id: 1, name: 'Internet' },
        packages_by_project: [
          { project: { name: 'migasfree' }, packages_to_install: ['app14'] },
        ],
      },
    ])

    await store.loadApps()

    expect(store.apps.map((a) => a.icon)).toEqual([
      'https://migasfree.example.com/pub/catalog_icons/app_10.png',
      'https://migasfree.example.com/pub/catalog_icons/app_11.png',
      'https://cdn.example.com/icon.png',
      'data:image/png;base64,AAAA',
      '',
    ])
  })

  it('returns unavailable when packages_to_install is empty and handles null app fields safely', async () => {
    const store = useAppsStore()
    const filtersStore = useFiltersStore()
    const packagesStore = usePackagesStore()

    packagesStore.available.value = ['firefox']
    packagesStore.installed.value = []

    expect(
      store.getAppStatus(
        { packages_to_install: [], level: { id: 'A' } },
        packagesStore,
        false,
      ),
    ).toBe('unavailable')

    window.electronAPI.apps.getAvailable.mockResolvedValue([
      {
        id: 20,
        name: null,
        description: null,
        category: null,
        level: null,
        packages_by_project: [
          { project: { name: 'migasfree' }, packages_to_install: [] },
        ],
      },
    ])

    await store.loadApps()
    filtersStore.selectedCategory.value = { id: 1, name: 'Internet' }
    filtersStore.searchApp.value = 'firefox'
    store.filterApps()
    expect(store.filteredApps).toEqual([])

    filtersStore.selectedCategory.value = null
    filtersStore.searchApp.value = ''
    filtersStore.appStatusFilter.value = 'unavailable'
    store.filterApps()
    expect(store.filteredApps.length).toBe(1)
  })

  it('fetches apps via HTTP API when isLegacyClient is true', async () => {
    const store = useAppsStore()
    const serverStore = useServerStore()
    serverStore.clientVersion = '4.20'
    serverStore.protocol = 'https'
    serverStore.host = 'api.example.com'

    api.get.mockResolvedValue({
      data: {
        results: [
          {
            id: 99,
            name: 'Legacy App',
            description: 'Fetched over HTTP',
            icon: '/pub/catalog_icons/legacy.png',
            category: { id: 1, name: 'Internet' },
            packages_by_project: [
              {
                project: { name: 'migasfree' },
                packages_to_install: ['legacy'],
              },
            ],
          },
        ],
      },
    })

    await store.loadApps()

    expect(window.electronAPI.apps.getAvailable).not.toHaveBeenCalled()
    expect(api.get).toHaveBeenCalledWith(
      expect.stringContaining(
        'https://api.example.com/api/v1/token/apps/computer-123',
      ),
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: expect.any(String) }),
      }),
    )
    expect(store.apps).toHaveLength(1)
    expect(store.apps[0].icon).toBe(
      'https://api.example.com/pub/catalog_icons/legacy.png',
    )
  })

  it('skips loadApps when computer is unregistered (cid === "0")', async () => {
    const store = useAppsStore()
    const computerStore = useComputerStore()
    computerStore.cid.value = '0'

    await store.loadApps()

    expect(window.electronAPI.apps.getAvailable).not.toHaveBeenCalled()
    expect(api.get).not.toHaveBeenCalled()
    expect(store.apps).toEqual([])
  })

  it('automatically refilters apps when packagesStore installed/available change', async () => {
    const store = useAppsStore()
    const filtersStore = useFiltersStore()
    const packagesStore = usePackagesStore()

    packagesStore.available.value = ['firefox', 'vlc', 'gimp']
    packagesStore.installed.value = []

    await store.loadApps()
    filtersStore.appStatusFilter.value = 'installed'
    store.filterApps()
    expect(store.filteredApps).toHaveLength(0)

    packagesStore.installed.value = ['vlc']
    await new Promise((resolve) => setTimeout(resolve, 0))

    expect(store.filteredApps).toHaveLength(1)
    expect(store.filteredApps[0].name).toBe('VLC')
  })
})
