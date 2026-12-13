import { describe, it, expect } from 'vitest'
import {
  extractHostname,
  setTrustedMigasfreeHost,
  getTrustedMigasfreeHost,
} from '../../src-electron/python-utils.js'

describe('TLS host scoping helpers', () => {
  it('extracts normalized hostnames from server strings and URLs', () => {
    expect(extractHostname('migasfree.example.com')).toBe(
      'migasfree.example.com',
    )
    expect(extractHostname('Migasfree.Example.COM:8443')).toBe(
      'migasfree.example.com',
    )
    expect(extractHostname('https://migasfree.local/pub/icon.png')).toBe(
      'migasfree.local',
    )
    expect(extractHostname('[::1]:8443')).toBe('[::1]')
    expect(extractHostname('')).toBeNull()
    expect(extractHostname(null)).toBeNull()
  })

  it('tracks the trusted Migasfree host without matching unrelated domains', () => {
    setTrustedMigasfreeHost('migasfree.intranet:443')
    const trusted = getTrustedMigasfreeHost()

    expect(trusted).toBe('migasfree.intranet')
    expect(extractHostname('https://migasfree.intranet/api/v1/public/')).toBe(
      trusted,
    )
    expect(extractHostname('https://evil.example.com/')).not.toBe(trusted)
  })
})
