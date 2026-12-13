import { describe, it, expect, vi, beforeEach } from 'vitest'
import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import Apps from 'src/components/Apps.vue'
import { useAppsStore } from 'src/stores/apps'

vi.mock('vue3-gettext', () => ({
  useGettext: () => ({
    current: 'en_US',
    $gettext: (key) => key,
    interpolate: (msg) => msg,
  }),
  createGettext: () => ({
    install: () => {},
  }),
}))

describe('Apps Component', () => {
  let pinia

  beforeEach(() => {
    pinia = createPinia()
    setActivePinia(pinia)
  })

  it('renders app cards safely even when category, level, description, and icon are null', () => {
    const appsStore = useAppsStore()
    appsStore.filteredApps = [
      {
        id: 1,
        name: 'Null Safe App',
        icon: null,
        category: null,
        level: null,
        description: null,
        score: 4,
        packages_to_install: ['pkg-a'],
      },
    ]

    const wrapper = mount(Apps, {
      global: {
        plugins: [pinia],
        mocks: {
          $gettext: (key) => key,
        },
        stubs: {
          AppFilter: { template: '<div class="app-filter-stub" />' },
          AppDetail: {
            template: '<div class="app-detail-stub">{{ name }}</div>',
            props: [
              'icon',
              'name',
              'category',
              'score',
              'description',
              'packages',
              'level',
            ],
          },
          BannerInfo: { template: '<div class="banner-info-stub" />' },
          Login: { template: '<div class="login-stub" />' },
          Pagination: { template: '<div class="pagination-stub" />' },
        },
      },
    })

    const detail = wrapper.find('.app-detail-stub')
    expect(detail.exists()).toBe(true)
    expect(detail.text()).toBe('Null Safe App')
  })

  it('shows empty banner when filteredApps is empty', () => {
    const appsStore = useAppsStore()
    appsStore.filteredApps = []

    const wrapper = mount(Apps, {
      global: {
        plugins: [pinia],
        mocks: {
          $gettext: (key) => key,
        },
        stubs: {
          AppFilter: { template: '<div />' },
          AppDetail: { template: '<div />' },
          BannerInfo: {
            template: '<div class="empty-banner">{{ message }}</div>',
            props: ['message'],
          },
          Login: { template: '<div />' },
          Pagination: { template: '<div />' },
        },
      },
    })

    expect(wrapper.find('.empty-banner').text()).toBe(
      'There are no items to show.',
    )
  })
})
