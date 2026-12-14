<template>
  <div class="info-page-container">
    <!-- App Header & Identification -->
    <div class="row q-col-gutter-md q-mb-xl justify-center print-hide">
      <div class="col-12 text-center">
        <div class="row items-center justify-center q-gutter-x-lg">
          <img
            width="80"
            src="img/migasfree-play.svg"
            class="app-logo-img"
            :alt="$gettext('migasfree logo')"
          />
          <div class="text-left">
            <h1 class="text-h4 text-weight-bolder q-my-none">
              {{ app.name }}
            </h1>
            <div class="text-subtitle2 text-muted q-mt-xs">
              {{ app.version }}
            </div>
          </div>
        </div>
        <p
          class="text-body1 text-muted q-mt-lg q-mb-none max-width-600 q-mx-auto line-height-1-6"
        >
          {{ $gettext(app.description) }}
        </p>
        <div class="text-center q-mt-md text-caption text-muted print-hide">
          {{ app.copyright }} • {{ app.author }}
        </div>
      </div>
    </div>

    <!-- Main Grid -->
    <div class="row q-col-gutter-md">
      <!-- Left Column: System & Hardware -->
      <div class="col-12 col-md-8 print-hide">
        <div class="row q-col-gutter-md">
          <!-- User & Sync -->
          <div class="col-12 col-sm-6">
            <q-card unelevated class="glass-card card-stretch">
              <q-card-section class="q-pa-md">
                <h2 class="text-overline text-primary q-mb-sm section-header">
                  <q-icon :name="appIcon('sync')" size="14px" class="q-mr-xs" />
                  {{ $gettext('Synchronization') }}
                </h2>
                <q-list dense>
                  <InfoItem
                    :icon="appIcon('user')"
                    :label="user"
                    class="q-py-xs"
                  />
                  <InfoItem :icon="appIcon('clock')" class="q-py-xs">
                    <DateView :value="syncEndDate" />
                  </InfoItem>
                </q-list>
              </q-card-section>
            </q-card>
          </div>

          <!-- Connection -->
          <div class="col-12 col-sm-6">
            <q-card unelevated class="glass-card card-stretch">
              <q-card-section class="q-pa-md">
                <h2 class="text-overline text-primary q-mb-sm section-header">
                  <q-icon
                    :name="techIcon('network')"
                    size="14px"
                    class="q-mr-xs"
                  />
                  {{ $gettext('Migasfree Data') }}
                </h2>
                <q-list dense>
                  <InfoItem
                    :icon="appIcon('server')"
                    :label="`${host} (${serverVersion})`"
                    class="q-py-xs"
                  />
                  <InfoItem
                    :icon="techIcon('computer')"
                    :label="client"
                    class="q-py-xs"
                  />
                  <InfoItem
                    :icon="appIcon('organization')"
                    :label="organization"
                    :show="!!organization"
                    class="q-py-xs"
                  />
                  <InfoItem
                    :icon="modelIcon('projects')"
                    :label="project"
                    :show="!!project"
                    class="q-py-xs"
                  />
                  <InfoItem
                    :icon="appIcon('cid')"
                    :label="computerId"
                    class="q-py-xs"
                  >
                    <template v-if="!isRegistered" #append>
                      <q-icon
                        :name="appIcon('warning')"
                        color="warning"
                        size="xs"
                        class="q-ml-sm cursor-pointer"
                      >
                        <q-tooltip>
                          {{ $gettext('Computer not registered') }}
                        </q-tooltip>
                      </q-icon>
                    </template>
                  </InfoItem>
                  <InfoItem
                    :icon="statusIcon"
                    :label="statusText"
                    class="q-py-xs"
                  />
                </q-list>
              </q-card-section>
            </q-card>
          </div>

          <!-- Hardware -->
          <div v-if="data && 'product' in data" class="col-12 col-sm-6">
            <q-card unelevated class="glass-card card-stretch">
              <q-card-section class="q-pa-md">
                <h2 class="text-overline text-primary q-mb-sm section-header">
                  <q-icon :name="techIcon('cpu')" size="14px" class="q-mr-xs" />
                  {{ $gettext('Hardware') }}
                </h2>
                <q-list dense>
                  <InfoItem
                    :icon="productIcon"
                    :label="data.product"
                    class="q-py-xs"
                  />
                  <InfoItem :icon="cpuIcon" :label="data.cpu" class="q-py-xs" />
                  <InfoItem
                    :icon="techIcon('ram')"
                    :label="computerRam"
                    class="q-py-xs"
                  />
                  <InfoItem
                    :icon="techIcon('disk')"
                    :label="computerStorage"
                    class="q-py-xs"
                  />
                </q-list>
              </q-card-section>
            </q-card>
          </div>

          <!-- Network -->
          <div v-if="data && 'mac_address' in data" class="col-12 col-sm-6">
            <q-card unelevated class="glass-card card-stretch">
              <q-card-section class="q-pa-md">
                <h2 class="text-overline text-primary q-mb-sm section-header">
                  <q-icon
                    :name="techIcon('network')"
                    size="14px"
                    class="q-mr-xs"
                  />
                  {{ $gettext('Network Data') }}
                </h2>
                <q-list dense>
                  <InfoItem
                    :icon="appIcon('domain')"
                    :label="data.fqdn || name"
                    class="q-py-xs"
                  />
                  <InfoItem
                    :icon="techIcon('ip')"
                    :label="networkLabel"
                    class="q-py-xs"
                  />
                  <InfoItem
                    :icon="techIcon('mac')"
                    :label="computerMac"
                    class="q-py-xs"
                  />
                </q-list>
              </q-card-section>
            </q-card>
          </div>

          <!-- Assigned Attributes -->
          <div v-if="assignedAttributes.length > 0" class="col-12">
            <q-card unelevated class="glass-card">
              <q-card-section class="q-pa-md">
                <div class="row items-center justify-between q-mb-md">
                  <h2
                    class="text-overline text-primary section-header q-ma-none"
                  >
                    <q-icon name="mdi-pound" size="18px" class="q-mr-xs" />
                    {{ $gettext('Assigned Attributes') }}
                    <q-badge
                      color="primary"
                      transparent
                      align="top"
                      class="q-ml-sm text-weight-bold"
                    >
                      <template v-if="attrSearch">
                        {{ filteredAttributes.length }} /
                        {{ assignedAttributes.length }}
                      </template>
                      <template v-else>
                        {{ assignedAttributes.length }}
                      </template>
                    </q-badge>
                  </h2>

                  <div class="row q-gutter-x-sm items-center">
                    <q-input
                      v-model="attrSearch"
                      :placeholder="$gettext('Search...')"
                      dense
                      filled
                      class="search-input"
                      :aria-label="$gettext('Search assigned attributes')"
                    >
                      <template #prepend>
                        <q-icon :name="appIcon('search')" size="xs" />
                      </template>
                      <template v-if="attrSearch" #append>
                        <q-btn
                          flat
                          round
                          dense
                          size="xs"
                          :icon="appIcon('close')"
                          :aria-label="$gettext('Clear search')"
                          @click="attrSearch = ''"
                        />
                      </template>
                    </q-input>
                    <CopyButton
                      :text="attributesText"
                      flat
                      size="sm"
                      class="action-btn"
                    />
                  </div>
                </div>

                <div class="inventory-container rounded-borders q-pa-sm">
                  <q-virtual-scroll
                    class="attributes-scroll-list"
                    :items="chunkedAttributes"
                  >
                    <template #default="{ item: rowAttrs }">
                      <div class="row q-col-gutter-sm q-py-xs">
                        <div
                          v-for="attr in rowAttrs"
                          :key="attr.id"
                          class="col-12 col-sm-4 flex justify-start items-center q-py-xs"
                        >
                          <div
                            v-if="attr.property_att?.prefix"
                            class="attr-badge"
                          >
                            <span class="attr-prefix">{{
                              attr.property_att.prefix
                            }}</span>
                            <span class="attr-value">{{ attr.value }}</span>
                          </div>
                          <div v-else class="attr-single-value">
                            {{ attr.value }}
                          </div>

                          <!-- Geolocation marker with coordinates tooltip -->
                          <q-icon
                            v-if="
                              attr.latitude !== null &&
                              attr.latitude !== undefined &&
                              attr.longitude !== null &&
                              attr.longitude !== undefined
                            "
                            name="mdi-map-marker"
                            color="negative"
                            size="16px"
                            class="q-ml-xs cursor-pointer animate-bounce"
                          >
                            <q-tooltip>
                              {{ $gettext('Coordinates:') }}
                              {{ attr.latitude }}, {{ attr.longitude }}
                            </q-tooltip>
                          </q-icon>
                        </div>
                      </div>
                    </template>
                  </q-virtual-scroll>
                  <div
                    v-if="filteredAttributes.length === 0"
                    class="text-center text-muted q-py-lg"
                  >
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
          </div>

          <!-- Software Inventory (Full Width in Grid) -->
          <div v-if="inventory.length > 0" class="col-12">
            <q-card unelevated class="glass-card">
              <q-card-section class="q-pa-md">
                <div class="row items-center justify-between q-mb-md">
                  <h2
                    class="text-overline text-primary section-header q-ma-none"
                  >
                    <q-icon
                      :name="appIcon('software')"
                      size="14px"
                      class="q-mr-xs"
                    />
                    {{ $gettext('Software Inventory') }}
                    <q-badge
                      color="primary"
                      transparent
                      align="top"
                      class="q-ml-sm text-weight-bold"
                    >
                      <template v-if="search">
                        {{ filteredInventory.length }} / {{ inventory.length }}
                      </template>
                      <template v-else>
                        {{ inventory.length }}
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
                      :aria-label="$gettext('Search software inventory')"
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
                    <CopyButton
                      :text="inventoryText"
                      flat
                      size="sm"
                      class="action-btn"
                    />
                  </div>
                </div>

                <div class="inventory-container rounded-borders q-pa-sm">
                  <q-virtual-scroll
                    class="inventory-list"
                    :items-size="filteredInventory.length"
                    :items="filteredInventory"
                  >
                    <template #default="{ item }">
                      <q-item dense class="inventory-item">
                        <q-item-section>
                          <q-item-label class="text-body2">{{
                            item
                          }}</q-item-label>
                        </q-item-section>
                      </q-item>
                    </template>
                  </q-virtual-scroll>
                  <div
                    v-if="filteredInventory.length === 0"
                    class="text-center text-muted q-py-lg"
                  >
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
          </div>
        </div>
      </div>

      <!-- Right Column: Identity Label -->
      <div class="col-12 col-md-4">
        <div class="sticky-top">
          <div class="label-container flex flex-center">
            <!-- The Actual Label (80x50mm optimized) -->
            <div id="printable-label" class="physical-label shadow-10">
              <header
                class="label-header row no-wrap items-center justify-between q-px-md q-py-sm"
              >
                <div class="row no-wrap items-center">
                  <div class="label-logo-bg q-mr-sm flex flex-center">
                    <img
                      alt="Migasfree logo"
                      src="img/migasfree-play.svg"
                      class="label-logo"
                    />
                  </div>
                  <div class="column">
                    <div
                      class="text-subtitle2 text-weight-bolder text-primary line-height-1"
                    >
                      migasfree
                    </div>
                    <div
                      class="label-subtitle uppercase letter-spacing-1 text-weight-bold text-grey-7"
                    >
                      {{ $gettext('Identification') }}
                    </div>
                  </div>
                </div>
                <div class="qr-label-container flex flex-center q-pa-xs">
                  <qrcode-vue :value="qrCode" :size="72" level="L" />
                </div>
              </header>

              <q-separator class="label-divider" />

              <section class="label-body q-px-md q-py-md">
                <div class="row items-baseline no-wrap q-mb-md">
                  <div
                    class="text-h6 text-weight-bolder ellipsis q-mr-sm line-height-1"
                  >
                    {{ name }}
                  </div>
                  <div class="text-overline text-grey-7 text-no-wrap">
                    {{ computerId }}
                  </div>
                </div>

                <div class="q-mb-md">
                  <div class="label-overline-small text-grey-6">
                    {{ $gettext('UUID') }}
                  </div>
                  <div class="label-uuid text-weight-bold text-mono">
                    {{ uuid }}
                  </div>
                </div>

                <div class="row no-wrap items-center">
                  <q-icon
                    :name="techIcon('network')"
                    size="14px"
                    color="primary"
                    class="q-mr-sm"
                  />
                  <div class="label-server text-weight-bold text-grey-8">
                    {{ host }}
                  </div>
                </div>
              </section>

              <footer class="label-footer q-px-md q-py-sm text-center">
                <div class="label-helpdesk text-weight-bolder text-primary">
                  {{ helpdesk }}
                </div>
              </footer>
            </div>
          </div>

          <!-- Hint & Print Button -->
          <div class="text-center q-mt-lg print-hide">
            <q-btn
              unelevated
              color="primary"
              :label="$gettext('Print Label')"
              :icon="techIcon('printer')"
              class="q-mb-md action-btn"
              @click="printLabel"
            />
            <div class="opacity-60 flex flex-center">
              <q-icon
                :name="appIcon('info_outline')"
                size="14px"
                class="q-mr-xs"
              />
              <span class="text-caption">
                {{
                  $gettext('Label size optimized for 80x50mm thermal printers.')
                }}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
  <Teleport to="body">
    <div class="print-container hidden-print">
      <div class="print-card-content">
        <div class="row no-wrap items-center justify-between q-px-md q-py-sm">
          <div class="row no-wrap items-center">
            <img
              alt="Migasfree logo"
              src="img/migasfree-play.svg"
              class="q-mr-sm"
              width="36"
              height="36"
            />
            <div class="column">
              <div class="text-subtitle2 text-weight-bolder text-black">
                migasfree
              </div>
              <div
                class="label-subtitle uppercase letter-spacing-1 text-weight-bold text-grey-7"
              >
                {{ $gettext('Identification') }}
              </div>
            </div>
          </div>
          <qrcode-vue :value="qrCode" :size="100" level="L" render-as="svg" />
        </div>

        <hr class="print-separator" />

        <div class="q-px-md q-py-sm">
          <div class="row items-baseline no-wrap q-mb-xs">
            <span class="text-subtitle1 text-weight-bolder text-black q-mr-sm">
              {{ name }}
            </span>
            <span class="text-caption text-grey-8">{{ computerId }}</span>
          </div>

          <div class="q-mb-xs">
            <div class="label-overline text-grey-8">{{ $gettext('UUID') }}</div>
            <div class="label-uuid text-weight-bold text-black">
              {{ uuid }}
            </div>
          </div>

          <div class="row no-wrap items-center">
            <span class="label-server text-weight-medium text-grey-9">
              {{ host }}
            </span>
          </div>
        </div>

        <hr class="print-separator" />

        <div class="text-center q-py-xs q-px-md">
          <span class="label-helpdesk text-weight-bold text-black">
            {{ helpdesk }}
          </span>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<script setup>
