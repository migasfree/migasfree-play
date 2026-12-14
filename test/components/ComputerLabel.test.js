import { describe, it, expect, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import ComputerLabel from 'src/components/ComputerLabel.vue'

vi.mock('vue3-gettext', () => ({
  useGettext: () => ({
    $gettext: (msg) => msg,
  }),
}))

const stubs = {
  'q-separator': { template: '<hr />' },
  'q-icon': { template: '<i />' },
  'q-btn': {
    props: ['label'],
    emits: ['click'],
    template:
      '<button class="print-btn" @click="$emit(\'click\')">{{ label }}</button>',
  },
  'qrcode-vue': {
    props: ['value', 'renderAs'],
    template: '<svg class="qr-mock" :data-value="value" />',
  },
}

describe('ComputerLabel', () => {
  it('renders a single printable label with computer details and calls window.print()', async () => {
    const originalPrint = window.print
    const printSpy = vi.fn()
    window.print = printSpy

    const wrapper = mount(ComputerLabel, {
      props: {
        name: 'workstation-01',
        computerId: 'CID-42',
        uuid: '1234-5678',
        host: 'migasfree.example.org',
        helpdesk: 'Support 555',
        qrCode: '{"model":"computer","id":42,"server":"migasfree.example.org"}',
      },
      global: { stubs },
    })

    expect(wrapper.findAll('#printable-label')).toHaveLength(1)
    expect(wrapper.text()).toContain('workstation-01')
    expect(wrapper.text()).toContain('CID-42')
    expect(wrapper.text()).toContain('1234-5678')
    expect(wrapper.text()).toContain('migasfree.example.org')
    expect(wrapper.text()).toContain('Support 555')

    await wrapper.find('.print-btn').trigger('click')
    expect(printSpy).toHaveBeenCalledTimes(1)

    window.print = originalPrint
  })
})
