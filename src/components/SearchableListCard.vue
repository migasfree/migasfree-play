<template>
  <q-card unelevated class="glass-card">
    <q-card-section class="q-pa-md">
      <div class="row items-center justify-between q-mb-md">
        <h2 class="text-overline text-primary section-header q-ma-none">
          <q-icon :name="icon" :size="iconSize" class="q-mr-xs" />
          {{ title }}
          <q-badge
            color="primary"
            transparent
            align="top"
            class="q-ml-sm text-weight-bold"
          >
            <template v-if="search">
              {{ filteredCount }} / {{ totalCount }}
            </template>
            <template v-else>
              {{ totalCount }}
            </template>
          </q-badge>
        </h2>

        <div class="row q-gutter-x-sm items-center">
          <q-input
            v-model="search"
            :placeholder="$gettext('Search...')"
            dense
            filled
            class="search-input"
            :aria-label="searchAriaLabel"
          >
            <template #prepend>
              <q-icon :name="appIcon('search')" size="xs" />
            </template>
            <template v-if="search" #append>
              <q-btn
                flat
                round
                dense
                size="xs"
                :icon="appIcon('close')"
                :aria-label="$gettext('Clear search')"
                @click="search = ''"
              />
            </template>
          </q-input>
          <CopyButton :text="copyText" flat size="sm" class="action-btn" />
        </div>
      </div>

      <div class="list-container rounded-borders q-pa-sm">
        <q-virtual-scroll :class="listClass" :items="items">
          <template #default="{ item }">
            <slot name="item" :item="item" />
          </template>
        </q-virtual-scroll>
        <div v-if="filteredCount === 0" class="text-center text-muted q-py-lg">
          <q-icon
            :name="appIcon('search_off')"
            size="md"
            class="q-mb-sm opacity-40"
          />
          <div>{{ $gettext('No results found') }}</div>
        </div>
      </div>
    </q-card-section>
  </q-card>
</template>

<script setup>
import { useGettext } from 'vue3-gettext'

import CopyButton from 'components/CopyButton.vue'
import { appIcon } from 'src/composables/element'

const { $gettext } = useGettext()

defineProps({
  title: {
    type: String,
    required: true,
  },
  icon: {
    type: String,
    required: true,
  },
  iconSize: {
    type: String,
    default: '14px',
  },
  searchAriaLabel: {
    type: String,
    required: true,
  },
  totalCount: {
    type: Number,
    required: true,
  },
  filteredCount: {
    type: Number,
    required: true,
  },
  items: {
    type: Array,
    required: true,
  },
  copyText: {
    type: String,
    required: true,
  },
  listClass: {
    type: String,
    default: 'scroll-list-md',
  },
})

const search = defineModel('search', {
  type: String,
  default: '',
})
</script>

<style lang="scss" scoped>
.section-header {
  display: flex;
  align-items: center;
  font-weight: 700;
  letter-spacing: 0.1em;
}

.list-container {
  background: rgba(0, 0, 0, 0.03);
  border: 1px solid rgba(0, 0, 0, 0.05);
}

.scroll-list-md {
  height: 300px;
}

.scroll-list-sm {
  height: 250px;
}

.search-input {
  width: 240px;
  :deep(.q-field__control) {
    border-radius: 8px;
  }
}

.action-btn {
  transition:
    transform 0.2s ease,
    box-shadow 0.2s ease;
  &:hover {
    transform: translateY(-2px);
  }
  &:active {
    transform: translateY(0);
  }
}

.body--dark {
  .list-container {
    background: rgba(255, 255, 255, 0.03);
    border-color: rgba(255, 255, 255, 0.05);
  }
}
</style>
