import { describe, it, expect } from 'vitest'
import {
  validateSpawn,
  validateCommandId,
  validateVersion,
  validatePackages,
  validateCredentials,
  validateDeviceAssignment,
  isAllowedExternalUrl,
  isAllowedNavigation,
} from '../../src-electron/ipc-validation.js'

describe('IPC Validation', () => {
  describe('validateSpawn()', () => {
    it('accepts valid migasfree install command with LC_ALL env', () => {
      expect(() =>
        validateSpawn({
          id: 'cmd-123',
          command: 'migasfree',
          args: ['install', '--json', 'g++', 'libstdc++6', 'python3.11-dev'],
          input: 'y\n',
          env: { LC_ALL: 'C' },
        }),
      ).not.toThrow()
    })

    it('accepts valid legacy migasfree-tags command with empty tag arg', () => {
      expect(() =>
        validateSpawn({
          id: 'cmd-456',
          command: 'migasfree-tags',
          args: ['--communicate', ''],
        }),
      ).not.toThrow()
    })

    it('rejects null, undefined, and array payloads', () => {
      expect(() => validateSpawn(null)).toThrow()
      expect(() => validateSpawn(undefined)).toThrow()
      expect(() => validateSpawn([])).toThrow()
    })

    it('rejects unauthorized commands and disallowed subcommands', () => {
      expect(() =>
        validateSpawn({ id: '1', command: 'bash', args: ['-c', 'id'] }),
      ).toThrow()
      expect(() =>
        validateSpawn({ id: '1', command: 'migasfree', args: ['--eval', 'x'] }),
      ).toThrow()
      expect(() =>
        validateSpawn({ id: '1', command: 'migasfree', args: [] }),
      ).toThrow()
    })

    it('rejects shell metacharacters previously matched by +-@ range', () => {
      for (const badArg of [
        'pkg;id',
        'pkg<in',
        'pkg>out',
        'pkg?x',
        'pkg,y',
        'pkg"x',
        "pkg'x",
        'pkg\nid',
      ]) {
        expect(() =>
          validateSpawn({
            id: '1',
            command: 'migasfree',
            args: ['install', '--json', badArg],
          }),
        ).toThrow()
      }
    })

    it('rejects dangerous env overrides such as LD_PRELOAD, PATH, and PYTHONPATH', () => {
      for (const badEnv of [
        { LD_PRELOAD: '/tmp/evil.so' },
        { PATH: '/tmp' },
        { PYTHONPATH: '/tmp' },
        { BASH_ENV: '/tmp/x' },
        { LC_ALL: 'C;id' },
      ]) {
        expect(() =>
          validateSpawn({
            id: '1',
            command: 'migasfree',
            args: ['sync', '--json'],
            env: badEnv,
          }),
        ).toThrow()
      }
    })
  })

  describe('validateCommandId()', () => {
    it('rejects null payloads and invalid IDs', () => {
      expect(() => validateCommandId(null)).toThrow()
      expect(() => validateCommandId({})).toThrow()
      expect(() => validateCommandId({ id: '../bad' })).toThrow()
      expect(() => validateCommandId({ id: 'ok-1_2' })).not.toThrow()
    })
  })

  describe('validateCredentials()', () => {
    it('rejects null/non-object payloads and control chars', () => {
      expect(() => validateCredentials(null)).toThrow()
      expect(() => validateCredentials('str')).toThrow()
      expect(() =>
        validateCredentials({ user: 'admin\n', password: 'secret' }),
      ).toThrow()
      expect(() =>
        validateCredentials({ user: 'admin', password: 'sec\0ret' }),
      ).toThrow()
    })

    it('accepts passwords containing quotes when handled safely via argv', () => {
      expect(() =>
        validateCredentials({
          user: 'admin',
          password: 'p\'a"s$s;w)o(r#d',
          version: '4.20',
        }),
      ).not.toThrow()
    })
  })

  describe('validateVersion()', () => {
    it('accepts valid semver/distro versions and rejects arbitrary trailing junk', () => {
      expect(() => validateVersion('5.14.0')).not.toThrow()
      expect(() => validateVersion('4.20~rc1')).not.toThrow()
      expect(() => validateVersion('4.20; rm -rf /')).toThrow()
      expect(() => validateVersion('5.0\n4.0')).toThrow()
    })
  })

  describe('validatePackages() & validateDeviceAssignment()', () => {
    it('rejects metacharacters in package names and empty logicalId', () => {
      expect(() => validatePackages(['vim;id'])).toThrow()
      expect(() => validatePackages(['libstdc++6', 'python3.11'])).not.toThrow()
      expect(() => validateDeviceAssignment('', true)).toThrow()
      expect(() => validateDeviceAssignment(42, true)).not.toThrow()
    })
  })

  describe('isAllowedExternalUrl() & isAllowedNavigation()', () => {
    it('allows only http and https external URLs', () => {
      expect(isAllowedExternalUrl('https://migasfree.example.com/app')).toBe(
        true,
      )
      expect(isAllowedExternalUrl('http://localhost:8000')).toBe(true)
      expect(isAllowedExternalUrl('file:///etc/passwd')).toBe(false)
      expect(isAllowedExternalUrl('javascript:alert(1)')).toBe(false)
      expect(isAllowedExternalUrl('data:text/html,<h1>x</h1>')).toBe(false)
      expect(isAllowedExternalUrl('')).toBe(false)
      expect(isAllowedExternalUrl(null)).toBe(false)
    })

    it('restricts production navigation to the loaded index.html file URL', () => {
      const currentUrl = 'file:///usr/share/migasfree-play/index.html#/details'
      expect(
        isAllowedNavigation(
          'file:///usr/share/migasfree-play/index.html#/apps',
          { isDev: false, currentUrl },
        ),
      ).toBe(true)
      expect(
        isAllowedNavigation('file:///etc/passwd', { isDev: false, currentUrl }),
      ).toBe(false)
      expect(
        isAllowedNavigation('https://evil.example.com', {
          isDev: false,
          currentUrl,
        }),
      ).toBe(false)
    })

    it('restricts dev navigation to APP_URL origin only', () => {
      const opts = { isDev: true, appUrl: 'http://localhost:9999/' }
      expect(isAllowedNavigation('http://localhost:9999/#/apps', opts)).toBe(
        true,
      )
      expect(isAllowedNavigation('http://localhost:8080/', opts)).toBe(false)
      expect(isAllowedNavigation('https://evil.example.com/', opts)).toBe(false)
    })
  })
})