import { ref, computed } from 'vue'
import { storeToRefs } from 'pinia'
import { useGettext } from 'vue3-gettext'

import QrcodeVue from 'qrcode.vue'
import CopyButton from 'components/CopyButton.vue'
import DateView from 'components/DateView.vue'
import InfoItem from 'components/InfoItem.vue'

import { useComputerStore } from 'src/stores/computer'
import { usePackagesStore } from 'src/stores/packages'
import { useServerStore } from 'src/stores/server'
import {
  appIcon,
  techIcon,
  elementIcon,
  productIcon as getProductIcon,
  cpuIcon as getCpuIcon,
  modelIcon,
  useElement,
} from 'src/composables/element'

import app from '../../package.json'

const { $gettext } = useGettext()

const { computerStatus } = useElement()
const computerStore = useComputerStore()
const packagesStore = usePackagesStore()
const serverStore = useServerStore()

const search = ref('')

const {
  cid,
  data,
  user,
  mask,
  network,
  project,
  name,
  uuid,
  helpdesk,
  ip,
  isRegistered,
  assignedAttributes,
} = storeToRefs(computerStore)
const { inventory } = storeToRefs(packagesStore)

const attrSearch = ref('')

const filteredAttributes = computed(() => {
  const query = (attrSearch.value ?? '').toLowerCase()
  if (!query) return assignedAttributes.value

  return assignedAttributes.value.filter((attr) => {
    const prefix = (attr.property_att?.prefix ?? '').toLowerCase()
    const name = (attr.property_att?.name ?? '').toLowerCase()
    const val = (attr.value ?? '').toLowerCase()
    return prefix.includes(query) || name.includes(query) || val.includes(query)
  })
})

