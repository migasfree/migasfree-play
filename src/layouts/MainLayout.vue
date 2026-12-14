<template>
  <div>
    <a href="#main" class="skip-link">{{ $gettext('Skip to content') }}</a>
    <q-layout view="lHh Lpr lFf">
      <q-header class="glass-header print-hide">
        <q-toolbar>
          <q-btn
            ref="sync"
            flat
            round
            :icon="appIcon('synchronize')"
            size="16px"
            padding="8px"
            class="q-mr-md sync-btn-primary"
            color="primary"
            :loading="isRunningCommand"
            :disabled="isRunningCommand"
            :aria-label="$gettext('Synchronize Computer')"
            @click="synchronize"
          >
            <q-tooltip>{{ $gettext('Synchronize Computer') }}</q-tooltip>
            <template #loading>
              <q-spinner color="white" />
            </template>
          </q-btn>
          <q-btn
            v-if="showComputerLink"
            stretch
            flat
            :label="computerText"
            :href="link"
            type="a"
            target="_blank"
            rel="noopener noreferrer"
            no-caps
            size="21px"
          >
            <q-tooltip>{{ $gettext('View Computer') }}</q-tooltip>
          </q-btn>
          <q-toolbar-title v-else
            >{{ computerText
            }}<q-tooltip>{{ computerText }}</q-tooltip></q-toolbar-title
          >

          <q-space />

          <Menu />
        </q-toolbar>
      </q-header>

      <q-page-container
        id="main"
        :class="{ 'page-transitioning': isFiltering }"
        tabindex="-1"
      >
        <!-- Registration Banner -->
        <q-banner
          v-if="!isRegistered"
          class="bg-warning text-white q-py-sm q-px-lg text-weight-bold shadow-4"
        >
          <template #avatar>
            <q-icon :name="appIcon('register')" size="sm" />
          </template>
          {{
            $gettext(
              'This computer is not registered on the server. Please register to access all features.',
            )
          }}
          <template #action>
            <q-btn
              flat
              color="white"
              :label="$gettext('Register Now')"
              class="text-weight-bolder"
              @click="openRegister"
            />
          </template>
        </q-banner>
        <div :class="{ 'jump-fade-animation': isJumpScrolled }">
          <router-view />
        </div>
        <div id="bottom" class="q-py-xs"></div>

        <q-page-scroller
          position="bottom-right"
          reverse
          :offset="[18, 18]"
          :scroll-offset="300"
          class="print-hide"
        >
          <q-btn
            fab
            :icon="appIcon('down')"
            color="primary"
            class="glass-fab"
            :aria-label="$gettext('Scroll to bottom')"
            @click.stop.prevent="triggerScrollJump('#bottom')"
          />
        </q-page-scroller>

        <q-page-scroller
          position="bottom-right"
          :offset="[18, 18]"
          :scroll-offset="300"
          class="print-hide"
        >
          <q-btn
            fab
            :icon="appIcon('up')"
            color="primary"
            class="glass-fab"
            :aria-label="$gettext('Scroll to top')"
            @click.stop.prevent="triggerScrollJump('#main')"
          />
        </q-page-scroller>
      </q-page-container>
    </q-layout>

    <Register :value="showRegister" @closed="showRegister = false" />
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onUnmounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { storeToRefs } from 'pinia'
import { useGettext } from 'vue3-gettext'
import { useMeta } from 'quasar'

import { appName } from 'config/app.conf'
import Menu from 'components/Menu.vue'
import Register from 'components/Register.vue'

import { appIcon } from 'src/composables/element'
import { useComputerStore } from 'src/stores/computer'
import { useExecutionsStore } from 'src/stores/executions'
import { usePreferencesStore } from 'src/stores/preferences'
import { useProgramStore } from 'src/stores/program'
import { useUiStore } from 'src/stores/ui'
import { useCommand } from 'src/composables/useCommand'

const showRegister = ref(false)

const route = useRoute()
const router = useRouter()
const { $gettext } = useGettext()

const computerStore = useComputerStore()
const executionsStore = useExecutionsStore()
const preferencesStore = usePreferencesStore()
const programStore = useProgramStore()
const uiStore = useUiStore()
const { isUpdating: isFiltering } = storeToRefs(uiStore)
const { isInitialized } = storeToRefs(programStore)

