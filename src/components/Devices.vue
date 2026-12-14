<template>
  <DeviceFilter />

  <template v-if="filteredDevices.length > 0">
    <div class="row q-col-gutter-md q-mb-md">
      <DeviceDetail
        v-for="item in paginatedItems"
        :id="item.name"
        :key="item.id"
        :name="name(item)"
        :alternative-name="alternativeName(item)"
        :connection="item.connection?.name || ''"
        :description="description(item.data)"
        :ip="ipAddress(item.data)"
        :logical="item.logical"
      />
    </div>

    <Pagination
      v-model="currentPage"
      class="justify-center"
      :total="filteredDevices.length"
      :page-changed="pageChanged"
    />
  </template>

  <BannerInfo v-else :message="$gettext('There are no items to show.')" />
</template>

<script setup>
import { storeToRefs } from 'pinia'

import BannerInfo from 'components/BannerInfo.vue'
import DeviceFilter from 'components/DeviceFilter.vue'
import DeviceDetail from 'components/DeviceDetail.vue'
import Pagination from 'components/Pagination.vue'

import { useDevicesStore } from 'src/stores/devices'
import { usePagination } from 'src/composables/usePagination'

const devicesStore = useDevicesStore()

const { filteredDevices } = storeToRefs(devicesStore)

const { paginatedItems, pageChanged, currentPage } =
  usePagination(filteredDevices)

const name = (item) => {
  return (
    item.data?.NAME ||
    `${item.model?.manufacturer?.name || ''} ${item.model?.name || ''}`.trim()
  )
}

const alternativeName = (item) => {
  return item.data && 'NAME' in item.data
    ? `${item.model?.manufacturer?.name || ''} ${item.model?.name || ''}`.trim()
    : ''
}

const ipAddress = (value) => {
  return value?.IP || ''
}

const description = (value) => {
  return value?.LOCATION || ''
}
</script>
