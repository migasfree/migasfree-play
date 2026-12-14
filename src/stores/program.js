import { ref, computed } from 'vue'
import { defineStore } from 'pinia'

import { gettext } from 'boot/gettext'

import { useAppsStore } from './apps.js'
import { useAuthStore } from './auth.js'
import { useComputerStore } from './computer.js'
import { useDevicesStore } from './devices.js'
import { useEnvConfigStore } from './envConfig.js'
import { useExecutionsStore } from './executions.js'
import { useFiltersStore } from './filters.js'
import { usePackagesStore } from './packages.js'
import { usePreferencesStore } from './preferences.js'
import { useServerStore } from './server.js'
import { useTagsStore } from './tags.js'
import { useUiStore } from './ui.js'

export const useProgramStore = defineStore('program', () => {
  const uiStore = useUiStore()

  // Own state
  const status = ref('')
  const stopApp = ref(false)
  const isInitialized = ref(false)

  const appIsStopped = computed(() => stopApp.value)

  const init = async () => {
    isInitialized.value = false

    const appsStore = useAppsStore()
    const authStore = useAuthStore()
    const computerStore = useComputerStore()
    const devicesStore = useDevicesStore()
    const envConfigStore = useEnvConfigStore()
    const executionsStore = useExecutionsStore()
    const filtersStore = useFiltersStore()
    const packagesStore = usePackagesStore()
    const preferencesStore = usePreferencesStore()
    const serverStore = useServerStore()
    const tagsStore = useTagsStore()

    stopApp.value = false
    uiStore.setLoadingNetworkErrorHandler((message) => {
      setStatus(message)
      setStopApp()
    })
    uiStore.loading()

    // 1. Core initialization (Sequential)
    await envConfigStore.load()

    setStatus(gettext.$gettext('Preferences'))
    await preferencesStore.readPreferences()
    if (appIsStopped.value) return

    await serverStore.clientInfo()
    const versionCheck = serverStore.checkClientVersion()
    if (versionCheck.error) {
      setStatus(versionCheck.message)
      setStopApp()
      return
    }

    await serverStore.apiProtocol()
    await serverStore.clientManageDevices()
    await serverStore.serverHost()
    serverStore.setInitialUrl()

    // Authentication Setup
    authStore.setServerInfo(serverStore.protocol, serverStore.host)
    setStatus(gettext.$gettext('Server'))

    await Promise.all([
      serverStore.serverInfo(),
      (async () => {
        const storedToken = await authStore.readToken()
        if (storedToken) {
          authStore.setToken(storedToken)
          const checkResult = await authStore.checkToken()
          if (checkResult?.success) return
          if (checkResult?.error === 'no_connection') {
            setStatus(gettext.$gettext('There is no connection to the server'))
            setStopApp()
            return
          }
        }

        const newToken = await authStore.requestToken()
        if (newToken?.error === 'invalid_credentials') {
          setStatus(
            gettext.$gettext('Credentials are not valid. Review app settings.'),
          )
          setStopApp()
          return
        }
        if (newToken?.error) {
          setStatus(gettext.$gettext('There is no connection to the server'))
          setStopApp()
          return
        }
        if (!newToken) {
          setStatus(gettext.$gettext('Failed to obtain token'))
          setStopApp()
          return
        }

        await authStore.saveToken(newToken)
        authStore.setTokenChecked(true)
      })(),
    ])
    if (appIsStopped.value) return

    // Computer Identification
    setStatus(gettext.$gettext('Computer'))
    await computerStore.computerInfo()
    await computerStore.computerId()
    await Promise.all([
      computerStore.computerNetwork(),
      (async () => {
        if (!serverStore.isLegacyServer) {
          await computerStore.computerLabel()
        }
      })(),
      computerStore.computerData(),
      computerStore.computerAttribute(),
      computerStore.computerAssignedAttributes(),
    ])

    // 2. Heavy Data loading (Parallel)
    const heavyPromises = []

    heavyPromises.push(executionsStore.getExecutions())

    if (computerStore.isRegistered) {
      heavyPromises.push(
        (async () => {
          if (preferencesStore.showApps) {
            setStatus(gettext.$gettext('Apps'))
            await appsStore.loadApps()
            await filtersStore.setCategories()
          }

          setStatus(gettext.$gettext('Packages'))
          await Promise.all([
            packagesStore.setAvailablePackages(),
            packagesStore.setInstalledPackages(appsStore.getAppsPackages),
            packagesStore.setInventory(),
          ])

          // Force Set pre-computation (Performance Fix)
          packagesStore.availableSet.size
          packagesStore.installedSet.size

          if (preferencesStore.showApps) {
            appsStore.filterApps()
          }
        })(),
      )

      if (preferencesStore.showDevices) {
        heavyPromises.push(
          (async () => {
            setStatus(gettext.$gettext('Devices'))
            await devicesStore.computerDevices()
            await devicesStore.getAvailableDevices()
            await devicesStore.getFeaturesDevices()
          })(),
        )
      }

      if (preferencesStore.showTags) {
        heavyPromises.push(
          (async () => {
            setStatus(gettext.$gettext('Tags'))
            await tagsStore.getTags()
          })(),
        )
      }
    }

    await Promise.all(heavyPromises)

    setStatus('')
    uiStore.loadingFinished()
    isInitialized.value = true
  }

  const setStatus = (value) => {
    status.value = value
  }

  const setStopApp = () => {
    stopApp.value = true
  }

  return {
    status,
    appIsStopped,
    isInitialized,
    init,
    setStatus,
    setStopApp,
  }
})
