import { describe, it, expect, beforeEach, vi } from 'vitest'

const handlers = {}
const mockPythonExecute = vi.fn()
const mockCliExecute = vi.fn()

vi.mock('electron', () => ({
  ipcMain: {
    handle: (channel, fn) => {
      handlers[channel] = fn
    },
  },
}))

vi.mock('../../src-electron/python-utils.js', () => ({
  pythonExecute: (...args) => mockPythonExecute(...args),
  cliExecute: (...args) => mockCliExecute(...args),
  debug: false,
  getClientVersion: vi.fn().mockResolvedValue('4.20'),
  clearConfCache: vi.fn(),
}))

describe('computer:register IPC handler', () => {
  beforeEach(async () => {
    vi.clearAllMocks()
    const mod = await import('../../src-electron/handlers/computer.js')
    mod.default()
  })

  it('passes v4 credentials via sys.argv args rather than string interpolation', async () => {
    mockPythonExecute.mockResolvedValue('1')
    const payloadUser = "admin'); import os; os.system('id'); #"
    const payloadPass = "p'ass\\word"

    const res = await handlers['computer:register'](
      {},
      { user: payloadUser, password: payloadPass, version: '4.20' },
    )

    expect(res).toBe('1')
    expect(mockPythonExecute).toHaveBeenCalledTimes(1)
    const [code, args] = mockPythonExecute.mock.calls[0]
    expect(code).not.toContain(payloadUser)
    expect(code).not.toContain(payloadPass)
    expect(code).toContain('sys.argv[1]')
    expect(code).toContain('sys.argv[2]')
    expect(args).toEqual([payloadUser, payloadPass])
  })

  it('rejects null or non-object payloads before destructuring', async () => {
    await expect(handlers['computer:register']({}, null)).rejects.toThrow()
  })
})
