import { ipcMain } from 'electron'
import {
  cliExecute,
  parseJsonSafe,
  debug,
  getClientVersion,
} from '../python-utils.js'
import {
  validateDeviceId,
  validateDeviceAssignment,
} from '../ipc-validation.js'

export default function registerDevicesHandlers() {
  ipcMain.handle('devices:get-available', async () => {
    if (debug) console.log(`[ipc] Getting available devices...`)
    try {
      const version = await getClientVersion()
      if (version.startsWith('4.')) {
        return []
      }
      const results = await cliExecute([
        '--quiet',
        'devices',
        '--available',
        '--json',
      ])
      return parseJsonSafe(results) || []
    } catch (error) {
      if (debug) console.error(error)
      return []
    }
  })

  ipcMain.handle('devices:get-logical', async (_, payload) => {
    const { deviceId } = payload && typeof payload === 'object' ? payload : {}
    validateDeviceId(deviceId)
    if (debug) console.log(`[ipc] Getting logical devices...`)
    try {
      const version = await getClientVersion()
      if (version.startsWith('4.')) {
        return []
      }
      const args = ['--quiet', 'devices', '--logical', '--json']
      if (deviceId) {
        args.push('--device-id', deviceId.toString())
      }
      const results = await cliExecute(args)
      return parseJsonSafe(results) || []
    } catch (error) {
      if (debug) console.error(error)
      return []
    }
  })

  ipcMain.handle('devices:get-assigned', async () => {
    if (debug) console.log(`[ipc] Getting assigned devices...`)
    try {
      const version = await getClientVersion()
      if (version.startsWith('4.')) {
        return {
          assigned_logical_devices_to_cid: [],
          inflicted_logical_devices: [],
        }
      }
      const results = await cliExecute(['--quiet', 'devices', '--json'])
      return (
        parseJsonSafe(results) || {
          assigned_logical_devices_to_cid: [],
          inflicted_logical_devices: [],
        }
      )
    } catch (error) {
      if (debug) console.error(error)
      return {
        assigned_logical_devices_to_cid: [],
        inflicted_logical_devices: [],
      }
    }
  })

  ipcMain.handle('devices:assign', async (_, payload) => {
    if (!payload || typeof payload !== 'object') {
      throw new Error('Invalid device assignment payload')
    }
    const { logicalId, assigned } = payload
    validateDeviceAssignment(logicalId, assigned)
    if (debug)
      console.log(
        `[ipc] Assigning logical device: logicalId=${logicalId}, assigned=${assigned}...`,
      )
    try {
      const version = await getClientVersion()
      if (version.startsWith('4.')) {
        throw new Error('Device assignment not supported on client v4')
      }
      const results = await cliExecute([
        '--quiet',
        'devices',
        assigned ? '--assign' : '--unassign',
        logicalId.toString(),
      ])
      return { success: true, output: results }
    } catch (error) {
      if (debug) console.error(error)
      throw error
    }
  })

  ipcMain.handle('devices:set-default', async (_, payload) => {
    if (!payload || typeof payload !== 'object') {
      throw new Error('Invalid default device payload')
    }
    const { logicalId } = payload
    validateDeviceAssignment(logicalId)
    if (debug)
      console.log(
        `[ipc] Setting default logical device: logicalId=${logicalId}...`,
      )
    try {
      const version = await getClientVersion()
      if (version.startsWith('4.')) {
        throw new Error('Setting default device not supported on client v4')
      }
      const results = await cliExecute([
        '--quiet',
        'devices',
        '--set-default',
        logicalId.toString(),
      ])
      return { success: true, output: results }
    } catch (error) {
      if (debug) console.error(error)
      throw error
    }
  })
}
