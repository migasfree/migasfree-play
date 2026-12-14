import fs from 'fs'
import path from 'path'
import { describe, it, expect, afterEach, vi } from 'vitest'
import {
  getScriptsPath,
  quoteCmdArg,
  killProcessTree,
  DEFAULT_CLI_TIMEOUT_MS,
  getClientVersion,
  clearVersionCache,
  parseJsonSafe,
} from '../../src-electron/python-utils.js'

describe('getScriptsPath()', () => {
  const originalResourcesPath = process.resourcesPath
  const originalDefaultApp = process.defaultApp

  afterEach(() => {
    vi.restoreAllMocks()
    Object.defineProperty(process, 'resourcesPath', {
      value: originalResourcesPath,
      configurable: true,
      writable: true,
    })
    Object.defineProperty(process, 'defaultApp', {
      value: originalDefaultApp,
      configurable: true,
      writable: true,
    })
  })

  it('returns development scripts path when not packaged', () => {
    Object.defineProperty(process, 'resourcesPath', {
      value: undefined,
      configurable: true,
      writable: true,
    })

    expect(getScriptsPath()).toBe(
      path.join(process.cwd(), 'src-electron', 'resources', 'scripts'),
    )
  })

  it('returns packaged resources/app/scripts path even when NODE_ENV is unset', () => {
    const fakeResources = '/opt/migasfree-play/resources'
    Object.defineProperty(process, 'resourcesPath', {
      value: fakeResources,
      configurable: true,
      writable: true,
    })
    Object.defineProperty(process, 'defaultApp', {
      value: undefined,
      configurable: true,
      writable: true,
    })

    vi.spyOn(fs, 'existsSync').mockImplementation(
      (p) => p === path.join(fakeResources, 'app', 'scripts'),
    )

    expect(getScriptsPath()).toBe(path.join(fakeResources, 'app', 'scripts'))
  })
})

describe('quoteCmdArg()', () => {
  it('preserves outer double quotes and escapes internal JSON quotes and trailing backslashes', () => {
    expect(quoteCmdArg('["firefox","vlc"]')).toBe('"[\\"firefox\\",\\"vlc\\"]"')
    expect(quoteCmdArg('C:\\Program Files\\')).toBe('"C:\\Program Files\\\\"')
  })

  it('rejects control characters (CR, LF, NUL)', () => {
    expect(() => quoteCmdArg('pkg\nwhoami')).toThrow()
    expect(() => quoteCmdArg('pkg\rwhoami')).toThrow()
    expect(() => quoteCmdArg('pkg\0whoami')).toThrow()
  })
})

describe('killProcessTree()', () => {
  it('signals the negative process group on POSIX and falls back to subprocess.kill', () => {
    const killFn = vi.fn()
    const subprocess = { pid: 4321, kill: vi.fn() }

    killProcessTree(subprocess, 'SIGTERM', { platform: 'linux', killFn })
    expect(killFn).toHaveBeenCalledWith(-4321, 'SIGTERM')
    expect(subprocess.kill).not.toHaveBeenCalled()

    const failingKill = vi.fn(() => {
      throw new Error('ESRCH')
    })
    killProcessTree(subprocess, 'SIGKILL', {
      platform: 'linux',
      killFn: failingKill,
    })
    expect(subprocess.kill).toHaveBeenCalledWith('SIGKILL')
  })

  it('uses taskkill /PID /T /F on Windows', () => {
    const execFileFn = vi.fn()
    const subprocess = { pid: 9876, kill: vi.fn() }

    killProcessTree(subprocess, 'SIGTERM', { platform: 'win32', execFileFn })
    expect(execFileFn).toHaveBeenCalledWith(
      'taskkill',
      ['/PID', '9876', '/T', '/F'],
      expect.any(Function),
    )
    expect(subprocess.kill).not.toHaveBeenCalled()
  })
})

describe('CLI timeout & cache resilience', () => {
  it('defines a positive default CLI timeout', () => {
    expect(DEFAULT_CLI_TIMEOUT_MS).toBeGreaterThan(0)
    expect(DEFAULT_CLI_TIMEOUT_MS).toBeLessThanOrEqual(120000)
  })

  it('exposes clearVersionCache for resetting version memoization', () => {
    expect(typeof clearVersionCache).toBe('function')
    expect(typeof getClientVersion).toBe('function')
    clearVersionCache()
  })
})

describe('parseJsonSafe()', () => {
  it('extracts JSON objects and arrays even with leading log lines', () => {
    expect(parseJsonSafe('WARNING: deprecated\n{"ok": true}')).toEqual({
      ok: true,
    })
    expect(parseJsonSafe('noise\n["a", "b"]\ntrailer')).toEqual(['a', 'b'])
  })

  it('throws when no JSON structure is present', () => {
    expect(() => parseJsonSafe('plain text')).toThrow()
  })
})
