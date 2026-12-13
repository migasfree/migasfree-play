import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import AppDetail from 'src/components/AppDetail.vue'
import { usePackagesStore } from 'src/stores/packages'
import { useAuthStore } from 'src/stores/auth'

vi.mock('vue3-gettext', () => ({
  useGettext: () => ({
    current: 'en_US',
    $gettext: (key) => key,
    interpolate: (msg, params) =>
      Object.entries(params || {}).reduce(
        (acc, [k, v]) => acc.replace(`%{${k}}`, v),
        msg,
      ),
  }),
  createGettext: () => ({
    install: () => {},
  }),
}))

vi.mock('src/stores/computer', async () => {
  const { ref } = await import('vue')
  const store = {
    platform: ref('linux'),
    cid: ref(1),
    project: ref('migasfree'),
  }
  return { useComputerStore: () => store }
})

const mountAppDetail = (props, pinia) =>
  mount(AppDetail, {
    props,
    global: {
      plugins: [pinia],
      mocks: {
        $gettext: (key) => key,
      },
      stubs: {
        'q-card': { template: '<div><slot /></div>' },
        'q-card-section': { template: '<div><slot /></div>' },
        'q-card-actions': { template: '<div><slot /></div>' },
        'q-rating': { template: '<div />' },
        'q-img': { template: '<img />' },
        'q-expansion-item': { template: '<div><slot /></div>' },
        'q-markdown': { template: '<div />' },
        'q-tooltip': { template: '<span><slot /></span>' },
        'q-btn': {
          template:
            '<button :aria-label="ariaLabel" @click="$emit(\'click\')"><slot /></button>',
          props: ['ariaLabel', 'icon', 'loading', 'disabled'],
        },
        'q-chip': {
          template: '<span class="q-chip"><slot /></span>',
        },
      },
    },
  })

describe('AppDetail Component', () => {
  let pinia

  beforeEach(() => {
    pinia = createPinia()
    setActivePinia(pinia)
  })

  it('shows Uninstall and Installed without Not available when installed package is missing from available', () => {
    const packagesStore = usePackagesStore()
    packagesStore.installed = ['custom-local-pkg']
    packagesStore.available = []

    const wrapper = mountAppDetail(
      {
        icon: '',
        name: 'Custom App',
        category: 'Utilities',
        packages: ['custom-local-pkg'],
        level: 'U',
      },
      pinia,
    )

    expect(wrapper.find('button[aria-label="Uninstall App"]').exists()).toBe(
      true,
    )
    expect(wrapper.find('.q-chip').text()).toContain('Installed')
    expect(wrapper.find('button[aria-label="Not available"]').exists()).toBe(
      false,
    )
    expect(wrapper.find('button[aria-label="Install App"]').exists()).toBe(
      false,
    )
  })

  it('shows only Not available when packages array is empty even for privileged level', () => {
    const authStore = useAuthStore()
    authStore.user.isPrivileged = false

    const wrapper = mountAppDetail(
      {
        icon: '',
        name: 'Empty Pkg App',
        category: 'Utilities',
        packages: [],
        level: 'A',
      },
      pinia,
    )

    expect(wrapper.find('button[aria-label="Not available"]').exists()).toBe(
      true,
    )
    expect(
      wrapper.find('button[aria-label="Manage with privileges"]').exists(),
    ).toBe(false)
    expect(wrapper.find('button[aria-label="Install App"]').exists()).toBe(
      false,
    )
    expect(wrapper.find('.q-chip').exists()).toBe(false)
  })
})
