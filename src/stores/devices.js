import { ref } from 'vue'
import { defineStore, storeToRefs } from 'pinia'

import { api } from 'boot/axios'
import { gettext } from 'boot/gettext'

import { tokenApi } from 'config/app.conf'

import { useAuthStore } from './auth.js'
import { useComputerStore } from './computer.js'
import { useFiltersStore } from './filters.js'
import { useServerStore } from './server.js'
import { useUiStore } from './ui.js'

export const useDevicesStore = defineStore('devices', () => {
  const uiStore = useUiStore()
  const authStore = useAuthStore()
  const computerStore = useComputerStore()
  const filtersStore = useFiltersStore()
  const serverStore = useServerStore()

  const { cid } = storeToRefs(computerStore)
  const { token } = storeToRefs(authStore)
  const { initialUrl, serverVersion, isLegacyClient } = storeToRefs(serverStore)
  const { searchDevice, onlyAssignedDevices } = storeToRefs(filtersStore)

  const devices = ref([])
  const defaultLogicalDevice = ref(0)
  const inflictedLogicalDevices = ref([])
  const assignedLogicalDevices = ref([])
  const filteredDevices = ref([])
  const hasLoaded = ref(false)
  let pendingAvailableDevices = null

  const tokenRequest = async (method, url, payload = null) => {
    const config = { headers: { Authorization: token.value } }
    const request = api[method]

    return payload ? request(url, payload, config) : request(url, config)
  }

  const addDeviceIfMissing = async (item, type, availableCache = null) => {
    if (!devices.value.some((d) => d.id === item.device.id)) {
      try {
        const data = await getDeviceData(item.device.id, availableCache)
        data['x-type'] = type
        devices.value.push(data)
      } catch (err) {
        uiStore.notifyError(err)
      }
    }
  }

  const computerDevices = async () => {
    devices.value = []
    pendingAvailableDevices = null

    if (!computerStore.isRegistered) return

    try {
      let data
      if (isLegacyClient.value) {
        const response = await tokenRequest(
          'get',
          `${initialUrl.value.token}${tokenApi.computer}${cid.value}/devices/`,
        )
        data = response.data
      } else {
        data = await window.electronAPI.devices.getAssigned()
      }

      // Fetch available devices once on v5 to avoid N+1 CLI spawns
      let availableCache = null

      // Safe normalization for v4 and v5 structures
      if (data && Array.isArray(data.logical)) {
        // v5 server structure (via CLI or Safe API)
        const logicalList = []
        try {
          let available
          if (isLegacyClient.value) {
            const response = await tokenRequest(
              'get',
              `${initialUrl.value.token}${tokenApi.availableDevices}${cid.value}&page_size=${Number.MAX_SAFE_INTEGER}`,
            )
            available = response.data.results
          } else {
            available = await window.electronAPI.devices.getAvailable()
            availableCache = available
          }
          for (const outer of data.logical) {
            if (outer && typeof outer === 'object') {
              const keys = Object.keys(outer)
              if (keys.length > 0) {
                const inner = outer[keys[0]]
                if (inner && typeof inner === 'object') {
                  const physDev = Array.isArray(available)
                    ? available.find((d) => d.name === inner.name)
                    : null
                  const physId = physDev ? physDev.id : 0
                  logicalList.push({
                    id: inner.id,
                    device: {
                      id: physId,
                      name: inner.name,
                    },
                  })
                }
              }
            }
          }
        } catch (err) {
          console.error(
            '[devices] Failed to resolve available devices for logical list:',
            err,
          )
        }
        defaultLogicalDevice.value =
          data.default !== undefined ? data.default : 0
        assignedLogicalDevices.value = logicalList
        inflictedLogicalDevices.value = []
      } else {
        // v4 server structure or legacy/mock structure
        defaultLogicalDevice.value = data?.default_logical_device || 0
        assignedLogicalDevices.value =
          data?.assigned_logical_devices_to_cid || []
        inflictedLogicalDevices.value = data?.inflicted_logical_devices || []
      }

      if (
        !isLegacyClient.value &&
        !availableCache &&
        (assignedLogicalDevices.value.length > 0 ||
          inflictedLogicalDevices.value.length > 0)
      ) {
        availableCache = await window.electronAPI.devices.getAvailable()
      }

      if (availableCache) {
        pendingAvailableDevices = availableCache
      }

      // Process sequentially to avoid race conditions with duplicate checks
      for (const item of assignedLogicalDevices.value) {
        if (item.device && item.device.id) {
          await addDeviceIfMissing(item, 'assigned', availableCache)
        }
      }
      for (const item of inflictedLogicalDevices.value) {
        if (item.device && item.device.id) {
          await addDeviceIfMissing(item, 'inflicted', availableCache)
        }
      }
      hasLoaded.value = true
    } catch (err) {
      uiStore.notifyError(err)
    }
  }

  // today is forbidden use this method
  const setDefaultLogicalDevice = async (logicalId) => {
    if (!computerStore.isRegistered) return

    try {
      if (isLegacyClient.value) {
        await tokenRequest(
          'patch',
          `${initialUrl.value.token}${tokenApi.computer}${cid.value}/devices/`,
          { default_logical_device: logicalId },
        )
      } else {
        await window.electronAPI.devices.setDefault(logicalId)
      }
      defaultLogicalDevice.value = logicalId
    } catch (error) {
      uiStore.notifyError(error)
    }
  }

  const getAvailableDevices = async () => {
    if (!computerStore.isRegistered) return

    try {
      let results
      if (isLegacyClient.value) {
        const response = await tokenRequest(
          'get',
          `${initialUrl.value.token}${tokenApi.availableDevices}${cid.value}&page_size=${Number.MAX_SAFE_INTEGER}`,
        )
        results = response.data.results
      } else if (pendingAvailableDevices) {
        results = pendingAvailableDevices
        pendingAvailableDevices = null
      } else {
        results = await window.electronAPI.devices.getAvailable()
      }

      if (serverVersion.value.startsWith('4.')) {
        results = results.map((item) => ({
          ...item,
          data: JSON.parse(item.data),
        }))
        // Deduplicate results for v4 servers compatibility (buggy servers may return duplicates)
        const seen = new Set()
        results = results.filter((item) => {
          if (seen.has(item.id)) return false
          seen.add(item.id)
          return true
        })
      }

      results.forEach((item) => {
        item['x-type'] = 'available'
        if (!devices.value.some((d) => d.id === item.id)) {
          devices.value.push(item)
        }
      })

      filterDevices()
    } catch (error) {
      uiStore.notifyError(error)
    }
  }

  const getDeviceData = async (id, availableCache = null) => {
    try {
      let itemData
      if (isLegacyClient.value) {
        const response = await tokenRequest(
          'get',
          `${initialUrl.value.token}${tokenApi.deviceData}${id}/`,
        )
        itemData = response.data
      } else {
        const allAvailable =
          availableCache || (await window.electronAPI.devices.getAvailable())
        itemData = (allAvailable || []).find((d) => d.id === id)
        if (!itemData) throw new Error(gettext.$gettext('Device not found'))
      }

      const data = serverVersion.value.startsWith('4.')
        ? { ...itemData, data: JSON.parse(itemData.data) }
        : itemData

      return data
    } catch (error) {
      uiStore.notifyError(error)
      throw error
    }
  }

  const getFeaturesDevices = async () => {
    await Promise.all(
      devices.value.map((item, index) =>
        getLogicalDevice({ id: item.id, index }),
      ),
    )
  }

  const getLogicalDevice = async ({ id, index }) => {
    try {
      let results

      if (isLegacyClient.value) {
        const url = `${initialUrl.value.token}${tokenApi.logicalDevice}available/?cid=${cid.value}&did=${id}`
        const { data } = await tokenRequest('get', url)
        results = data?.results || []

        // Find already assigned/inflicted logical devices for this device to prevent "sin prestaciones"
        const localAssigned = assignedLogicalDevices.value.filter(
          (item) => item.device && item.device.id === id,
        )
        const localInflicted = inflictedLogicalDevices.value.filter(
          (item) => item.device && item.device.id === id,
        )

        for (const item of [...localAssigned, ...localInflicted]) {
          if (!results.some((r) => r.id === item.id)) {
            const altName =
              item.alternative_feature_name ||
              item.alternative_capability_name ||
              ''
            const capId =
              item.feature?.id || item.capability?.id || item.id || 0
            const capName =
              item.feature?.name || item.capability?.name || item.name || ''

            results.push({
              id: item.id,
              alternative_feature_name: altName,
              alternative_capability_name: altName,
              feature: {
                id: capId,
                name: capName,
              },
              capability: {
                id: capId,
                name: capName,
              },
              device: {
                id: id,
                name: item.device.name || '',
              },
              attributes: item.attributes || [],
            })
          }
        }

        if (!results.length) return
      } else {
        results = await window.electronAPI.devices.getLogical(id)
        if (!results?.length) return
      }

      // Deduplicate logical devices for v4 servers compatibility
      if (serverVersion.value.startsWith('4.')) {
        const seen = new Set()
        results = results.filter((item) => {
          if (seen.has(item.id)) return false
          seen.add(item.id)
          return true
        })
      }

      addLogicalDevices({
        results,
        index,
      })
    } catch (error) {
      uiStore.notifyError(error)
    }
  }

  const changeDeviceAttributes = async ({ id, attributes, element = null }) => {
    try {
      if (isLegacyClient.value) {
        const { data } = await tokenRequest(
          'patch',
          `${initialUrl.value.token}${tokenApi.logicalDevice}${id}/`,
          { attributes },
        )

        if (data?.id) {
          updateLogicalDeviceProperty(
            data.device?.id,
            id,
            'attributes',
            data.attributes,
          )
        }
      } else {
        const isAssigning = attributes.includes(computerStore.attribute)
        await window.electronAPI.devices.assign(id, isAssigning)
      }
      return true
    } catch (error) {
      uiStore.notifyError(error)
      return false
    } finally {
      if (element) element.disabled = false
    }
  }

  const filterDevices = () => {
    const pattern = searchDevice.value?.toLowerCase()
    const needSearch = !!pattern
    const needAssigned = onlyAssignedDevices.value

    filteredDevices.value = devices.value.filter((device) => {
      if (needAssigned) {
        const hasAssignedLogical =
          Array.isArray(device.logical) &&
          device.logical.some(
            (l) => l['x-type'] === 'assigned' || l['x-type'] === 'inflicted',
          )
        const isDeviceAssigned =
          device['x-type'] === 'assigned' || device['x-type'] === 'inflicted'

        if (!hasAssignedLogical && !isDeviceAssigned) return false
      }

      if (needSearch) {
        const modelName = device.model?.name?.toLowerCase()
        const manufacturerName = device.model?.manufacturer?.name?.toLowerCase()
        const dataName = device.data?.NAME?.toLowerCase()

        return (
          (modelName && modelName.includes(pattern)) ||
          (manufacturerName && manufacturerName.includes(pattern)) ||
          (dataName && dataName.includes(pattern))
        )
      }

      return true
    })
  }

  const getCapabilityName = (item) =>
    serverVersion.value.startsWith('4.')
      ? item.feature?.name || ''
      : item.capability?.name || ''

  const addLogicalDevices = (value) => {
    const inflictedIds = new Set(inflictedLogicalDevices.value.map((d) => d.id))
    const assignedIds = new Set(assignedLogicalDevices.value.map((d) => d.id))
    const defaultId = defaultLogicalDevice.value

    value.results.forEach((item) => {
      if (inflictedIds.has(item.id)) {
        item['x-type'] = 'inflicted'
      } else if (assignedIds.has(item.id)) {
        item['x-type'] = 'assigned'
      } else {
        item['x-type'] = 'available'
      }

      item['x-is-default'] = defaultId === item.id
    })

    value.results.sort((a, b) =>
      getCapabilityName(a).localeCompare(getCapabilityName(b)),
    )

    devices.value[value.index].logical = value.results
  }

  const updateLogicalDeviceProperty = (
    deviceId,
    logicalId,
    property,
    value,
  ) => {
    const device = devices.value.find((d) => d.id === deviceId)
    if (!device || !Array.isArray(device.logical)) return

    const logical = device.logical.find((l) => l.id === logicalId)
    if (!logical) return

    logical[property] = value

    if (property === 'x-type') {
      if (device.logical.some((l) => l['x-type'] === 'assigned')) {
        device['x-type'] = 'assigned'
      } else if (device.logical.some((l) => l['x-type'] === 'inflicted')) {
        device['x-type'] = 'inflicted'
      } else {
        device['x-type'] = 'available'
      }
      filterDevices()
    }
  }

  const addAssignedDevice = (value) => {
    updateLogicalDeviceProperty(value.device, value.id, 'x-type', 'assigned')
  }

  const removeAssignedDevice = (value) => {
    updateLogicalDeviceProperty(value.device, value.id, 'x-type', 'available')
  }

  return {
    devices,
    filteredDevices,
    computerDevices,
    setDefaultLogicalDevice,
    getAvailableDevices,
    getDeviceData,
    getFeaturesDevices,
    changeDeviceAttributes,
    filterDevices,
    addAssignedDevice,
    removeAssignedDevice,
    hasLoaded,
  }
})
