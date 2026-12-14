import { describe, it, expect, beforeEach, vi } from 'vitest'

const { handlers, mkdirMock, writeFileMock, chmodMock } = vi.hoisted(() => ({
  handlers: {},
  mkdirMock: vi.fn().mockResolvedValue(undefined),
  writeFileMock: vi.fn().mockResolvedValue(undefined),
  chmodMock: vi.fn().mockResolvedValue(undefined),
}))

vi.mock('electron', () => ({
  ipcMain: {
    handle: vi.fn((channel, fn) => {
      handlers[channel] = fn
    }),
  },
}))

vi.mock('fs', () => ({
  default: {
    existsSync: vi.fn().mockReturnValue(false),
    promises: {
      readFile: vi.fn(),
      mkdir: mkdirMock,
      writeFile: writeFileMock,
      chmod: chmodMock,
    },
  },
}))

vi.mock('../../src-electron/python-utils.js', () => ({
  pythonExecute: vi.fn(),
  debug: false,
  getConfInfo: vi.fn(),
}))

import registerTokenHandlers, {
  sanitizeHostForPath,
} from '../../src-electron/handlers/token.js'
import { redactHeaders } from 'src/boot/axios'

describe('Secret & Token Storage Hardening (Major #2)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    registerTokenHandlers()
  })

  it('writes token file with 0o600 permissions inside a 0o700 directory', async () => {
    const result = await handlers['token:write']({}, { token: 'secret-token' })

    expect(result).toBe(true)
    expect(mkdirMock).toHaveBeenCalledWith(
      expect.stringContaining('.migasfree-play'),
      { recursive: true, mode: 0o700 },
    )
    expect(writeFileMock).toHaveBeenCalledWith(
      expect.stringContaining('token'),
      'secret-token',
      { mode: 0o600 },
    )
    expect(chmodMock).toHaveBeenCalledWith(
      expect.stringContaining('token'),
      0o600,
    )
  })

  it('rejects null or malformed payloads in token:write and token:request', async () => {
    await expect(handlers['token:write']({}, null)).rejects.toThrow(
      'Invalid token',
    )
    await expect(handlers['token:request']({}, null)).rejects.toThrow(
      'Invalid token request payload',
    )
  })

  it('redacts sensitive HTTP headers before logging', () => {
    const sanitized = redactHeaders({
      Authorization: 'Token super-secret-123',
      Cookie: 'sessionid=abc',
      'X-Api-Key': 'key-456',
      'Accept-Language': 'es-ES,es;q=0.9',
    })

    expect(sanitized).toEqual({
      Authorization: '[REDACTED]',
      Cookie: '[REDACTED]',
      'X-Api-Key': '[REDACTED]',
      'Accept-Language': 'es-ES,es;q=0.9',
    })
  })

  it('sanitizes IPv6 and special characters in hostnames for Windows-safe paths', () => {
    expect(sanitizeHostForPath('[::1]')).toBe('___1_')
    expect(sanitizeHostForPath('migasfree.example.com')).toBe(
      'migasfree.example.com',
    )
    expect(sanitizeHostForPath('host:8443')).toBe('host_8443')
  })
})