const chunkedAttributes = computed(() => {
  const chunks = []
  const attrs = filteredAttributes.value
  for (let i = 0; i < attrs.length; i += 3) {
    chunks.push(attrs.slice(i, i + 3))
  }
  return chunks
})

const attributesText = computed(() => {
  return JSON.stringify(filteredAttributes.value, null, 2)
})

const {
  host,
  serverVersion,
  organization,
  clientVersion: client,
} = storeToRefs(serverStore)

const bytesToGigas = (value) => {
  return (value / 1024 / 1024 / 1024).toFixed(1)
}

const filteredInventory = computed(() => {
  const query = (search.value ?? '').toLowerCase()

  if (!query) return inventory.value

  return inventory.value.filter((item) => item.toLowerCase().includes(query))
})

const syncEndDate = computed(() =>
  data.value && 'sync_end_date' in data.value ? data.value.sync_end_date : '',
)

const computerRam = computed(() =>
  data.value && 'ram' in data.value
    ? `${bytesToGigas(data.value.ram)} GB RAM`
    : '',
)

const computerStorage = computed(() => {
  const { storage, disks } = data.value || {}

  return storage
    ? `${bytesToGigas(storage)} GB (${disks} ${$gettext('disks')})`
    : ''
})

const computerMac = computed(() => {
  if (!data.value?.mac_address) return ''

  return data.value.mac_address
    .match(/.{1,12}/g)
    .map((chunk) => chunk.replace(/(.{2})/g, '$1:').slice(0, -1))
    .join(', ')
})

