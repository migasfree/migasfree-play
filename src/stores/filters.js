import { ref } from 'vue'
import { defineStore, storeToRefs } from 'pinia'

import { api } from 'boot/axios'

import { useAuthStore } from './auth.js'
import { useServerStore } from './server.js'
import { useUiStore } from './ui.js'

import { tokenApi, tokenApiv4 } from 'config/app.conf'

export const useFiltersStore = defineStore('filters', () => {
  const categories = ref([])
  const selectedCategory = ref(null)
  const searchApp = ref(null)
  const appStatusFilter = ref(null)
  const searchDevice = ref(null)
  const onlyAssignedDevices = ref(false)

  const setCategories = async () => {
    const authStore = useAuthStore()
    const serverStore = useServerStore()
    const uiStore = useUiStore()

    const { token } = storeToRefs(authStore)
    const { initialUrl, isLegacyClient, isLegacyServer } =
      storeToRefs(serverStore)

    try {
      let data
      if (isLegacyClient.value) {
        const base = `${initialUrl.value.token}`
        const url = isLegacyServer.value
          ? `${base}${tokenApiv4.categories}`
          : `${base}${tokenApi.categories}?page_size=${Number.MAX_SAFE_INTEGER}`
        const response = await api.get(url, {
          headers: { Authorization: token.value },
        })
        data = response.data
      } else {
        data = await window.electronAPI.apps.getCategories()
      }

      if (isLegacyServer.value) {
        categories.value =
          data && typeof data === 'object'
            ? Object.entries(data).map(([key, val]) => ({
                id: Number(key),
                name: val,
              }))
            : []
      } else {
        const list = Array.isArray(data) ? data : data?.results || []
        categories.value = list.map(({ id, name }) => ({ id, name }))
      }
    } catch (error) {
      uiStore.notifyError(error)
    }
  }

  return {
    categories,
    selectedCategory,
    searchApp,
    appStatusFilter,
    searchDevice,
    onlyAssignedDevices,
    setCategories,
  }
})
