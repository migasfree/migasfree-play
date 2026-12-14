<template>
  <AppFilter />

  <template v-if="filteredApps.length > 0">
    <Transition name="fade-page" mode="out-in">
      <div :key="currentPage" class="row q-col-gutter-md q-mb-md">
        <AppDetail
          v-for="item in paginatedItems"
          :key="item.id"
          :icon="item.icon || ''"
          :name="item.name || ''"
          :category="item.category?.name || ''"
          :score="item.score"
          :description="item.description || ''"
          :packages="item.packages_to_install || []"
          :level="item.level?.id || 'U'"
          @openlogin="openLogin"
        />
      </div>
    </Transition>

    <Pagination
      v-model="currentPage"
      class="justify-center"
      :total="filteredApps.length"
      :page-changed="pageChanged"
    />
  </template>

  <BannerInfo v-else :message="$gettext('There are no items to show.')" />

  <Login :value="showLogin" @closed="showLogin = !showLogin" />
</template>

<script setup>
import { ref } from 'vue'
import { storeToRefs } from 'pinia'

import AppFilter from 'components/AppFilter.vue'
import AppDetail from 'components/AppDetail.vue'
import BannerInfo from 'components/BannerInfo.vue'
import Login from 'components/Login.vue'
import Pagination from 'components/Pagination.vue'

import { useAppsStore } from 'src/stores/apps'
import { usePagination } from 'src/composables/usePagination'

const appsStore = useAppsStore()

const { filteredApps } = storeToRefs(appsStore)
const showLogin = ref(false)

const { paginatedItems, pageChanged, currentPage } = usePagination(filteredApps)

const openLogin = () => {
  showLogin.value = true
}
</script>