const networkLabel = computed(() => {
  const ipAddr = ip.value || data.value?.ip_address || ''
  const m = mask.value || ''
  const n = network.value || ''

  let label = ipAddr
  if (m) label += ` / ${m}`
  if (n) label += ` (${n})`

  return label
})

const computerId = computed(() => `CID-${cid.value ?? '?'}`)

const productIcon = computed(() => getProductIcon(data.value?.product_system))

const cpuIcon = computed(() => getCpuIcon(data.value?.architecture))

const statusIcon = computed(() => elementIcon(data.value?.status))

const statusText = computed(() => computerStatus(data.value?.status))

const qrCode = computed(() =>
  JSON.stringify({
    model: 'computer',
    id: cid.value,
    server: host.value,
  }),
)

const printLabel = () => {
  window.print()
}

const sortArray = (array) => {
  return [...array].sort((a, b) => String(a).localeCompare(String(b)))
}

const inventoryText = computed(() => {
  return sortArray(filteredInventory.value).join('\n')
})
</script>

<style lang="scss" scoped>
/* Text Utilities */
.max-width-600 {
  max-width: 600px;
}

.line-height-1-6 {
  line-height: 1.6;
}

.line-height-1 {
  line-height: 1;
}

.letter-spacing-1 {
  letter-spacing: 1.5px;
}

