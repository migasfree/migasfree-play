import { ref, computed } from 'vue'
import { defineStore, storeToRefs } from 'pinia'

import { useServerStore } from './server.js'
import { useUiStore } from './ui.js'
import { useComputerStore } from './computer.js'

export const usePackagesStore = defineStore('packages', () => {
  const uiStore = useUiStore()
  const serverStore = useServerStore()
  const computerStore = useComputerStore()

  const { clientVersion } = storeToRefs(serverStore)

  const available = ref([])
  const installed = ref([])
  const inventory = ref([])

  const runPackageFetch = async (fn) => {
    try {
      return (await fn()) || []
    } catch (error) {
      uiStore.notifyError(error)
      return []
    }
  }

  const setAvailablePackages = async () => {
    if (!computerStore.isRegistered) return
    available.value = await runPackageFetch(() =>
      window.electronAPI.packages.getAvailable(clientVersion.value),
    )
  }

  const setInstalledPackages = async (appsPackagesList = []) => {
    if (!computerStore.isRegistered) return

    let list = appsPackagesList
    if (!list || list.length === 0) {
      const { useAppsStore } = await import('./apps.js')
      const appsStore = useAppsStore()
      list = appsStore.getAppsPackages || []
    }

    installed.value = await runPackageFetch(() =>
      window.electronAPI.packages.getInstalled(list, clientVersion.value),
    )
  }

  const setInventory = async () => {
    if (!computerStore.isRegistered) return
    inventory.value = await runPackageFetch(() =>
      window.electronAPI.packages.getInventory(clientVersion.value),
    )
  }

  const availableSet = computed(() => new Set(available.value))
  const installedSet = computed(() => new Set(installed.value))

  return {
    available,
    installed,
    inventory,
    availableSet,
    installedSet,
    setAvailablePackages,
    setInstalledPackages,
    setInventory,
  }
})
