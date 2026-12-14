/* eslint no-undef: "off" */
import fs from 'fs'
import path from 'path'
import { execSync, execFile } from 'child_process'
import { promisify } from 'util'
import { PythonShell } from 'python-shell'
import { isWindows, getPythonCommand, getShell } from './platform-helper.js'

const execFileAsync = promisify(execFile)

const getScriptsPath = () => {
  const packagedScriptsPath = process.resourcesPath
    ? path.join(process.resourcesPath, 'app', 'scripts')
    : null

  if (
    packagedScriptsPath &&
    !process.defaultApp &&
    fs.existsSync(packagedScriptsPath)
  ) {
    return packagedScriptsPath
  }

  return path.join(process.cwd(), 'src-electron', 'resources', 'scripts')
}

const getPython = () => {
  if (isWindows) return getPythonCommand()

  const cmd = `
_PYTHON=$(which python2 2>/dev/null)
if [ -n "$_PYTHON" ] && $_PYTHON -c "import migasfree_client" &>/dev/null
then
  echo $_PYTHON
else
  _PYTHON=$(which python3 2>/dev/null || echo "python3")
  echo $_PYTHON
fi`

  try {
    return execSync(cmd, { shell: getShell() }).toString().trim()
  } catch {
    return 'python3'
  }
}

const debug = process.argv.includes('debug') || process.env.DEBUGGING

const pythonShellOptions = {
  pythonPath: getPython(),
  env: {
    ...process.env,
    MIGASFREE_CLIENT_DEBUG: 'False',
  },
  mode: 'text',
  encoding: 'utf8',
}

