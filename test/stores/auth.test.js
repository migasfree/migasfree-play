import { describe, it, expect, beforeEach, vi } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { useAuthStore } from 'src/stores/auth'
import { useServerStore } from 'src/stores/server'

import { api } from 'boot/axios'

vi.mock('boot/axios', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
  },
}))

vi.mock('boot/gettext', () => ({
  gettext: {
    $gettext: (msg) => msg,
  },
}))

vi.mock('config/app.conf', () => ({
  tokenAuth: { url: '/token-auth/' },
  checkTokenApi: { url: '/rest-auth/user/' },
  publicApi: { prefix: '/api/v1/public', serverInfo: '/server/info/' },
  tokenApi: { prefix: '/api/v1/token' },
  minimumClientVersion: '4.20',
}))

vi.mock('src/stores/envConfig', async () => ({
  useEnvConfigStore: () => ({
    // internalApi removed
    user: 'testuser',
    password: 'testpass',
  }),
}))

vi.mock('src/stores/ui', () => ({
  useUiStore: () => ({ notifyError: vi.fn() }),
}))

describe('Auth Store', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    vi.clearAllMocks()

    // Default mock return values
    window.electronAPI.token.read.mockResolvedValue('')
    window.electronAPI.token.write.mockResolvedValue(undefined)
    window.electronAPI.token.request = vi.fn() // Add request mock
    window.electronAPI.user.check.mockResolvedValue({ is_privileged: false })
    window.electronAPI.getEnvConfig.mockResolvedValue({
      user: 'testuser',
      password: 'testpass',
    })
  })

  describe('Initial State', () => {
    it('has empty token initially', () => {
      const store = useAuthStore()
      expect(store.token).toBe('')
    })

    it('has isTokenChecked false initially', () => {
      const store = useAuthStore()
      expect(store.isTokenChecked).toBe(false)
    })

    it('has user not privileged initially', () => {
      const store = useAuthStore()
      expect(store.userIsPrivileged).toBe(false)
    })
  })

  describe('serverStore integration', () => {
    it('reads baseDomain from serverStore for token operations', async () => {
      const serverStore = useServerStore()
      serverStore.protocol = 'https'
      serverStore.host = 'api.example.com'
      const store = useAuthStore()

      window.electronAPI.token.request.mockResolvedValue({ token: 'abc' })

      await store.requestToken()

      expect(window.electronAPI.token.request).toHaveBeenCalledWith(
        'https://api.example.com/token-auth/',
      )
    })
  })

  describe('requestToken() & saveToken()', () => {
    it('fetches new token from server and saves it', async () => {
      window.electronAPI.token.request.mockResolvedValue({ token: 'new-token' })

      const serverStore = useServerStore()
      serverStore.protocol = 'https'
      serverStore.host = 'api.example.com'
      const store = useAuthStore()
      const newToken = await store.requestToken()
      await store.saveToken(newToken)

      expect(newToken).toBe('new-token')
      expect(store.token).toBe('Token new-token')
      expect(window.electronAPI.token.write).toHaveBeenCalledWith({
        token: 'new-token',
      })
    })

    it('returns error on invalid credentials (403)', async () => {
      const error = { response: { status: 403 } }
      window.electronAPI.token.request.mockRejectedValue(error)

      // Mock console.error to avoid cluttering test output
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

      const store = useAuthStore()
      const result = await store.requestToken()

      expect(result).toEqual({ error: 'invalid_credentials' })
      consoleSpy.mockRestore()
    })

    it('returns error on invalid credentials (400)', async () => {
      window.electronAPI.token.request.mockRejectedValue({
        response: { status: 400 },
      })
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

      const store = useAuthStore()
      const result = await store.requestToken()

      expect(result).toEqual({ error: 'invalid_credentials' })
      consoleSpy.mockRestore()
    })

    it('parses Electron IPC wrapped Error payload from token:request (400/401)', async () => {
      const ipcError = new Error(
        'Error invoking remote method \'token:request\': Error: {"status":400,"data":{"non_field_errors":["Unable to log in"]},"message":"Request failed with status code 400"}',
      )
      window.electronAPI.token.request.mockRejectedValue(ipcError)
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

      const store = useAuthStore()
      const result = await store.requestToken()

      expect(result).toEqual({ error: 'invalid_credentials' })
      consoleSpy.mockRestore()
    })

    it('returns connection error message for non-JSON Electron IPC error', async () => {
      const ipcError = new Error(
        "Error invoking remote method 'token:request': Error: connect ECONNREFUSED",
      )
      window.electronAPI.token.request.mockRejectedValue(ipcError)
      const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

      const store = useAuthStore()
      const result = await store.requestToken()

      expect(result.error).toContain('connect ECONNREFUSED')
      consoleSpy.mockRestore()
    })
  })

  describe('checkToken()', () => {
    it('returns success when token is valid', async () => {
      api.get.mockResolvedValue({})

      const serverStore = useServerStore()
      serverStore.protocol = 'https'
      serverStore.host = 'api.example.com'
      const store = useAuthStore()
      store.setToken('valid-token')

      const result = await store.checkToken()

      expect(result).toEqual({ success: true })
      expect(store.isTokenChecked).toBe(true)
    })

    it('returns no_connection error when server unreachable', async () => {
      api.get.mockRejectedValue({ message: 'Network Error' })

      const store = useAuthStore()

      const result = await store.checkToken()

      expect(result).toEqual({ error: 'no_connection' })
    })

    it('invalidates token on 403 response', async () => {
      api.get.mockRejectedValue({ response: { status: 403 } })

      const store = useAuthStore()
      store.setToken('old-token')

      await store.checkToken()

      expect(store.isTokenChecked).toBe(false)
      expect(store.token).toBe('')
      expect(window.electronAPI.token.write).toHaveBeenCalledWith({ token: '' })
    })

    it('clears stale token on 401 response', async () => {
      api.get.mockRejectedValue({ response: { status: 401 } })

      const store = useAuthStore()
      store.setToken('expired-token')

      const result = await store.checkToken()

      expect(result).toEqual({ error: 'token_invalid' })
      expect(store.token).toBe('')
      expect(store.isTokenChecked).toBe(false)
      expect(window.electronAPI.token.write).toHaveBeenCalledWith({ token: '' })
    })
  })

  describe('checkUser()', () => {
    it('sets user as privileged when server confirms', async () => {
      window.electronAPI.user.check.mockResolvedValue({ is_privileged: true })

      const store = useAuthStore()
      await store.checkUser({ username: 'admin', password: 'pass' })

      expect(store.userIsPrivileged).toBe(true)
    })

    it('does not set privileged when user lacks privileges', async () => {
      window.electronAPI.user.check.mockResolvedValue({ is_privileged: false })

      const store = useAuthStore()
      await store.checkUser({ username: 'user', password: 'pass' })

      expect(store.userIsPrivileged).toBe(false)
    })
  })
})