const isJumpScrolled = ref(false)

const triggerScrollJump = (target) => {
  isJumpScrolled.value = true
  uiStore.scrollToElement(target)
  setTimeout(() => {
    isJumpScrolled.value = false
  }, 800)
}

const { cid, name, link, isRegistered } = storeToRefs(computerStore)
const { isRunningCommand } = storeToRefs(executionsStore)
const { showApps, showSyncDetails, showComputerLink } =
  storeToRefs(preferencesStore)

const { buildMigasfreeCommand } = useCommand()

useMeta({ titleTemplate: (title) => `${title} | ${appName}` })

const openRegister = () => {
  showRegister.value = true
}

const computerText = computed(() => {
  return cid.value ? `${name.value} (CID-${cid.value})` : name.value
})

let isSyncPending = false

const executeSync = () => {
  if (isRunningCommand.value) return

  uiStore.notifyInfo($gettext('Synchronizing...'))

  if (showSyncDetails.value && route.name !== 'details')
    router.push({ name: 'details' })

  const cmd = buildMigasfreeCommand('sync')

  executionsStore.run({
    cmd,
    text: $gettext('Synchronization'),
    icon: appIcon('sync'),
  })
}

const synchronize = () => {
  if (isRunningCommand.value) return

  if (!isInitialized.value) {
    if (isSyncPending) return
    isSyncPending = true

    const unwatch = watch(isInitialized, (ready) => {
      if (ready) {
        unwatch()
        isSyncPending = false
        executeSync()
      }
    })
  } else {
    executeSync()
  }
}

if (!showApps.value && (route.path === '/' || route.name === 'apps')) {
  router.push({ name: 'details' })
}

let syncIntervalId = null
let removeTriggerSyncListener = null

onMounted(async () => {
  const syncAfterStart = await window.electronAPI.getSyncAfterStart()

  if (syncAfterStart) {
    synchronize()
  }

  syncIntervalId = setInterval(synchronize, 24 * 60 * 60 * 1000)

  if (window.electronAPI.onTriggerSync) {
    removeTriggerSyncListener = window.electronAPI.onTriggerSync(() => {
      if (!isRunningCommand.value) {
        synchronize()
      }
    })
  }
})

onUnmounted(() => {
  if (syncIntervalId) {
    clearInterval(syncIntervalId)
    syncIntervalId = null
  }
  if (typeof removeTriggerSyncListener === 'function') {
    removeTriggerSyncListener()
    removeTriggerSyncListener = null
  }
})
</script>

<style lang="scss">
@media print {
  .print-hide {
    display: none !important;
  }
}

.skip-link {
  position: absolute;
  top: -40px;
  left: 0;
  background: var(--brand-primary);
  color: white;
  padding: 8px;
  z-index: 9999;
  text-decoration: none;
  border-radius: 0 0 5px 0;
  transition: top 0.2s ease;

  &:focus {
    top: 0;
  }
}

.sync-btn-primary {
  background: rgba(var(--q-primary-rgb), 0.8) !important;
  backdrop-filter: blur(4px);
  border: 1px solid rgba(255, 255, 255, 0.2);
  color: white !important;
  transition: all 0.3s ease;

  &:hover {
    transform: scale(1.05);
    background: var(--q-primary) !important;
    box-shadow: 0 4px 15px rgba(var(--q-primary-rgb), 0.4);
    color: white !important;
  }
}

.body--dark .sync-btn-primary {
  background: rgba(var(--q-accent-rgb), 0.15) !important;
  color: var(--q-accent) !important;
  border-color: rgba(var(--q-accent-rgb), 0.2);

  &:hover {
    background: rgba(var(--q-accent-rgb), 0.25) !important;
    box-shadow: 0 4px 15px rgba(var(--q-accent-rgb), 0.1);
  }
}

.glass-fab {
  backdrop-filter: blur(4px);
  border: 1px solid rgba(255, 255, 255, 0.2);
  box-shadow: 0 8px 32px rgba(0, 0, 0, 0.15) !important;
  transition: all 0.3s ease !important;

  &:hover {
    transform: scale(1.1) translateY(-2px);
    box-shadow: 0 12px 40px rgba(0, 0, 0, 0.25) !important;
  }
}
</style>
