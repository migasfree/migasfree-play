import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import SearchableListCard from 'src/components/SearchableListCard.vue'

vi.mock('vue3-gettext', () => ({
  useGettext: () => ({
    $gettext: (msg) => msg,
  }),
}))

vi.mock('components/CopyButton.vue', () => ({
  default: { props: ['text'], template: '<button class="copy-btn" />' },
}))

const stubs = {
  'q-card': { template: '<div><slot /></div>' },
  'q-card-section': { template: '<div><slot /></div>' },
  'q-icon': { template: '<i />' },
  'q-badge': { template: '<span class="badge"><slot /></span>' },
  'q-input': {
    props: ['modelValue'],
    emits: ['update:modelValue'],
    template:
      '<input :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
  },
  'q-btn': { template: '<button @click="$emit(\'click\')" />' },
  'q-virtual-scroll': {
    props: ['items'],
    template:
      '<div class="vscroll"><div v-for="(item, idx) in items" :key="idx"><slot :item="item" /></div></div>',
  },
  CopyButton: { props: ['text'], template: '<button class="copy-btn" />' },
}

describe('SearchableListCard', () => {
  it('renders total count when search is empty and filtered/total when searching', async () => {
    const wrapper = mount(SearchableListCard, {
      props: {
        title: 'Software Inventory',
        icon: 'mdi-package',
        searchAriaLabel: 'Search software',
        totalCount: 10,
        filteredCount: 10,
        items: ['firefox', 'vlc'],
        copyText: 'firefox\nvlc',
        search: '',
      },
      slots: {
        item: '<template #item="{ item }"><span class="row-item">{{ item }}</span></template>',
      },
      global: { stubs },
    })

    expect(wrapper.find('.badge').text().trim()).toBe('10')
    expect(wrapper.findAll('.row-item')).toHaveLength(2)

    await wrapper.setProps({ search: 'fire', filteredCount: 1 })
    expect(wrapper.find('.badge').text().replace(/\s+/g, ' ').trim()).toBe(
      '1 / 10',
    )
  })

  it('shows empty state when filteredCount is 0', () => {
    const wrapper = mount(SearchableListCard, {
      props: {
        title: 'Software Inventory',
        icon: 'mdi-package',
        searchAriaLabel: 'Search software',
        totalCount: 5,
        filteredCount: 0,
        items: [],
        copyText: '',
        search: 'zzz',
      },
      global: { stubs },
    })

    expect(wrapper.text()).toContain('No results found')
  })
})
