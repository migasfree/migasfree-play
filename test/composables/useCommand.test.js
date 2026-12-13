import { describe, it, expect, beforeEach } from 'vitest'
import { setActivePinia, createPinia } from 'pinia'
import { useCommand } from 'src/composables/useCommand'
import { useServerStore } from 'src/stores/server'

describe('useCommand composable', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
  })

  it('builds modern v5 commands', () => {
    const serverStore = useServerStore()
    serverStore.clientVersion = '5.14.0'

    const { buildMigasfreeCommand } = useCommand()

    expect(buildMigasfreeCommand('sync')).toEqual({
      command: 'migasfree',
      args: ['sync', '--json'],
    })
    expect(buildMigasfreeCommand('install', ['firefox', 'vlc'])).toEqual({
      command: 'migasfree',
      args: ['install', '--json', 'firefox', 'vlc'],
    })
    expect(buildMigasfreeCommand('tags-set', [])).toEqual({
      command: 'migasfree',
      args: ['tags', '--set', ''],
    })
  })

  it('builds legacy v4 commands without literal shell quotes on empty tags', () => {
    const serverStore = useServerStore()
    serverStore.clientVersion = '4.20'

    const { buildMigasfreeCommand } = useCommand()

    expect(buildMigasfreeCommand('tags-communicate', [])).toEqual({
      command: 'migasfree-tags',
      args: ['--communicate', ''],
    })
    expect(buildMigasfreeCommand('tags-set', ['TAG-A', 'TAG-B'])).toEqual({
      command: 'migasfree-tags',
      args: ['--set', 'TAG-A TAG-B'],
    })
    expect(buildMigasfreeCommand('install', ['vim'])).toEqual({
      command: 'migasfree',
      args: ['--install', '--package=vim'],
    })
  })

  it('throws on unsupported actions', () => {
    const serverStore = useServerStore()
    serverStore.clientVersion = '5.14.0'

    const { buildMigasfreeCommand } = useCommand()
    expect(() => buildMigasfreeCommand('unknown-action')).toThrow()
  })
})
