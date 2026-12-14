import { describe, it, expect, beforeEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { useExecutionsStore } from 'src/stores/executions'
import { useEnvConfigStore } from 'src/stores/envConfig'
import { usePackagesStore } from 'src/stores/packages'

vi.mock('quasar', () => ({
  useQuasar: () => ({
    dark: { isActive: false },
    notify: vi.fn(),
  }),
}))

vi.mock('boot/axios', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
  },
}))

vi.mock('boot/gettext', () => ({
  gettext: {
    $gettext: (key) => key,
  },
}))

vi.mock('src/stores/apps', () => ({
  useAppsStore: () => ({
    getAppsPackages: ['firefox'],
  }),
}))

vi.mock('src/stores/computer', () => {
  const store = {
    cid: 0,
    get isRegistered() {
      return !!this.cid && this.cid !== '0'
    },
    computerId: vi.fn(),
    computerData: vi.fn(),
    computerNetwork: vi.fn(),
    computerLabel: vi.fn(),
    computerAttribute: vi.fn(),
    registerComputer: vi.fn(),
  }
  return { useComputerStore: () => store }
})

vi.mock('src/stores/packages', () => {
  const store = {
    get availableSet() {
      return new Set()
    },
    get installedSet() {
      return new Set()
    },
    setAvailablePackages: vi.fn(),
    setInventory: vi.fn(),
    setInstalledPackages: vi.fn(),
  }
  return { usePackagesStore: () => store }
})

vi.mock('src/stores/ui', () => ({
  useUiStore: () => ({
    notifyError: vi.fn(),
    notifyInfo: vi.fn(),
  }),
}))

