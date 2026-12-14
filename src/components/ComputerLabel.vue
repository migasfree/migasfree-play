<template>
  <div class="sticky-top">
    <div class="label-container flex flex-center">
      <!-- Physical Label (80x50mm optimized, single DOM for screen & print) -->
      <div id="printable-label" class="physical-label shadow-10">
        <header
          class="label-header row no-wrap items-center justify-between q-px-md q-py-sm"
        >
          <div class="row no-wrap items-center">
            <div class="label-logo-bg q-mr-sm flex flex-center">
              <img
                alt="Migasfree logo"
                :src="'img/migasfree-play.svg'"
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
            <qrcode-vue :value="qrCode" :size="72" level="L" render-as="svg" />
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
        <q-icon :name="appIcon('info_outline')" size="14px" class="q-mr-xs" />
        <span class="text-caption">
          {{ $gettext('Label size optimized for 80x50mm thermal printers.') }}
        </span>
      </div>
    </div>
  </div>
</template>

<script setup>
import { useGettext } from 'vue3-gettext'
import QrcodeVue from 'qrcode.vue'

import { appIcon, techIcon } from 'src/composables/element'

const { $gettext } = useGettext()

defineProps({
  name: {
    type: String,
    default: '',
  },
  computerId: {
    type: String,
    default: '',
  },
  uuid: {
    type: String,
    default: '',
  },
  host: {
    type: String,
    default: '',
  },
  helpdesk: {
    type: String,
    default: '',
  },
  qrCode: {
    type: String,
    default: '',
  },
})

const printLabel = () => {
  window.print()
}
</script>

<style lang="scss" scoped>
.line-height-1 {
  line-height: 1;
}

.letter-spacing-1 {
  letter-spacing: 1.5px;
}

.uppercase {
  text-transform: uppercase;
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

.body--dark {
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
}

@media print {
  :global(html),
  :global(body) {
    height: 100vh !important;
    overflow: hidden !important;
    margin: 0 !important;
    padding: 0 !important;
  }

  :global(body *) {
    visibility: hidden !important;
  }

  #printable-label,
  #printable-label * {
    visibility: visible !important;
  }

  #printable-label {
    position: fixed !important;
    top: 50% !important;
    left: 50% !important;
    transform: translate(-50%, -50%) !important;
    background: white !important;
    color: #000 !important;
    border: 2px solid #000 !important;
    box-shadow: none !important;
    z-index: 99999 !important;
  }

  #printable-label .label-footer {
    background: white !important;
    border-top: 1px dashed #ccc !important;
  }

  #printable-label .label-divider {
    border-top: 1px dashed #ccc !important;
  }

  #printable-label .text-primary,
  #printable-label .text-grey-7,
  #printable-label .text-grey-8 {
    color: #000 !important;
  }
}
</style>
