import { ref } from 'vue'
import { defineStore } from 'pinia'

import { gettext } from 'boot/gettext'

import { useAppsStore } from './apps.js'
import { useComputerStore } from './computer.js'
import { useEnvConfigStore } from './envConfig.js'
import { usePackagesStore } from './packages.js'
import { useUiStore } from './ui.js'

export const useExecutionsStore = defineStore('executions', () => {
  const appsStore = useAppsStore()
  const computerStore = useComputerStore()
  const envConfigStore = useEnvConfigStore()
  const packagesStore = usePackagesStore()
  const uiStore = useUiStore()

  const items = ref({})
  const lastId = ref('')
  const isRunningCommand = ref(false)
  const isLoaded = ref(false)
  const error = ref('')
  let currentCommandId = null

  const stripAnsi = (text) =>
    text.replace(
      // eslint-disable-next-line no-control-regex
      /\x1b\[[0-9;]*[a-zA-Z]|\x1b\[\?[0-9;]*[a-zA-Z]/g,
      '',
    )

  const colorizeJson = (obj) => {
    const jsonStr = JSON.stringify(obj, null, 2)
    if (!jsonStr) return String(obj)
    let result = ''
    let inString = false
    let currentWord = ''

    const flushWord = () => {
      if (!currentWord) return ''
      let style = '\x1b[37m' // white
      if (/^(true|false)$/.test(currentWord)) {
        style = '\x1b[1;33m' // bold yellow
      } else if (currentWord === 'null') {
        style = '\x1b[90m' // grey
      } else if (/^-?\d+(?:\.\d*)?$/.test(currentWord)) {
        style = '\x1b[35m' // magenta
      }
      const temp = style + currentWord + '\x1b[0m'
      currentWord = ''
      return temp
    }

    for (let i = 0; i < jsonStr.length; i++) {
      const char = jsonStr[i]
      if (char === '"') {
        if (inString) {
          inString = false
          let lookAhead = i + 1
          while (lookAhead < jsonStr.length && /\s/.test(jsonStr[lookAhead])) {
            lookAhead++
          }
          if (jsonStr[lookAhead] === ':') {
            result += '\x1b[1;36m"' + currentWord + '"\x1b[0m'
          } else {
            result += '\x1b[32m"' + currentWord + '"\x1b[0m'
          }
          currentWord = ''
        } else {
          result += flushWord()
          inString = true
        }
      } else if (inString) {
        currentWord += char
      } else if (/[{}[\],:]/.test(char)) {
        result += flushWord()
        result += '\x1b[90m' + char + '\x1b[0m'
      } else if (/\s/.test(char)) {
        result += flushWord()
        result += char
      } else {
        currentWord += char
      }
    }
    result += flushWord()
    return result
  }

  const getFriendlyDetails = (commandStr) => {
    if (!commandStr) return null
    const cmdLower = commandStr.toLowerCase().trim()
    const parts = cmdLower.split(/\s+/)
    const bin = parts[0] || ''
    const arg1 = parts[1] || ''

    const isRawCommand =
      bin === 'migasfree' ||
      bin === '/usr/bin/migasfree' ||
      bin === 'migasfree-tags' ||
      bin === '/usr/bin/migasfree-tags' ||
      parts.some((p) =>
        [
          '--json',
          '--update',
          '--install',
          '--remove',
          '--communicate',
          '--set',
        ].includes(p),
      )

    if (!isRawCommand) {
      return null
    }

    if (arg1 === 'sync' || parts.includes('--update')) {
      return {
        command: gettext.$gettext('Synchronization'),
        icon: 'mdi-sync',
      }
    }

    if (arg1 === 'install' || parts.includes('--install')) {
      return {
        command: gettext.$gettext('Install'),
        icon: 'mdi-download',
      }
    }

    if (arg1 === 'purge' || parts.includes('--remove')) {
      return {
        command: gettext.$gettext('Uninstall'),
        icon: 'mdi-delete',
      }
    }

    if (
      arg1 === 'tags' ||
      bin === 'migasfree-tags' ||
      bin === '/usr/bin/migasfree-tags'
    ) {
      if (parts.includes('--communicate')) {
        return {
          command: gettext.$gettext('Communicate Tags'),
          icon: 'mdi-comment-processing',
        }
      }
      if (parts.includes('--set')) {
        return {
          command: gettext.$gettext('Set Tags'),
          icon: 'mdi-cog-transfer',
        }
      }
      return {
        command: gettext.$gettext('Tags'),
        icon: 'mdi-tag',
      }
    }

    return null
  }

  const getExecutions = async () => {
    try {
      const data = await window.electronAPI.executions.read()
      setExecutionsLog(data)
      isLoaded.value = true

      const activeTasks = await window.electronAPI.getActiveTasks()
      if (activeTasks && activeTasks.length > 0) {
        const activeTask = activeTasks[0]
        console.log(
          '[executions store] Found active task in Main Process, re-attaching:',
          activeTask,
        )

        const rawCommandStr =
          activeTask.command + ' ' + activeTask.args.join(' ')
        const friendly = getFriendlyDetails(rawCommandStr)
        const friendlyText = friendly ? friendly.command : rawCommandStr
        const friendlyIcon = friendly ? friendly.icon : 'mdi-console'

        // If the task was not yet added to local executions items.value, add it
        if (!items.value[activeTask.id]) {
          items.value[activeTask.id] = {
            command: friendlyText,
            icon: friendlyIcon,
            text: '',
            error: '',
          }
        } else {
          // Clear text/error before re-attaching, as we'll get the full buffer re-streamed
          items.value[activeTask.id].text = ''
          items.value[activeTask.id].error = ''
          items.value[activeTask.id].command = friendlyText
          items.value[activeTask.id].icon = friendlyIcon
        }
        lastId.value = activeTask.id

        // Call run with existingTaskId to re-attach listeners and fetch logs
        run(
          {
            cmd: { command: activeTask.command, args: activeTask.args },
            text: friendlyText,
            icon: friendlyIcon,
          },
          activeTask.id,
        )
      }
    } catch (error) {
      uiStore.notifyError(error)
    }
  }

  const setExecutions = async () => {
    try {
      // Convert Vue reactive proxy to plain object for IPC serialization
      const plainData = JSON.parse(JSON.stringify(items.value))
      await window.electronAPI.executions.write(plainData)
    } catch (error) {
      uiStore.notifyError(error)
    }
  }

  const doAfterSync = async () => {
    uiStore.notifyInfo(gettext.$gettext('Synchronization finished'))

    await computerStore.computerId()
    await Promise.all([
      computerStore.computerData(),
      packagesStore.setAvailablePackages(),
      packagesStore.setInventory(),
    ])
  }

  const isSyncCommand = (command, args = []) => {
    const bin = (command || '').toLowerCase()
    const isMigasfreeBin =
      bin === 'migasfree' ||
      bin === '/usr/bin/migasfree' ||
      bin.endsWith('\\migasfree.exe') ||
      bin.endsWith('\\migasfree.cmd')
    return (
      isMigasfreeBin &&
      Array.isArray(args) &&
      (args[0] === 'sync' || args.includes('--update'))
    )
  }

  const processOutputLine = (rawLine, executionKey) => {
    const line = rawLine.replace(/\r$/, '')
    if (!line.trim()) return

    try {
      if (line.startsWith('{') && line.endsWith('}')) {
        const obj = JSON.parse(line)
        if (obj && typeof obj === 'object') {
          if (obj.type === 'log') {
            let msg = typeof obj.message === 'string' ? obj.message : ''
            const lowerMsg = msg.toLowerCase()
            if (
              lowerMsg.includes('error') ||
              lowerMsg.includes('failed') ||
              lowerMsg.includes('falló')
            ) {
              msg = `\x1b[1;31m${msg}\x1b[0m`
            } else if (
              lowerMsg.includes('warn') ||
              lowerMsg.includes('advertencia')
            ) {
              msg = `\x1b[33m${msg}\x1b[0m`
            }
            appendExecutionText(msg + '\n', executionKey)
          } else if (obj.type === 'progress') {
            if (items.value[executionKey]) {
              if (obj.percent !== undefined) {
                items.value[executionKey].percent = obj.percent
              }
              if (obj.stage) {
                items.value[executionKey].stage = obj.stage
              }
            }
            if (obj.message) {
              const lineDivider = `\n\x1b[90m⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯\x1b[0m\n`
              appendExecutionText(
                `${lineDivider}\x1b[1;34m➔\x1b[0m \x1b[1m${obj.message}\x1b[0m\n\n`,
                executionKey,
              )
            }
          } else if (obj.type === 'traits') {
            const label = gettext.$gettext('Detected hardware/system traits:')
            const title = `\x1b[1;36m➔ [Traits] ${label}\x1b[0m\n`
            const formatted =
              obj.data !== undefined ? colorizeJson(obj.data) : ''
            appendExecutionText(`${title}${formatted}\n`, executionKey)
          } else if (obj.type === 'status') {
            const msg = typeof obj.message === 'string' ? obj.message : ''
            if (obj.stage === 'ok') {
              appendExecutionText(
                `\x1b[1;32m✓ [OK] ${msg}\x1b[0m\n`,
                executionKey,
              )
            } else if (obj.stage === 'failed') {
              appendExecutionText(
                `\x1b[1;31m✗ [ERROR] ${msg}\x1b[0m\n`,
                executionKey,
              )
            } else {
              appendExecutionText(`${msg}\n`, executionKey)
            }
          } else {
            appendExecutionText(
              (obj.message || JSON.stringify(obj)) + '\n',
              executionKey,
            )
          }
          return
        }
      }
    } catch {
      // fallback to raw text
    }

    appendExecutionText(line + '\n', executionKey)
  }

  const run = ({ cmd, text, icon }, existingTaskId = null) => {
    if (isRunningCommand.value && !existingTaskId) {
      uiStore.notifyInfo(
        gettext.$gettext('Please wait, other process is running!!!'),
      )
      return
    }

    try {
      resetExecutionError()
      startedCmd()

      // Generate unique command ID
      const commandId = existingTaskId || Date.now().toString()
      currentCommandId = commandId

      let command, args, input, env

      if (typeof cmd === 'string') {
        const parts = cmd.trim().split(/\s+/)
        command = parts[0]
        args = parts.slice(1)
      } else {
        command = cmd.command
        args = cmd.args || []
        input = cmd.input
        env = cmd.env
      }

      const executionKey =
        existingTaskId || addExecution({ command: text, icon })

      let stdoutBuffer = ''

      // Clear previous IPC listeners for this command ID to avoid duplicate output
      if (window.electronAPI && window.electronAPI.clearCommandListeners) {
        window.electronAPI.clearCommandListeners(commandId)
      }

      // Set up listeners BEFORE spawning to avoid race condition
      window.electronAPI.onCommandStdout(commandId, (data) => {
        stdoutBuffer += data
        const lines = stdoutBuffer.split('\n')
        stdoutBuffer = lines.pop()

        for (const rawLine of lines) {
          processOutputLine(rawLine, executionKey)
        }
      })

      window.electronAPI.onCommandStderr(commandId, (data) => {
        appendExecutionError(data, executionKey)
        appendExecutionText(data, executionKey)
      })

      window.electronAPI.onCommandExit(commandId, async (code) => {
        try {
          if (stdoutBuffer) {
            processOutputLine(stdoutBuffer, executionKey)
            stdoutBuffer = ''
          }

          // Capture minimized state BEFORE any potential window.show() calls
          const minimized = await window.electronAPI.isMinimized()

          if (code !== 0) {
            const message = `Error: ${code} ${typeof cmd === 'string' ? cmd : JSON.stringify(cmd)}`
            uiStore.notifyError(message)
            appendExecutionError(message, executionKey)
            await window.electronAPI.show()
          } else {
            if (error.value !== '') {
              uiStore.notifyError(stripAnsi(error.value))
            }
            await packagesStore.setInstalledPackages(appsStore.getAppsPackages)
          }

          await setExecutions()

          if (isSyncCommand(command, args)) {
            if (minimized) {
              await window.electronAPI.close()
            }

            await doAfterSync()
          }
        } finally {
          resetExecutionError()
          finishedCmd()
          window.electronAPI.removeCommandListeners(commandId)
          currentCommandId = null
        }
      })

      // Spawn command via IPC (after listeners are set up)
      window.electronAPI.spawnCommand(commandId, command, args, input, env)
    } catch (err) {
      // Ensure cleanup on any error during setup
      console.error('Error starting command:', err)
      uiStore.notifyError(err)
      resetExecutionError()
      finishedCmd()
      currentCommandId = null
    }
  }

  const setExecutionsLog = (value) => {
    const normalized =
      value && typeof value === 'object' && !Array.isArray(value) ? value : {}

    for (const key of Object.keys(normalized)) {
      const item = normalized[key]
      if (item && item.command) {
        const friendly = getFriendlyDetails(item.command)
        if (friendly) {
          item.command = friendly.command
          if (!item.icon || item.icon === 'mdi-console') {
            item.icon = friendly.icon
          }
        }
      }
    }

    items.value = normalized
    const keys = Object.keys(normalized)
    lastId.value = keys.length ? keys[keys.length - 1] : ''
  }

  const startedCmd = () => {
    isRunningCommand.value = true
    window.electronAPI.setCanExit(false)
  }

  const finishedCmd = () => {
    isRunningCommand.value = false
    window.electronAPI.setCanExit(true)
  }

  const addExecution = ({ command, icon }) => {
    const id = new Date().toISOString()
    lastId.value = id
    items.value[id] = {
      command,
      icon,
      text: '',
      error: '',
      percent: 0,
      stage: '',
    }

    const limit =
      envConfigStore.executionsLimit > 0 ? envConfigStore.executionsLimit : 5
    while (Object.keys(items.value).length > limit)
      delete items.value[Reflect.ownKeys(items.value)[0]]

    return id
  }

  const appendExecutionText = (text, key = lastId.value) => {
    if (items.value[key]) {
      items.value[key]['text'] += text
    }
  }

  const appendExecutionError = (text, key = lastId.value) => {
    error.value += text
    if (items.value[key]) {
      items.value[key]['error'] += text
    }
  }

  const resetExecutionError = () => {
    error.value = ''
  }

  const cancelCurrentCommand = async () => {
    if (currentCommandId && isRunningCommand.value) {
      if (items.value[lastId.value]) {
        const currentStage = (
          items.value[lastId.value].stage || ''
        ).toLowerCase()
        if (
          [
            'update',
            'install',
            'uninstall',
            'actualizar',
            'instalar',
            'desinstalar',
          ].includes(currentStage)
        ) {
          console.warn(
            '[executions store] Cancel blocked: cannot stop tasks during package operations',
          )
          return
        }
      }
      window.electronAPI.killCommand(currentCommandId)
      if (items.value[lastId.value]) {
        items.value[lastId.value].cancelled = true
      }
      appendExecutionText('\n[Command cancelled by user]\n')
      uiStore.notifyInfo(gettext.$gettext('Command cancelled'))
      await setExecutions()
      resetExecutionError()
      finishedCmd()
      window.electronAPI.removeCommandListeners(currentCommandId)
      currentCommandId = null
    }
  }

  return {
    items,
    lastId,
    isRunningCommand,
    error,
    stripAnsi,
    getExecutions,
    run,
    cancelCurrentCommand,
  }
})