describe('Executions Store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()

    // Setup default env config
    const envStore = useEnvConfigStore()
    envStore.executionsLimit = 2
    envStore.internalApi = 'http://test-api'
  })

  it('runs a command successfully', async () => {
    const store = useExecutionsStore()
    const commandId = '123456789'
    vi.spyOn(Date, 'now').mockReturnValue(Number(commandId))

    // Mock IPC spawn
    window.electronAPI.spawnCommand.mockImplementation(() => {})

    // Mock listener setup to capture callbacks
    let removeListenersCalled = false
    let exitCallback = null
    let stdoutCallback = null

    window.electronAPI.onCommandExit.mockImplementation((id, cb) => {
      if (id === commandId) exitCallback = cb
      return () => {}
    })
    window.electronAPI.onCommandStdout.mockImplementation((id, cb) => {
      if (id === commandId) stdoutCallback = cb
      return () => {}
    })

    window.electronAPI.removeCommandListeners.mockImplementation((id) => {
      if (id === commandId) removeListenersCalled = true
    })

    // Execute run
    store.run({ cmd: 'ls -la', text: 'List files', icon: 'list' })

    expect(store.isRunningCommand).toBe(true)
    expect(window.electronAPI.spawnCommand).toHaveBeenCalledWith(
      commandId,
      'ls',
      ['-la'],
      undefined,
      undefined,
    )
    expect(store.items[store.lastId].command).toBe('List files')

    // Simulate stdout
    stdoutCallback('file.txt\n')
    expect(store.items[store.lastId].text).toContain('file.txt')

    // Simulate exit (success)
    await exitCallback(0)

    expect(store.isRunningCommand).toBe(false)
    expect(removeListenersCalled).toBe(true)
    expect(window.electronAPI.setCanExit).toHaveBeenCalledWith(true)
  })

  it('handles command failure', async () => {
    const store = useExecutionsStore()
    const commandId = 'error-cmd'
    vi.spyOn(Date, 'now').mockReturnValue(Number(commandId))

    let exitCallback = null
    window.electronAPI.onCommandExit.mockImplementation((id, cb) => {
      exitCallback = cb
      return () => {}
    })

    store.run({ cmd: 'fail', text: 'Fail command', icon: 'error' })

    // Simulate exit with error code
    await exitCallback(1)

    expect(window.electronAPI.show).toHaveBeenCalled()
    expect(store.items[store.lastId].error).toContain('Error: 1 fail')
  })

  it('cancels running command', async () => {
    const store = useExecutionsStore()
    const commandId = '12345' // numeric string
    vi.spyOn(Date, 'now').mockReturnValue(Number(commandId))

    store.run({ cmd: 'long-process', text: 'Long process', icon: 'timer' })

    expect(store.isRunningCommand).toBe(true)

    await store.cancelCurrentCommand()

    expect(window.electronAPI.killCommand).toHaveBeenCalledWith(commandId)
    expect(store.items[store.lastId].text).toContain(
      '[Command cancelled by user]',
    )
    expect(store.items[store.lastId].cancelled).toBe(true)
    expect(window.electronAPI.executions.write).toHaveBeenCalled()
    expect(store.isRunningCommand).toBe(false)
  })

  it('limits number of executions in history', async () => {
    const store = useExecutionsStore()
    const envStore = useEnvConfigStore()
    envStore.executionsLimit = 2

    // Helper to run a command to completion
    const runCommand = async (time) => {
      vi.setSystemTime(new Date(time))

      let exitCallback = null
      window.electronAPI.onCommandExit.mockImplementation((_, cb) => {
        exitCallback = cb
        return () => {}
      })

      store.run({ cmd: `cmd-${time}`, text: `Command ${time}`, icon: '' })
      await exitCallback(0)
    }

    vi.useFakeTimers()
    await runCommand('2026-03-09T10:00:00.000Z')
    await runCommand('2026-03-09T11:00:00.000Z')
    await runCommand('2026-03-09T12:00:00.000Z')

    // Should only have 2 items (limit is 2)
    const keys = Object.keys(store.items)
    expect(keys.length).toBe(2)

    expect(keys).not.toContain('2026-03-09T10:00:00.000Z')
    expect(keys).toContain('2026-03-09T11:00:00.000Z')
    expect(keys).toContain('2026-03-09T12:00:00.000Z')
    vi.useRealTimers()
  })

  describe('Executions persistence', () => {
    it('getExecutions() reads data from electronAPI', async () => {
      const mockData = {
        '2026-01-18 12:00:00': {
          command: 'Test command',
          icon: 'mdi-test',
          text: 'output',
          error: '',
        },
      }
      window.electronAPI.executions.read.mockResolvedValue(mockData)

      const store = useExecutionsStore()
      await store.getExecutions()

      expect(window.electronAPI.executions.read).toHaveBeenCalled()
      expect(store.items).toEqual(mockData)
    })

    it('setExecutions() serializes data correctly for IPC (regression test)', async () => {
      // This test verifies that Vue reactive proxies are serialized
      // to plain objects before being sent via IPC.
      // Bug: "An object could not be cloned" when passing Vue proxy to IPC
      window.electronAPI.executions.write.mockResolvedValue(true)

      const store = useExecutionsStore()

      // Simulate adding an execution (creates reactive data)
      const commandId = '987654321'
      vi.spyOn(Date, 'now').mockReturnValue(Number(commandId))

      let exitCallback = null
      window.electronAPI.onCommandExit.mockImplementation((id, cb) => {
        exitCallback = cb
        return () => {}
      })

      store.run({ cmd: 'test', text: 'Test', icon: 'icon' })

      // Complete the command to trigger setExecutions
      await exitCallback(0)

      // Verify write was called with a plain object (not a Vue proxy)
      expect(window.electronAPI.executions.write).toHaveBeenCalled()
      const writtenData = window.electronAPI.executions.write.mock.calls[0][0]

      // The data should be a plain object that can be JSON serialized
      expect(() => JSON.stringify(writtenData)).not.toThrow()
      expect(typeof writtenData).toBe('object')
    })

    it('getExecutions() handles errors gracefully', async () => {
      window.electronAPI.executions.read.mockRejectedValue(
        new Error('Read failed'),
      )

      const store = useExecutionsStore()
      // Should not throw
      await expect(store.getExecutions()).resolves.not.toThrow()
    })

    it('setExecutions() handles write errors gracefully', async () => {
      window.electronAPI.executions.write.mockRejectedValue(
        new Error('Write failed'),
      )

      const store = useExecutionsStore()
      const commandId = '111222333'
      vi.spyOn(Date, 'now').mockReturnValue(Number(commandId))

      let exitCallback = null
      window.electronAPI.onCommandExit.mockImplementation((id, cb) => {
        exitCallback = cb
        return () => {}
      })

      store.run({ cmd: 'test', text: 'Test', icon: 'icon' })

      // Complete the command - should not throw even if write fails
      await expect(exitCallback(0)).resolves.not.toThrow()
    })
  })

  describe('Command formats', () => {
    it('runs command with object format (command, args, input, env)', async () => {
      const store = useExecutionsStore()
      const commandId = '555666777'
      vi.spyOn(Date, 'now').mockReturnValue(Number(commandId))

      window.electronAPI.spawnCommand.mockImplementation(() => {})

      let exitCallback = null
      window.electronAPI.onCommandExit.mockImplementation((id, cb) => {
        exitCallback = cb
        return () => {}
      })

      const cmd = {
        command: 'migasfree',
        args: ['sync'],
        input: 'some-input',
        env: { MY_VAR: 'value' },
      }

      store.run({ cmd, text: 'Sync', icon: 'mdi-sync' })

      expect(window.electronAPI.spawnCommand).toHaveBeenCalledWith(
        commandId,
        'migasfree',
        ['sync'],
        'some-input',
        { MY_VAR: 'value' },
      )

      await exitCallback(0)
    })

    it('triggers doAfterSync for sync commands', async () => {
      const store = useExecutionsStore()
      const commandId = '888999000'
      vi.spyOn(Date, 'now').mockReturnValue(Number(commandId))

      let exitCallback = null
      window.electronAPI.onCommandExit.mockImplementation((id, cb) => {
        exitCallback = cb
        return () => {}
      })

      // Run a sync command
      store.run({
        cmd: { command: 'migasfree', args: ['sync'] },
        text: 'Synchronization',
        icon: 'mdi-sync',
      })

      window.electronAPI.isMinimized.mockResolvedValue(false)

      // Complete the command - doAfterSync should be called
      await exitCallback(0)

      // After sync, isMinimized was checked (part of doAfterSync flow)
      expect(window.electronAPI.isMinimized).toHaveBeenCalled()
    })

    it('prevents running multiple commands simultaneously', () => {
      const store = useExecutionsStore()

      // Mock to capture callbacks but not complete
      window.electronAPI.onCommandExit.mockImplementation(() => () => {})

      // Start first command
      store.run({ cmd: 'first', text: 'First', icon: '' })
      expect(store.isRunningCommand).toBe(true)

      // Try to start second command
      store.run({ cmd: 'second', text: 'Second', icon: '' })

      // Should still only have one command in progress
      // spawnCommand called only once (for first command)
      expect(window.electronAPI.spawnCommand).toHaveBeenCalledTimes(1)
    })
  })

  describe('stripAnsi utility', () => {
    it('strips basic ANSI color codes', () => {
      const store = useExecutionsStore()
      const input = '\x1b[32mOK\x1b[0m Package installed'
      expect(store.stripAnsi(input)).toBe('OK Package installed')
    })

    it('strips multiple and complex ANSI sequences', () => {
      const store = useExecutionsStore()
      const input =
        '\x1b[1;91mERROR\x1b[0m: \x1b[93mwarning\x1b[0m in \x1b[4;94mfile.txt\x1b[0m'
      expect(store.stripAnsi(input)).toBe('ERROR: warning in file.txt')
    })

    it('strips cursor visibility sequences', () => {
      const store = useExecutionsStore()
      const input = '\x1b[?25lhidden text\x1b[?25h'
      expect(store.stripAnsi(input)).toBe('hidden text')
    })

    it('returns plain text unchanged', () => {
      const store = useExecutionsStore()
      const input = 'plain text without any codes'
      expect(store.stripAnsi(input)).toBe(input)
    })
  })

  describe('Error handling in stderr', () => {
    it('captures stderr output as error', async () => {
      const store = useExecutionsStore()
      const commandId = '123123123'
      vi.spyOn(Date, 'now').mockReturnValue(Number(commandId))

      let stderrCallback = null
      let exitCallback = null

      window.electronAPI.onCommandStderr.mockImplementation((id, cb) => {
        stderrCallback = cb
        return () => {}
      })
      window.electronAPI.onCommandExit.mockImplementation((id, cb) => {
        exitCallback = cb
        return () => {}
      })

      store.run({ cmd: 'failing-cmd', text: 'Failing', icon: '' })

      // Simulate stderr output
      stderrCallback('Error: Something went wrong')

      // Check that error was captured
      expect(store.error).toContain('Error: Something went wrong')

      await exitCallback(0)
    })
  })

  describe('Re-attaching to active tasks', () => {
    it('re-attaches to a running task from Main Process on getExecutions()', async () => {
      const store = useExecutionsStore()

      const activeTask = {
        id: '999999',
        command: 'migasfree',
        args: ['sync'],
        status: 'running',
        stdout: 'sync start...\n',
        stderr: '',
        startTime: Date.now(),
      }

      window.electronAPI.executions.read.mockResolvedValue({})
      window.electronAPI.getActiveTasks.mockResolvedValue([activeTask])
      window.electronAPI.spawnCommand.mockImplementation(() => {})

      let exitCallback = null
      let stdoutCallback = null

      window.electronAPI.onCommandExit.mockImplementation((id, cb) => {
        if (id === activeTask.id) exitCallback = cb
        return () => {}
      })
      window.electronAPI.onCommandStdout.mockImplementation((id, cb) => {
        if (id === activeTask.id) stdoutCallback = cb
        return () => {}
      })

      // Trigger initialization / getExecutions
      await store.getExecutions()

      expect(window.electronAPI.getActiveTasks).toHaveBeenCalled()
      expect(store.isRunningCommand).toBe(true)
      expect(store.items[activeTask.id]).toBeDefined()
      expect(store.items[activeTask.id].command).toBe('Synchronization')
      expect(store.items[activeTask.id].icon).toBe('mdi-sync')

      // Simulate new stdout while attached
      stdoutCallback('syncing packages...\n')
      expect(store.items[activeTask.id].text).toContain('syncing packages...')

      // Complete command
      await exitCallback(0)
      expect(store.isRunningCommand).toBe(false)
    })

    it('updates lastId when re-attaching an active task already in persisted history', async () => {
      const store = useExecutionsStore()
      const taskId = 'task-persisted-123'

      window.electronAPI.executions.read.mockResolvedValue({
        [taskId]: {
          command: 'migasfree sync',
          icon: 'mdi-sync',
          text: 'Earlier line\n',
        },
        'task-newer-456': {
          command: 'migasfree info',
          icon: 'mdi-information',
          text: '',
        },
      })
      let stdoutCb = null
      window.electronAPI.onCommandStdout.mockImplementation((id, cb) => {
        if (id === taskId) stdoutCb = cb
        return () => {}
      })
      window.electronAPI.getActiveTasks.mockResolvedValue([
        {
          id: taskId,
          command: 'migasfree',
          args: ['sync'],
          status: 'running',
          stdout: '',
          stderr: '',
        },
      ])

      await store.getExecutions()
      stdoutCb('{"type":"progress","percent":75}\n')

      expect(store.lastId).toBe(taskId)
      expect(store.isRunningCommand).toBe(true)
      expect(store.items[taskId].percent).toBe(75)
    })
  })

  describe('Blocker 7 & OE-5 regressions', () => {
    it('resets sticky error across runs and calls setInstalledPackages on success after prior failure', async () => {
      const store = useExecutionsStore()
      const packagesStore = usePackagesStore()

      let stderrCb = null
      let exitCb = null
      window.electronAPI.onCommandStderr.mockImplementation((id, cb) => {
        stderrCb = cb
        return () => {}
      })
      window.electronAPI.onCommandExit.mockImplementation((id, cb) => {
        exitCb = cb
        return () => {}
      })

      // First command fails with stderr
      vi.spyOn(Date, 'now').mockReturnValue(1001)
      store.run({
        cmd: { command: 'migasfree', args: ['install', 'bad-pkg'] },
        text: 'Install',
        icon: 'mdi-download',
      })
      stderrCb('Failure in stderr\n')
      expect(store.error).toContain('Failure in stderr')
      await exitCb(1)

      // Error is cleared after command finishes and not sticky for next run
      expect(store.error).toBe('')

      // Second command succeeds
      vi.spyOn(Date, 'now').mockReturnValue(1002)
      store.run({
        cmd: { command: 'migasfree', args: ['install', 'good-pkg'] },
        text: 'Install',
        icon: 'mdi-download',
      })
      await exitCb(0)

      expect(packagesStore.setInstalledPackages).toHaveBeenCalledTimes(1)
    })

    it('does not treat package names containing sync (e.g. rsync) as a sync command', async () => {
      const store = useExecutionsStore()
      const packagesStore = usePackagesStore()
      vi.spyOn(Date, 'now').mockReturnValue(2002)

      let exitCb = null
      window.electronAPI.onCommandExit.mockImplementation((id, cb) => {
        exitCb = cb
        return () => {}
      })

      store.run({
        cmd: { command: 'migasfree', args: ['install', '--json', 'rsync'] },
        text: 'Install',
        icon: 'mdi-download',
      })

      await exitCb(0)

      expect(packagesStore.setInstalledPackages).toHaveBeenCalledTimes(1)
      expect(packagesStore.setAvailablePackages).not.toHaveBeenCalled()
    })

    it('getExecutions parses migasfree install rsync as Install and tolerates null storage', async () => {
      const store = useExecutionsStore()

      window.electronAPI.executions.read.mockResolvedValue(null)
      window.electronAPI.getActiveTasks.mockResolvedValue([
        {
          id: 'install-rsync-1',
          command: 'migasfree',
          args: ['--install', '--package=rsync'],
          status: 'running',
          stdout: '',
          stderr: '',
        },
      ])
      window.electronAPI.onCommandExit.mockImplementation(() => () => {})

      await store.getExecutions()

      expect(store.lastId).toBe('install-rsync-1')
      expect(store.items['install-rsync-1'].command).toBe('Install')
    })

    it('flushes buffered NDJSON lines on exit and releases running lock in finally even if callback fails', async () => {
      const store = useExecutionsStore()
      const packagesStore = usePackagesStore()
      const commandId = '3003'
      vi.spyOn(Date, 'now').mockReturnValue(Number(commandId))

      let stdoutCb = null
      let exitCb = null
      window.electronAPI.onCommandStdout.mockImplementation((id, cb) => {
        stdoutCb = cb
        return () => {}
      })
      window.electronAPI.onCommandExit.mockImplementation((id, cb) => {
        exitCb = cb
        return () => {}
      })
      packagesStore.setInstalledPackages.mockRejectedValueOnce(
        new Error('refresh boom'),
      )

      store.run({
        cmd: { command: 'migasfree', args: ['install', '--json', 'htop'] },
        text: 'Install',
        icon: 'mdi-download',
      })

      // Send partial buffered line without trailing newline
      stdoutCb(
        '{"type":"log","message":"Installing htop"}\n{"type":"progress","percent":99}',
      )

      await expect(exitCb(0)).rejects.toThrow('refresh boom')

      expect(store.items[store.lastId].text).toContain('Installing htop')
      expect(store.items[store.lastId].percent).toBe(99)
      expect(store.isRunningCommand).toBe(false)
      expect(window.electronAPI.removeCommandListeners).toHaveBeenCalledWith(
        commandId,
      )
    })
  })
})
