import { describe, it, expect, beforeEach, vi } from 'vitest'

const { exposedApiRef, ipcRendererMock } = vi.hoisted(() => ({
  exposedApiRef: { current: null },
  ipcRendererMock: {
    invoke: vi.fn(),
    send: vi.fn(),
    on: vi.fn().mockReturnThis(),
    removeListener: vi.fn(),
    removeAllListeners: vi.fn(),
  },
}))

vi.mock('electron', () => ({
  contextBridge: {
    exposeInMainWorld: vi.fn((name, api) => {
      if (name === 'electronAPI') exposedApiRef.current = api
    }),
  },
  ipcRenderer: ipcRendererMock,
}))

describe('electron-preload IPC contract', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    vi.resetModules()
    exposedApiRef.current = null
    await import('../../src-electron/electron-preload.js')
  })

  it('onUpdateAvailable returns an unsubscribe function that removes its listener', () => {
    const callback = vi.fn()
    const unsubscribe = exposedApiRef.current.onUpdateAvailable(callback)

    expect(typeof unsubscribe).toBe('function')
    expect(ipcRendererMock.on).toHaveBeenCalledWith(
      'app:update-available',
      expect.any(Function),
    )

    const registeredListener = ipcRendererMock.on.mock.calls[0][1]
    registeredListener({}, { version: '5.15.0' })
    expect(callback).toHaveBeenCalledWith({ version: '5.15.0' })

    unsubscribe()
    expect(ipcRendererMock.removeListener).toHaveBeenCalledWith(
      'app:update-available',
      registeredListener,
    )
  })

  it('does not expose unimplemented window:minimize or window:toggle-maximize channels', () => {
    expect(exposedApiRef.current.minimize).toBeUndefined()
    expect(exposedApiRef.current.toggleMaximize).toBeUndefined()
    expect(typeof exposedApiRef.current.show).toBe('function')
    expect(typeof exposedApiRef.current.isMinimized).toBe('function')
    expect(typeof exposedApiRef.current.close).toBe('function')
  })
})