.uppercase {
  text-transform: uppercase;
}

.section-header {
  display: flex;
  align-items: center;
  font-weight: 700;
  letter-spacing: 0.1em;
}

.card-stretch {
  height: 100%;
}

.app-logo-img {
  width: 80px;
  height: auto;
}

.inventory-container {
  background: rgba(0, 0, 0, 0.03);
  border: 1px solid rgba(0, 0, 0, 0.05);
}

.inventory-list {
  height: 300px;
}

.attributes-scroll-list {
  height: 250px;
}

.attr-badge {
  display: inline-flex;
  align-items: center;
  border-radius: 4px;
  overflow: hidden;
  border: 1px solid rgba(0, 0, 0, 0.08);
  font-family: var(--font-mono, monospace);
  font-weight: 500;
}

.mdi-map-marker {
  transition: transform 0.2s ease-in-out;
  &:hover {
    transform: scale(1.25) translateY(-1px);
  }
}

.attr-prefix {
  background: #3d2419; /* Elegant Migasfree dark corporate brown */
  color: white;
  padding: 1px 6px;
  font-size: 11px;
  text-transform: uppercase;
}

.attr-value {
  background: rgba(0, 0, 0, 0.03);
  color: #2c2c2c;
  padding: 1px 6px;
  font-size: 11px;
}

