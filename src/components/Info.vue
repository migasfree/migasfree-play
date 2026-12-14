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
            <SearchableListCard
              v-model:search="attrSearch"
              :title="$gettext('Assigned Attributes')"
              icon="mdi-pound"
              icon-size="18px"
              :search-aria-label="$gettext('Search assigned attributes')"
              :total-count="assignedAttributes.length"
              :filtered-count="filteredAttributes.length"
              :items="chunkedAttributes"
              :copy-text="attributesText"
              list-class="scroll-list-sm"
            >
              <template #item="{ item: rowAttrs }">
                <div class="row q-col-gutter-sm q-py-xs">
                  <div
                    v-for="attr in rowAttrs"
                    :key="attr.id"
                    class="col-12 col-sm-4 flex justify-start items-center q-py-xs"
                  >
                    <div v-if="attr.property_att?.prefix" class="attr-badge">
                      <span class="attr-prefix">{{
                        attr.property_att.prefix
                      }}</span>
                      <span class="attr-value">{{ attr.value }}</span>
                    </div>
                    <div v-else class="attr-single-value">
                      {{ attr.value }}
                    </div>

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
            </SearchableListCard>
          </div>

          <!-- Software Inventory -->
          <div v-if="inventory.length > 0" class="col-12">
            <SearchableListCard
              v-model:search="search"
              :title="$gettext('Software Inventory')"
              :icon="appIcon('software')"
              :search-aria-label="$gettext('Search software inventory')"
              :total-count="inventory.length"
              :filtered-count="filteredInventory.length"
              :items="filteredInventory"
              :copy-text="inventoryText"
              list-class="scroll-list-md"
            >
              <template #item="{ item }">
                <q-item dense class="inventory-item">
                  <q-item-section>
                    <q-item-label class="text-body2">{{ item }}</q-item-label>
                  </q-item-section>
                </q-item>
              </template>
            </SearchableListCard>
          </div>
        </div>
      </div>

      <!-- Right Column: Identity Label -->
      <div class="col-12 col-md-4">
        <ComputerLabel
          :name="name"
          :computer-id="computerId"
          :uuid="uuid"
          :host="host"
          :helpdesk="helpdesk"
          :qr-code="qrCode"
        />
      </div>
    </div>
  </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import { storeToRefs } from 'pinia'
import { useGettext } from 'vue3-gettext'

import ComputerLabel from 'components/ComputerLabel.vue'
import DateView from 'components/DateView.vue'
import InfoItem from 'components/InfoItem.vue'
import SearchableListCard from 'components/SearchableListCard.vue'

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
const attrSearch = ref('')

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
const {
  host,
  serverVersion,
  organization,
  clientVersion: client,
} = storeToRefs(serverStore)

const filteredAttributes = computed(() => {
  const query = (attrSearch.value ?? '').toLowerCase()
  if (!query) return assignedAttributes.value

  return assignedAttributes.value.filter((attr) => {
    const prefix = (attr.property_att?.prefix ?? '').toLowerCase()
    const attrName = (attr.property_att?.name ?? '').toLowerCase()
    const val = (attr.value ?? '').toLowerCase()
    return (
      prefix.includes(query) || attrName.includes(query) || val.includes(query)
    )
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

const attributesText = computed(() =>
  JSON.stringify(filteredAttributes.value, null, 2),
)

const bytesToGigas = (value) => (value / 1024 / 1024 / 1024).toFixed(1)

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

const inventoryText = computed(() =>
  [...filteredInventory.value]
    .sort((a, b) => String(a).localeCompare(String(b)))
    .join('\n'),
)
</script>

<style lang="scss" scoped>
.max-width-600 {
  max-width: 600px;
}

.line-height-1-6 {
  line-height: 1.6;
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
  background: #3d2419;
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

.body--dark {
  .attr-badge {
    border-color: rgba(255, 255, 255, 0.1);
  }

  .attr-prefix {
    background: #503123;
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
</style>
