import { storeToRefs } from 'pinia'
import { useServerStore } from 'src/stores/server'

/**
 * Composable for building migasfree commands and checking legacy versions
 * @returns {Object} { isLegacyClient, isLegacyServer, buildMigasfreeCommand }
 */
export function useCommand() {
  const serverStore = useServerStore()
  const { isLegacyClient, isLegacyServer } = storeToRefs(serverStore)

  /**
   * Builds the arguments for a migasfree command based on the version
   * @param {String} action - The action to perform (install, remove, sync)
   * @param {Array} packages - The list of packages (if applicable)
   * @returns {Object} { command, args }
   */
  const buildMigasfreeCommand = (action, packages = []) => {
    const cmd = {
      command: 'migasfree',
      args: [],
    }

    if (isLegacyClient.value) {
      const legacyArgs = {
        sync: ['--update'],
        install: packages.length
          ? ['--install', `--package=${packages[0]}`, ...packages.slice(1)]
          : [],
        remove: packages.length
          ? ['--remove', `--package=${packages[0]}`, ...packages.slice(1)]
          : [],
        'tags-communicate': [
          '--communicate',
          packages.length ? packages.join(' ') : '',
        ],
        'tags-set': ['--set', packages.length ? packages.join(' ') : ''],
      }

      if (!(action in legacyArgs)) {
        throw new Error(`Unsupported command action: ${action}`)
      }

      if (action.startsWith('tags-')) {
        cmd.command = 'migasfree-tags'
        cmd.args = legacyArgs[action]
      } else {
        cmd.args = legacyArgs[action]
      }
    } else {
      const modernActions = {
        sync: ['sync', '--json'],
        install: ['install', '--json'],
        remove: ['purge', '--json'],
        'tags-communicate': ['tags', '--communicate'],
        'tags-set': ['tags', '--set'],
      }

      const mapped = modernActions[action]
      if (Array.isArray(mapped)) {
        const actionArgs =
          action.startsWith('tags-') && packages.length === 0 ? [''] : packages
        cmd.args = [...mapped, ...actionArgs]
      } else {
        throw new Error(`Unsupported command action: ${action}`)
      }
    }

    return cmd
  }

  return {
    isLegacyClient,
    isLegacyServer,
    buildMigasfreeCommand,
  }
}