const getMigasfreeBinary = () => {
  if (!isWindows) return 'migasfree'

  const programFiles = process.env.ProgramFiles || 'C:\\Program Files'
  const installedExe = path.join(
    programFiles,
    'migasfree-client',
    'migasfree.exe',
  )
  if (fs.existsSync(installedExe)) return installedExe

  try {
    const out = execSync('where migasfree.exe', {
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .toString()
      .split(/\r?\n/)[0]
      .trim()
    if (out) return out
  } catch {
    // Fallback to shim if migasfree.exe is not directly in PATH
  }

  try {
    execSync('where migasfree.cmd', { stdio: 'ignore' })
    return 'migasfree.cmd'
  } catch {
    return 'migasfree.exe'
  }
}

const MIGASFREE_BINARY = getMigasfreeBinary()

const redactArgs = (args = []) => {
  const redacted = []
  for (let i = 0; i < args.length; i++) {
    if (i > 0 && (args[i - 1] === '--password' || args[i - 1] === '-p')) {
      redacted.push('***')
    } else {
      redacted.push(args[i])
    }
  }
  return redacted
}

const quoteCmdArg = (arg) => {
  const str = String(arg)
  if (/[\r\n\0]/.test(str)) {
    throw new Error('Invalid control character in command argument')
  }
  const escaped = str.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1')
  return `"${escaped}"`
}

const killProcessTree = (
  subprocess,
  signal = 'SIGTERM',
  {
    platform = process.platform,
    killFn = process.kill,
    execFileFn = execFile,
  } = {},
) => {
  if (!subprocess) return

  const pid = subprocess.pid
  if (typeof pid === 'number' && pid > 0) {
    if (platform === 'win32') {
      try {
        execFileFn('taskkill', ['/PID', String(pid), '/T', '/F'], () => {})
        return
      } catch {
        // Fallback to direct subprocess.kill
      }
    } else {
      try {
        killFn(-pid, signal)
        return
      } catch {
        // Fallback to direct subprocess.kill if not a process group leader
      }
    }
  }

  try {
    subprocess.kill(signal)
  } catch {
    // Process may have already exited
  }
}

const parseJsonSafe = (str) => {
  if (!str) return null
  const trimmed = String(str).trim()
  const startBrace = trimmed.indexOf('{')
  const startBracket = trimmed.indexOf('[')

  let start = -1
  let end = -1

  if (startBrace !== -1 && (startBracket === -1 || startBrace < startBracket)) {
    start = startBrace
    end = trimmed.lastIndexOf('}')
  } else if (startBracket !== -1) {
    start = startBracket
    end = trimmed.lastIndexOf(']')
  }

  if (start === -1 || end === -1 || end < start) {
    throw new Error('No valid JSON structure found in output: ' + str)
  }

  return JSON.parse(trimmed.substring(start, end + 1))
}

const DEFAULT_CLI_TIMEOUT_MS = 60000

const cliExecute = async (
  args = [],
  { timeout = DEFAULT_CLI_TIMEOUT_MS } = {},
) => {
  const binary = MIGASFREE_BINARY

  if (debug) {
    console.log(
      `[python-utils] Executing CLI: ${binary} ${redactArgs(args).join(' ')}`,
    )
  }

  try {
    let stdout
    if (binary.endsWith('.cmd')) {
      const safeArgs = args.map(quoteCmdArg)
      const result = await execFileAsync(binary, safeArgs, {
        shell: true,
        windowsVerbatimArguments: true,
        maxBuffer: 1024 * 1024 * 50,
        timeout,
        env: pythonShellOptions.env,
      })
      stdout = result.stdout
    } else {
      const result = await execFileAsync(binary, args, {
        maxBuffer: 1024 * 1024 * 50,
        timeout,
        env: pythonShellOptions.env,
      })
      stdout = result.stdout
    }
    return stdout.trim()
  } catch (error) {
    if (debug) {
      console.error(`[python-utils] CLI Execution failed:`, error)
    }
    throw error
  }
}

const pythonExecute = async (code, args = []) => {
  try {
    const options = { ...pythonShellOptions, args }
    let results
    if (code.endsWith('.py')) {
      results = await PythonShell.run(code, options)
    } else {
      results = await PythonShell.runString(code, options)
    }

    const filtered = results.map((line) => line.trim()).filter((line) => line)
    if (filtered.length === 0) return ''

    // Try to reconstruct JSON if it was split across lines
    let combined = ''
    for (let i = 0; i < filtered.length; i++) {
      combined += filtered[i]
      if (combined.startsWith('{') && combined.endsWith('}')) {
        try {
          JSON.parse(combined)
          if (debug)
            console.log('[python-utils] JSON reconstructed successfully')
          return combined
        } catch {
          // Continue joining lines
        }
      }
    }

    // Fallback to the last non-empty line for simple strings (http, True, etc)
    const result = filtered.pop()
    if (debug) console.log('[python-utils] Result:', result)
    return result
  } catch (error) {
    if (debug) console.error(error)
    throw error // Re-throw to be handled by the caller
  }
}

let clientVersionPromise = null
let confInfoPromise = null
let trustedMigasfreeHost = null

const extractHostname = (serverOrUrl) => {
  if (typeof serverOrUrl !== 'string') return null
  const trimmed = serverOrUrl.trim()
  if (!trimmed) return null
  try {
    const withScheme = trimmed.includes('://') ? trimmed : `https://${trimmed}`
    return new URL(withScheme).hostname.toLowerCase() || null
  } catch {
    return null
  }
}

const setTrustedMigasfreeHost = (serverOrUrl) => {
  const host = extractHostname(serverOrUrl)
  if (host) trustedMigasfreeHost = host
  return trustedMigasfreeHost
}

const getTrustedMigasfreeHost = () => trustedMigasfreeHost

const getClientVersion = () => {
  if (!clientVersionPromise) {
    clientVersionPromise = (async () => {
      try {
        const results = await cliExecute(['--quiet', 'version'])
        const lines = results.trim().split('\n')
        return lines[lines.length - 1].trim()
      } catch {
        try {
          const results = await cliExecute(['--version'])
          const lines = results.trim().split('\n')
          return lines[lines.length - 1].trim()
        } catch {
          try {
            const code =
              'import migasfree_client; print(migasfree_client.__version__)'
            const results = await pythonExecute(code)
            return results.trim()
          } catch {
            // Do not permanently cache transient fallback failures
            clientVersionPromise = null
            return '4.0' // safe fallback
          }
        }
      }
    })()
  }
  return clientVersionPromise
}

const getConfInfo = () => {
  if (!confInfoPromise) {
    confInfoPromise = (async () => {
      try {
        const version = await getClientVersion()
        if (version.startsWith('4.')) {
          throw new Error('Configuration info not supported on client v4')
        }
        const results = await cliExecute(['--quiet', 'conf', '--json'])
        const lines = results.trim().split('\n')
        const jsonLine = lines[lines.length - 1].trim()
        return JSON.parse(jsonLine)
      } catch (error) {
        confInfoPromise = null
        throw error
      }
    })()
  }
  return confInfoPromise
}

const clearConfCache = () => {
  confInfoPromise = null
}

const clearVersionCache = () => {
  clientVersionPromise = null
}

export {
  debug,
  pythonExecute,
  cliExecute,
  parseJsonSafe,
  getClientVersion,
  getConfInfo,
  clearConfCache,
  clearVersionCache,
  DEFAULT_CLI_TIMEOUT_MS,
  getScriptsPath,
  getMigasfreeBinary,
  quoteCmdArg,
  killProcessTree,
  extractHostname,
  setTrustedMigasfreeHost,
  getTrustedMigasfreeHost,
}
