// Simple regex patterns for validation
const SAFE_ARG_REGEX = /^[a-zA-Z0-9_./+@:=~ -]*$/
const VERSION_REGEX = /^\d+(\.\d+)*(?:[._~+-][a-zA-Z0-9]+)*$/
const ID_REGEX = /^[a-zA-Z0-9_-]+$/
const INT_REGEX = /^\d+$/
const INT_OR_EMPTY_REGEX = /^\d*$/
const SAFE_LOCALE_REGEX = /^[a-zA-Z0-9_.-]+$/

const ALLOWED_COMMAND_SUBCOMMANDS = {
  migasfree: new Set([
    'sync',
    'install',
    'purge',
    'tags',
    '--update',
    '--install',
    '--remove',
  ]),
  'migasfree-tags': new Set(['--communicate', '--set']),
}

const ALLOWED_ENV_KEYS = new Set(['LC_ALL', 'LANG'])

export function validateSpawn(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Invalid spawn payload')
  }
  const { id, command, args, input, env } = payload
  if (typeof id !== 'string' || !ID_REGEX.test(id)) {
    throw new Error('Invalid command ID')
  }
  if (
    typeof command !== 'string' ||
    !Object.hasOwn(ALLOWED_COMMAND_SUBCOMMANDS, command)
  ) {
    throw new Error(`Command "${command}" is not allowed`)
  }
  if (!Array.isArray(args) || args.length === 0) {
    throw new Error('Args must be a non-empty array')
  }
  if (!ALLOWED_COMMAND_SUBCOMMANDS[command].has(args[0])) {
    throw new Error(`Subcommand "${args[0]}" is not allowed for "${command}"`)
  }
  for (const arg of args) {
    if (typeof arg !== 'string' || !SAFE_ARG_REGEX.test(arg)) {
      throw new Error(`Forbidden character in command argument: "${arg}"`)
    }
  }
  if (input !== undefined && typeof input !== 'string') {
    throw new Error('Input must be a string')
  }
  if (env !== undefined) {
    if (typeof env !== 'object' || env === null || Array.isArray(env)) {
      throw new Error('Env must be an object')
    }
    for (const [key, value] of Object.entries(env)) {
      if (!ALLOWED_ENV_KEYS.has(key)) {
        throw new Error(`Environment variable "${key}" is not allowed`)
      }
      if (typeof value !== 'string' || !SAFE_LOCALE_REGEX.test(value)) {
        throw new Error(`Invalid value for environment variable "${key}"`)
      }
    }
  }
}

export function validateCommandId(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Invalid command payload')
  }
  if (typeof payload.id !== 'string' || !ID_REGEX.test(payload.id)) {
    throw new Error('Invalid command ID')
  }
}

export function validateVersion(version) {
  if (version !== undefined && version !== null) {
    if (
      typeof version !== 'string' ||
      (version && !VERSION_REGEX.test(version))
    ) {
      throw new Error('Invalid version parameter')
    }
  }
}

export function validatePackages(packages) {
  if (!Array.isArray(packages)) {
    throw new Error('Packages parameter must be an array')
  }
  for (const pkg of packages) {
    if (typeof pkg !== 'string' || !SAFE_ARG_REGEX.test(pkg)) {
      throw new Error(`Invalid package name: "${pkg}"`)
    }
  }
}

export function validateCredentials(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('Invalid credentials payload')
  }
  const { user, password, username, version } = payload
  if (user !== undefined) {
    if (typeof user !== 'string' || /[\0\r\n]/.test(user)) {
      throw new Error('Invalid user')
    }
  }
  if (username !== undefined) {
    if (typeof username !== 'string' || /[\0\r\n]/.test(username)) {
      throw new Error('Invalid username')
    }
  }
  if (password !== undefined) {
    if (typeof password !== 'string' || password.includes('\0')) {
      throw new Error('Invalid password')
    }
  }
  validateVersion(version)
}

export function validateDeviceId(deviceId) {
  if (deviceId !== undefined && deviceId !== null) {
    const s = deviceId.toString()
    if (!INT_OR_EMPTY_REGEX.test(s)) {
      throw new Error('Device ID must be integer')
    }
  }
}

export function validateDeviceAssignment(logicalId, assigned) {
  if (logicalId === undefined || logicalId === null) {
    throw new Error('Logical ID is required')
  }
  const s = logicalId.toString()
  if (!INT_REGEX.test(s)) {
    throw new Error('Logical ID must be integer')
  }
  if (assigned !== undefined && typeof assigned !== 'boolean') {
    throw new Error('Assigned must be a boolean')
  }
}

export function validatePreferencesContent(content) {
  if (!content || typeof content !== 'object') {
    throw new Error('Preferences content must be an object')
  }
}

export function validateTokenRequest(url, username, password) {
  if (typeof url !== 'string') {
    throw new Error('URL must be a string')
  }
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('URL protocol must be http or https')
    }
  } catch {
    throw new Error('Invalid URL')
  }
  if (
    username !== undefined &&
    username !== null &&
    typeof username !== 'string'
  ) {
    throw new Error('Username must be a string')
  }
  if (
    password !== undefined &&
    password !== null &&
    typeof password !== 'string'
  ) {
    throw new Error('Password must be a string')
  }
}

export function isAllowedExternalUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return false
  try {
    const parsed = new URL(rawUrl)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

export function isAllowedNavigation(
  targetUrl,
  { isDev = false, appUrl = '', currentUrl = '' } = {},
) {
  if (typeof targetUrl !== 'string' || !targetUrl.trim()) return false

  try {
    const target = new URL(targetUrl)

    if (isDev && appUrl) {
      const allowedOrigin = new URL(appUrl).origin
      return target.origin === allowedOrigin
    }

    if (target.protocol !== 'file:') return false

    if (currentUrl) {
      const current = new URL(currentUrl)
      return (
        current.protocol === 'file:' && target.pathname === current.pathname
      )
    }

    return target.pathname.endsWith('/index.html')
  } catch {
    return false
  }
}
