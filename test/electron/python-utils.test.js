import fs from 'fs'
import path from 'path'
import { describe, it, expect, afterEach, vi } from 'vitest'
import { getScriptsPath } from '../../src-electron/python-utils.js'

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
