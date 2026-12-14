import { storeToRefs } from 'pinia'
import { boot } from 'quasar/wrappers'
import axios from 'axios'

import { usePreferencesStore } from 'src/stores/preferences'

const api = axios.create()

const SENSITIVE_HEADER_RE = /^(authorization|cookie|set-cookie|x-api-key)$/i

export const redactHeaders = (headers) => {
  if (!headers || typeof headers !== 'object') return headers
  const sanitized = {}
  for (const [key, value] of Object.entries(headers)) {
    sanitized[key] = SENSITIVE_HEADER_RE.test(key) ? '[REDACTED]' : value
  }
  return sanitized
}

export default boot(({ store }) => {
  api.interceptors.request.use(
    (config) => {
      const preferencesStore = usePreferencesStore(store)
      const { language } = storeToRefs(preferencesStore)
      const lang = language.value || 'en_US'

      config.headers['Accept-Language'] = `${lang.replace(
        '_',
        '-',
      )},${lang.split('_')[0]};q=0.9`

      const message = `[ REQUEST ] ${config.url} ${JSON.stringify(config.params)} ${JSON.stringify(redactHeaders(config.headers))}`
      console.debug(message)

      return config
    },

    (error) => {
      return Promise.reject(error)
    },
  )

  api.interceptors.response.use(
    (response) => {
      const message = `[ RESPONSE ] ${response.config.url} ${JSON.stringify(response.data)}`
      console.debug(message)
      return response
    },

    (error) => {
      let message = ''
      if (error.response) {
        message = `[ RESPONSE ERROR ] ${error.config.url} ${error.response.status} ${JSON.stringify(error.response.data)}`
      } else {
        message = `[ REQUEST ERROR ] ${error.message}`
      }

      console.error(message)

      return Promise.reject(error)
    },
  )
})

export { api }