.attr-single-value {
  background: rgba(0, 0, 0, 0.03);
  color: #2c2c2c;
  padding: 2px 8px;
  border-radius: 4px;
  font-size: 11px;
  border: 1px solid rgba(0, 0, 0, 0.08);
  font-family: var(--font-mono, monospace);
  font-weight: 500;
}

.inventory-item {
  border-radius: 4px;
  transition: background 0.2s ease;
  &:hover {
    background: rgba(var(--brand-primary-rgb), 0.08);
  }
}

.search-input {
  width: 240px;
  :deep(.q-field__control) {
    border-radius: 8px;
  }
}

.sticky-top {
  position: sticky;
  top: 24px;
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

/* === Physical Label (80x50mm optimized) === */
.physical-label {
  width: 320px;
  background: white;
  color: #1a1a1a;
  border-radius: 12px;
  overflow: hidden;
  border: 1px solid rgba(0, 0, 0, 0.1);
  box-shadow: 0 20px 50px rgba(0, 0, 0, 0.15);
  font-family: var(--font-ui);
}

.label-logo-bg {
  width: 48px;
  height: 48px;
  padding: 8px;
}

.label-logo {
  width: 100%;
  height: auto;
}

.qr-label-container {
  background: white;
  border-radius: 8px;
  border: 1px solid #f0f0f0;
}

.label-divider {
  border-top: 1px dashed rgba(0, 0, 0, 0.1);
  background: none;
}

.label-subtitle {
  font-size: 8px;
  line-height: 1;
}

.label-overline-small {
  font-size: 10px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.1em;
  line-height: 1;
  margin-bottom: 2px;
}

.label-uuid {
  font-size: 11px;
  line-height: 1.3;
  word-break: break-all;
}

.label-server,
.label-helpdesk {
  font-size: 13px;
}

.label-footer {
  background: #f8f9fa;
  border-top: 1px solid #f0f0f0;
}

/* Dark Mode Adjustments */
.body--dark {
  .inventory-container {
    background: rgba(255, 255, 255, 0.03);
    border-color: rgba(255, 255, 255, 0.05);
  }

  .physical-label {
    background: #1e1e1e;
    color: #e0e0e0;
    border-color: rgba(255, 255, 255, 0.1);
    box-shadow: 0 20px 50px rgba(0, 0, 0, 0.4);
  }

  .label-divider {
    border-top-color: rgba(255, 255, 255, 0.1);
  }

  .label-footer {
    background: rgba(0, 0, 0, 0.2);
    border-top-color: rgba(255, 255, 255, 0.05);
  }

  .attr-badge {
    border-color: rgba(255, 255, 255, 0.1);
  }

  .attr-prefix {
    background: #503123; /* slightly lighter for contrast in dark mode */
  }

  .attr-value {
    background: rgba(255, 255, 255, 0.06);
    color: #e0e0e0;
  }

  .attr-single-value {
    background: rgba(255, 255, 255, 0.06);
    color: #e0e0e0;
    border-color: rgba(255, 255, 255, 0.1);
  }
}

/* Default state: hidden */
.hidden-print {
  display: none;
}

/* Print Styles */
@media print {
  /* Hide the entire app */
  :global(body > #q-app) {
    display: none !important;
  }

  /* Show only our print container */
  .hidden-print {
    display: flex !important;
    position: fixed;
    top: 0;
    left: 0;
    width: 100vw;
    height: 100vh;
    background: white;
    z-index: 99999;
    justify-content: center;
    align-items: center;
  }

  .print-card-content {
    border: 2px solid #000;
    padding: 20px;
    border-radius: 12px;
    width: 320px;
  }

  .print-separator {
    border: 0;
    border-top: 1px dashed #ccc;
    margin: 12px 0;
  }
}
</style>
