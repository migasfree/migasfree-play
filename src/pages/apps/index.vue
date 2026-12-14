<template>
  <q-page padding>
    <PageLayout
      :title="$gettext('Apps')"
      :icon="appIcon('apps')"
      :count="filteredApps.length"
      :total-count="apps.length"
      :loading="isUpdating"
      @sync="sync"
    >
      <template #content>
        <Apps />
      </template>
    </PageLayout>
  </q-page>
</template>

<script setup>
import { storeToRefs } from 'pinia'
import { onMounted } from 'vue'
import { useGettext } from 'vue3-gettext'
import { useMeta } from 'quasar'

import Apps from 'components/Apps.vue'
import PageLayout from 'components/PageLayout.vue'

import { useAppsStore } from 'src/stores/apps'
import { useFiltersStore } from 'src/stores/filters'
import { usePackagesStore } from 'src/stores/packages'
import { usePageSync } from 'src/composables/usePageSync'
import { appIcon } from 'src/composables/element'

const { $gettext } = useGettext()

const appsStore = useAppsStore()
const filtersStore = useFiltersStore()
const packagesStore = usePackagesStore()

const { apps, filteredApps } = storeToRefs(appsStore)

useMeta({ title: $gettext('Apps') })

const { isUpdating, sync } = usePageSync(async () => {
  await Promise.all([
    appsStore.loadApps(),
    filtersStore.setCategories(),
    packagesStore.setAvailablePackages(),
  ])
  await packagesStore.setInstalledPackages(appsStore.getAppsPackages)
})

onMounted(() => {
  if (!appsStore.hasLoaded) {
    sync()
  }
})
</script>
