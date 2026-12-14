import { ipcMain } from 'electron'
import {
  pythonExecute,
  cliExecute,
  parseJsonSafe,
  debug,
} from '../python-utils.js'
import { validateVersion } from '../ipc-validation.js'

const buildCodeV4 = () => {
  return `
import json
from migasfree_client.tags import MigasFreeTags

mft = MigasFreeTags()
response = mft._get_tags()
print(json.dumps({
  "assigned": response["selected"],
  "available": response["available"]
}, ensure_ascii=False))`
}

export default function registerTagsHandlers() {
  ipcMain.handle('tags:get', async (_, payload) => {
    const { version } = payload && typeof payload === 'object' ? payload : {}
    validateVersion(version)
    if (debug) console.log(`[ipc] Getting tags (${version})...`)

    try {
      if (version && version.startsWith('4.')) {
        const results = await pythonExecute(buildCodeV4())
        return parseJsonSafe(results) || { assigned: [], available: {} }
      }

      const results = await cliExecute(['--quiet', 'tags', '--get'])
      return parseJsonSafe(results) || { assigned: [], available: {} }
    } catch (error) {
      if (debug) console.error(error)
      return { assigned: [], available: {} }
    }
  })
}
