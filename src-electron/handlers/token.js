import os from 'os'
import fs from 'fs'
import path from 'path'
import { ipcMain } from 'electron'
import { pythonExecute, debug, getConfInfo } from '../python-utils.js'
import { validateTokenRequest } from '../ipc-validation.js'

const DEFAULT_TOKEN_USER = 'migasfree-play'
const DEFAULT_TOKEN_PASSWORD = 'migasfree-play'
const TOKEN_HTTP_TIMEOUT_MS = 15000
const tokenFile = path.join(os.homedir(), '.migasfree-play', 'token')

export const sanitizeHostForPath = (hostname) =>
  String(hostname || 'unknown').replace(/[^a-zA-Z0-9._-]/g, '_')

export default function registerTokenHandlers() {
  ipcMain.handle('token:read', async () => {
    if (debug) console.log('[ipc] Reading token file...')

    try {
      const token = fs.existsSync(tokenFile)
        ? await fs.promises.readFile(tokenFile, 'utf8')
        : ''
      return token
    } catch (error) {
      if (debug) console.error(error)
      throw new Error('Failed to read token')
    }
  })

  ipcMain.handle('token:write', async (_, payload) => {
    if (debug) console.log('[ipc] Writing token file...')

    if (
      !payload ||
      typeof payload !== 'object' ||
      typeof payload.token !== 'string'
    ) {
      throw new Error('Invalid token')
    }

    try {
      await fs.promises.mkdir(path.dirname(tokenFile), {
        recursive: true,
        mode: 0o700,
      })
      await fs.promises.writeFile(tokenFile, payload.token, { mode: 0o600 })
      try {
        await fs.promises.chmod(tokenFile, 0o600)
      } catch {
        // Ignore chmod errors on platforms without POSIX permissions
      }
      return true
    } catch (error) {
      if (debug) console.error(error)
      throw new Error('Failed to write token')
    }
  })

  ipcMain.handle('token:request', async (_, payload) => {
    if (!payload || typeof payload !== 'object') {
      throw new Error('Invalid token request payload')
    }
    const { url, username, password } = payload
    validateTokenRequest(url, username, password)
    if (debug) console.log(`[ipc] Requesting token from ${url}`)

    try {
      const axios = (await import('axios')).default
      const https = await import('https')
      const { URL } = await import('url')

      let caPath = null
      let caContent = null
      let certPath = null
      let keyPath = null
      let isV5 = false

      // 1. Try to get system CA via CLI (migasfree-client v5)
      try {
        const conf = await getConfInfo()

        isV5 = true

        if (conf.ca_file && fs.existsSync(conf.ca_file)) {
          if (debug) console.log(`[ipc] Using System CA file: ${conf.ca_file}`)
          caPath = conf.ca_file

          // Look for mTLS cert and key in same directory (client v5)
          const possibleCert = path.join(path.dirname(caPath), 'cert.pem')
          const possibleKey = path.join(path.dirname(caPath), 'key.pem')
          if (fs.existsSync(possibleCert) && fs.existsSync(possibleKey)) {
            certPath = possibleCert
            keyPath = possibleKey
          }
        }
      } catch (error) {
        if (debug)
          console.log(
            '[ipc] CLI conf failed (likely v4), falling back to Python execution',
          )

        // Fallback for v4
        const pythonCode = `
import os
import sys

try:
    from migasfree_client.utils import get_config
    from migasfree_client import settings
    from migasfree_client.mtls import get_mtls_ca_file

    server = get_config(settings.CONF_FILE, 'client').get('server', 'localhost')
    ca_file = get_mtls_ca_file(server)

    if os.path.exists(ca_file):
        print(ca_file)
except ImportError:
    pass
`
        try {
          const systemCaPath = await pythonExecute(pythonCode)
          if (systemCaPath && fs.existsSync(systemCaPath.trim())) {
            caPath = systemCaPath.trim()
            if (debug) console.log(`[ipc] Using System CA file (v4): ${caPath}`)
          }
        } catch (err2) {
          if (debug)
            console.error('Failed to get System CA file via Python:', err2)
        }
      }

      // 2. If no System CA, check Local User Cache & Server Discovery
      if (!caPath) {
        try {
          const hostname = sanitizeHostForPath(new URL(url).hostname)
          const localMtlsDir = path.join(
            os.homedir(),
            '.migasfree-play',
            'mtls',
            hostname,
          )
          const localCaPath = path.join(localMtlsDir, 'ca.pem')

          if (fs.existsSync(localCaPath)) {
            if (debug)
              console.log(`[ipc] Using Local Cached CA file: ${localCaPath}`)
            caPath = localCaPath

            // Look for mTLS cert and key in local cached directory
            const possibleCert = path.join(localMtlsDir, 'cert.pem')
            const possibleKey = path.join(localMtlsDir, 'key.pem')
            if (fs.existsSync(possibleCert) && fs.existsSync(possibleKey)) {
              certPath = possibleCert
              keyPath = possibleKey
            }
          } else {
            // 3. Attempt Server Discovery (Bootstrap)
            const caUrl = `${new URL(url).origin}/manager/v1/public/ca`
            if (debug) console.log(`[ipc] Attempting to fetch CA from ${caUrl}`)

            try {
              // Bootstrap request: ignore SSL errors because we don't have the CA yet
              const bootstrapAgent = new https.Agent({
                rejectUnauthorized: false,
              })
              const caResponse = await axios.get(caUrl, {
                httpsAgent: bootstrapAgent,
                timeout: TOKEN_HTTP_TIMEOUT_MS,
              })

              if (caResponse.status === 200 && caResponse.data) {
                if (debug)
                  console.log(`[ipc] Caching discovered CA to ${localCaPath}`)

                await fs.promises.mkdir(localMtlsDir, { recursive: true })
                await fs.promises.writeFile(localCaPath, caResponse.data)

                caPath = localCaPath
              }
            } catch (fetchError) {
              if (debug)
                console.warn(
                  '[ipc] CA Discovery failed (likely v4 server or network issue):',
                  fetchError.message,
                )
            }
          }
        } catch (err) {
          if (debug) console.error('[ipc] Error in CA discovery logic:', err)
        }
      }

      // Prepare HTTPS Agent with CA and optional mTLS certificates
      let httpsAgent = null
      if (caPath) {
        try {
          caContent = fs.readFileSync(caPath)
          const agentOptions = { ca: caContent }

          if (certPath && keyPath) {
            if (debug)
              console.log(
                `[ipc] Enabling Mutual TLS (mTLS) with cert: ${certPath}`,
              )
            agentOptions.cert = fs.readFileSync(certPath)
            agentOptions.key = fs.readFileSync(keyPath)
          }

          httpsAgent = new https.Agent(agentOptions)
        } catch (readError) {
          if (debug)
            console.error('[ipc] Failed to read CA or mTLS files:', readError)
        }
      }

      const envUser = process.env.MFP_USER || DEFAULT_TOKEN_USER
      const envPassword = process.env.MFP_PASSWORD || DEFAULT_TOKEN_PASSWORD
      const effectiveUser = username || envUser
      const effectivePassword = password || envPassword

      if (
        !isV5 &&
        (effectiveUser === DEFAULT_TOKEN_USER ||
          effectivePassword === DEFAULT_TOKEN_PASSWORD)
      ) {
        console.warn(
          '[Security] Application is using default credentials. Set MFP_USER and MFP_PASSWORD environment variables.',
        )
      }

      // If client is v5 and using mTLS, user credentials are innocuous.
      // We pass fallback/dummy values to avoid DRF 400 Bad Request.
      const reqUsername =
        isV5 && certPath && keyPath
          ? effectiveUser || DEFAULT_TOKEN_USER
          : effectiveUser
      const reqPassword =
        isV5 && certPath && keyPath
          ? effectivePassword || DEFAULT_TOKEN_PASSWORD
          : effectivePassword

      const data = {
        username: reqUsername,
        password: reqPassword,
      }

      const config = { timeout: TOKEN_HTTP_TIMEOUT_MS }
      if (httpsAgent) {
        config.httpsAgent = httpsAgent
      }

      const response = await axios.post(url, data, config)

      return response.data
    } catch (error) {
      if (debug) console.error('Token request failed:', error.message)

      if (error.response) {
        throw new Error(
          JSON.stringify({
            status: error.response.status,
            data: error.response.data,
            message: error.message,
          }),
        )
      }
      throw new Error(error.message)
    }
  })
}
