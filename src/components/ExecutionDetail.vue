<template>
  <q-scroll-observer @scroll="onScroll" />

  <q-expansion-item
    ref="expansionRef"
    v-model="isExpanded"
    class="glass-card execution-item q-mb-lg overflow-hidden"
    @show="onExpand"
  >
    <template #header>
      <q-item-section v-if="icon" avatar class="self-center">
        <q-icon :name="icon" size="28px" color="primary" />
      </q-item-section>

      <q-item-section>
        <q-item-label>
          <h4
            class="execution-title text-primary letter-spacing-1 col ellipsis q-ma-none"
          >
            {{ command }}
          </h4>
        </q-item-label>
        <q-item-label
          caption
          class="text-muted flex items-center q-gutter-x-xs q-mt-xs"
        >
          <q-icon :name="appIcon('clock')" size="14px" />
          <DateView :value="id" />
          <q-badge
            v-if="cancelled"
            color="warning"
            outline
            class="q-ml-sm text-weight-bold flex items-center"
          >
            <q-icon :name="appIcon('warning')" size="12px" class="q-mr-xs" />
            {{ $gettext('Cancelled manually') }}
          </q-badge>
        </q-item-label>
        <transition name="fade">
          <q-item-label v-if="shouldShowProgress" class="q-mt-sm">
            <div class="row no-wrap items-center q-gutter-x-sm">
              <q-linear-progress
                :value="percent / 100"
                color="primary"
                stripe
                rounded
                size="8px"
                class="col"
              />
              <span class="text-caption text-primary text-weight-bold"
                >{{ percent }}%</span
              >
            </div>
            <div
              v-if="stage"
              class="text-caption text-muted q-mt-xs text-weight-medium"
            >
              {{ stage }}
            </div>
          </q-item-label>
        </transition>
      </q-item-section>

      <q-item-section side class="self-center">
        <div class="row items-center q-gutter-x-sm no-wrap">
          <q-spinner-dots
            v-if="isCurrentlyRunning"
            color="primary"
            size="24px"
            class="q-mr-sm"
            aria-live="polite"
          />

          <q-btn
            v-if="isCurrentlyRunning"
            flat
            round
            dense
            :icon="appIcon('stop')"
            color="negative"
            class="action-hover"
            :aria-label="$gettext('Cancel execution')"
            :disable="isCancelDisabled"
            @click.stop="cancelCommand"
          >
            <q-tooltip>
              {{
                isCancelDisabled
                  ? $gettext(
                      'Cancellation not allowed during package operations',
                    )
                  : $gettext('Cancel execution')
              }}
            </q-tooltip>
          </q-btn>

          <q-btn
            v-if="error"
            flat
            round
            dense
            :icon="appIcon('error')"
            color="negative"
            class="action-hover"
            :aria-label="$gettext('Show error details')"
            @click.stop="showError = true"
          >
            <q-tooltip>{{ $gettext('Show error details') }}</q-tooltip>
          </q-btn>

          <q-icon
            v-if="cancelled"
            :name="appIcon('warning')"
            color="warning"
            size="22px"
            class="q-mr-sm"
          >
            <q-tooltip>{{ $gettext('Cancelled manually') }}</q-tooltip>
          </q-icon>

          <CopyButton
            v-if="!isCurrentlyRunning"
            :text="textToCopy"
            flat
            round
            dense
            class="action-hover"
          />
        </div>
      </q-item-section>
    </template>

    <q-separator class="card-separator" />

    <q-card unelevated class="bg-transparent">
      <q-card-section class="terminal-wrapper">
        <!-- Legacy HTML fallback for old persisted executions -->
        <div
          v-if="isLegacyHtml"
          class="text-mono legacy-container q-pa-md"
          v-html="sanitizedLegacyHtml"
        ></div>
        <!-- xterm.js terminal for raw ANSI output -->
        <div v-else ref="terminalRef" class="terminal-container"></div>
      </q-card-section>
    </q-card>
  </q-expansion-item>

  <q-dialog v-model="showError" backdrop-filter="blur(4px)">
    <q-card class="glass-card error-dialog" style="min-width: 80vw">
      <q-card-section class="row items-center q-pb-none">
        <div
          class="text-subtitle1 text-negative text-weight-bolder flex items-center"
        >
          <q-icon :name="appIcon('bug')" size="24px" class="q-mr-sm" />
          {{ $gettext('Execution Error') }}
        </div>
        <q-space />
        <div class="row items-center q-gutter-x-sm">
          <CopyButton
            :text="errorPlainText"
            flat
            round
            dense
            color="negative"
            class="action-hover"
          />
          <q-btn
            v-close-popup
            :icon="appIcon('close')"
            flat
            round
            dense
            color="grey-7"
            class="action-hover"
            :aria-label="$gettext('Close')"
          />
        </div>
      </q-card-section>

      <q-card-section class="q-pt-md">
        <div
          class="error-container q-pa-md rounded-borders bg-negative-transparent"
        >
          <pre class="text-mono error-pre">{{ errorPlainText }}</pre>
        </div>
      </q-card-section>
    </q-card>
  </q-dialog>
</template>

<script setup>
import { watch, ref, computed, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { storeToRefs } from 'pinia'
import { useGettext } from 'vue3-gettext'
import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import '@xterm/xterm/css/xterm.css'
import { copyToClipboard } from 'quasar'

import CopyButton from 'components/CopyButton.vue'
import DateView from 'components/DateView.vue'

import { useExecutionsStore } from 'src/stores/executions'
import { useUiStore } from 'src/stores/ui'
import { appIcon } from 'src/composables/element'
import { sanitizeHtml, htmlToPlainText } from 'src/utils/sanitizeHtml'

const props = defineProps({
  id: { type: String, required: true },
  command: { type: String, required: true },
  text: { type: String, required: false, default: '' },
  error: { type: String, required: false, default: '' },
  icon: { type: String, required: false, default: '' },
  cancelled: { type: Boolean, required: false, default: false },
  percent: { type: Number, required: false, default: 0 },
  stage: { type: String, required: false, default: '' },
})

const { $gettext } = useGettext()

const executionsStore = useExecutionsStore()
const { lastId, isRunningCommand } = storeToRefs(executionsStore)

const scrollInfo = ref({})
const autoscrollPageEnabled = ref(true)
const autoscrollTerminalEnabled = ref(true)
const showError = ref(false)
const terminalRef = ref(null)
const expansionRef = ref(null)
const isExpanded = ref(props.id === lastId.value)

let terminal = null
let fitAddon = null
let resizeObserver = null
let writtenLength = 0

const isCurrentlyRunning = computed(
  () => props.id === lastId.value && isRunningCommand.value,
)

const isLegacyHtml = computed(
  () =>
    !isCurrentlyRunning.value &&
    !terminal &&
    (props.text.includes('<br />') || props.text.includes('<span')),
)

const sanitizedLegacyHtml = computed(() =>
  isLegacyHtml.value ? sanitizeHtml(props.text, { legacy: true }) : '',
)

const textToCopy = computed(() =>
  isLegacyHtml.value
    ? htmlToPlainText(sanitizedLegacyHtml.value)
    : executionsStore.stripAnsi(props.text),
)

const errorPlainText = computed(() => executionsStore.stripAnsi(props.error))

const isCancelDisabled = computed(() => {
  const currentStage = (props.stage || '').toLowerCase()
  return [
    'update',
    'install',
    'uninstall',
    'actualizar',
    'instalar',
    'desinstalar',
  ].includes(currentStage)
})

const showProgress = ref(false)
let progressTimeout = null

const shouldShowProgress = computed(() => {
  return showProgress.value && props.percent > 0
})

watch(
  isCurrentlyRunning,
  (running) => {
    if (running) {
      if (progressTimeout) {
        clearTimeout(progressTimeout)
        progressTimeout = null
      }
      showProgress.value = true
    } else {
      progressTimeout = setTimeout(() => {
        showProgress.value = false
      }, 4000)
    }
  },
  { immediate: true },
)

const handleContextMenu = (e) => {
  if (terminal && terminal.hasSelection()) {
    e.preventDefault()
    const selectedText = terminal.getSelection()
    copyToClipboard(selectedText)
      .then(() => {
        const uiStore = useUiStore()
        uiStore.notifySuccess($gettext('Selection copied to clipboard'))
      })
      .catch(() => {
        const uiStore = useUiStore()
        uiStore.notifyError($gettext('Failed to copy text'))
      })
  }
}

const createTerminal = () => {
  if (terminal || !terminalRef.value) return

  terminal = new Terminal({
    convertEol: true,
    disableStdin: true,
    cursorBlink: false,
    cursorStyle: 'bar',
    cursorInactiveStyle: 'none',
    scrollback: 10000,
    fontFamily: "'JetBrains Mono', monospace",
    fontSize: 13,
    lineHeight: 1.4,
    theme: {
      background: '#1e1e2e',
      foreground: '#cdd6f4',
      cursor: '#f5e0dc',
      selectionBackground: '#585b7066',
      black: '#45475a',
      red: '#f38ba8',
      green: '#a6e3a1',
      yellow: '#f9e2af',
      blue: '#89b4fa',
      magenta: '#cba6f7',
      cyan: '#94e2d5',
      white: '#bac2de',
      brightBlack: '#585b70',
      brightRed: '#f38ba8',
      brightGreen: '#a6e3a1',
      brightYellow: '#f9e2af',
      brightBlue: '#89b4fa',
      brightMagenta: '#cba6f7',
      brightCyan: '#94e2d5',
      brightWhite: '#a6adc8',
    },
  })

  fitAddon = new FitAddon()
  terminal.loadAddon(fitAddon)
  terminal.open(terminalRef.value)
  fitAddon.fit()

  // Auto-resize terminal when container changes size
  resizeObserver = new ResizeObserver(() => {
    if (fitAddon) fitAddon.fit()
  })
  resizeObserver.observe(terminalRef.value)

  // Handle keyboard shortcuts (Ctrl+C / Cmd+C) inside xterm
  terminal.attachCustomKeyEventHandler((arg) => {
    if (arg.type === 'keydown') {
      const isCopy = (arg.ctrlKey || arg.metaKey) && arg.key === 'c'
      if (isCopy) {
        if (terminal.hasSelection()) {
          const selectedText = terminal.getSelection()
          copyToClipboard(selectedText)
            .then(() => {
              const uiStore = useUiStore()
              uiStore.notifySuccess($gettext('Selection copied to clipboard'))
            })
            .catch(() => {
              const uiStore = useUiStore()
              uiStore.notifyError($gettext('Failed to copy text'))
            })
          return false // Avoid default action or propagation in terminal
        }
      }
    }
    return true
  })

  // Handle right-click copy on selection
  if (terminalRef.value) {
    terminalRef.value.addEventListener('contextmenu', handleContextMenu)
  }

  autoscrollTerminalEnabled.value = true

  // Listen to terminal scroll events to toggle scroll-lock
  terminal.onScroll(() => {
    const buffer = terminal.buffer.active
    const isTerminalAtBottom = buffer.viewportY >= buffer.baseY
    autoscrollTerminalEnabled.value = isTerminalAtBottom
  })

  // Write existing text (for restored executions)
  if (props.text) {
    terminal.write(props.text, () => {
      // Scroll to top for completed executions, keep bottom for live ones
      if (!isCurrentlyRunning.value) {
        terminal.scrollToTop()
      }
    })
    writtenLength = props.text.length
  }
}

const disposeTerminal = () => {
  if (terminalRef.value) {
    terminalRef.value.removeEventListener('contextmenu', handleContextMenu)
  }
  if (resizeObserver) {
    resizeObserver.disconnect()
    resizeObserver = null
  }
  if (terminal) {
    terminal.dispose()
    terminal = null
    fitAddon = null
    writtenLength = 0
  }
}

const scrollToBottom = () => {
  if (
    isCurrentlyRunning.value &&
    isExpanded.value &&
    autoscrollPageEnabled.value
  ) {
    nextTick(() => {
      // Small timeout to wait for expansion animation to start/finish
      setTimeout(() => {
        expansionRef.value?.$el.scrollIntoView({
          behavior: 'smooth',
          block: 'end',
        })
      }, 250)
    })
  }
}

const onExpand = () => {
  autoscrollPageEnabled.value = true
  autoscrollTerminalEnabled.value = true
  if (!isLegacyHtml.value) {
    nextTick(() => {
      createTerminal()
    })
  }
  scrollToBottom()
}

// Collapse non-current items when a new execution starts
watch(
  () => lastId.value,
  (newLastId) => {
    if (props.id !== newLastId) {
      isExpanded.value = false
    } else {
      isExpanded.value = true
      // Reset scroll locks for the new execution
      autoscrollPageEnabled.value = true
      autoscrollTerminalEnabled.value = true
      // Execution started, wait for expansion and scroll
      scrollToBottom()
    }
  },
)

// Create terminal on mount if this item is expanded
onMounted(() => {
  if (isExpanded.value && !isLegacyHtml.value) {
    // Allow the animation to complete and the container to get dimensions
    setTimeout(() => {
      createTerminal()
      scrollToBottom()
    }, 150)
  }
})

// Watch for new text chunks (during live command execution)
watch(
  () => props.text,
  (newText) => {
    if (isLegacyHtml.value || !newText) return

    // If terminal doesn't exist yet, try to create it now
    if (!terminal && terminalRef.value) {
      createTerminal()
      // createTerminal writes props.text and sets writtenLength,
      // so no further action is needed for this chunk
    } else if (terminal && newText.length > writtenLength) {
      const chunk = newText.slice(writtenLength)
      terminal.write(chunk)
      writtenLength = newText.length
    }

    // Auto-scroll: terminal internal scroll if enabled
    if (
      terminal &&
      isCurrentlyRunning.value &&
      autoscrollTerminalEnabled.value
    ) {
      terminal.scrollToBottom()
    }
  },
)

onBeforeUnmount(() => {
  if (progressTimeout) {
    clearTimeout(progressTimeout)
  }
  disposeTerminal()
})

const onScroll = (info) => {
  scrollInfo.value = info

  // Detect if user is scrolled to the bottom of the page (within 150px threshold)
  const isPageAtBottom =
    window.innerHeight + window.scrollY >=
    document.documentElement.scrollHeight - 150

  // If the user scrolls up, we disable autoscroll. If they scroll down and reach the bottom, we enable it.
  if (info.direction === 'up') {
    autoscrollPageEnabled.value = false
  } else if (info.direction === 'down' && isPageAtBottom) {
    autoscrollPageEnabled.value = true
    autoscrollTerminalEnabled.value = true // Also re-enable terminal scroll on reaching page bottom
  }
}

const cancelCommand = () => {
  executionsStore.cancelCurrentCommand()
}
</script>

<style lang="scss" scoped>
.execution-item {
  transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
  border: 1px solid rgba(var(--brand-primary-rgb), 0.08);
  border-radius: 16px;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.02);
}

.execution-item.q-expansion-item--expanded {
  border-color: rgba(var(--brand-primary-rgb), 0.3) !important;
  box-shadow: 0 8px 32px rgba(var(--brand-primary-rgb), 0.06);
}

.execution-title {
  font-size: 16px;
  font-weight: 700;
  text-transform: uppercase;
}

.terminal-wrapper {
  padding: 0 !important;
}

.terminal-container,
.legacy-container {
  height: 600px;
  background: #1e1e2e;
}

.terminal-container {
  padding: 12px;
}

.legacy-container {
  overflow-y: auto;
  color: #cdd6f4;
  white-space: pre-wrap;
  word-break: break-all;
  font-size: 13px;
  line-height: 1.5;
}

.terminal-container :deep(.xterm) {
  padding: 4px;
}

.error-dialog {
  overflow: hidden;
}

.error-container {
  background: rgba(var(--q-negative-rgb), 0.05);
  border: 1px solid rgba(var(--q-negative-rgb), 0.1);
  max-height: 60vh;
  overflow-y: auto;

  /* Custom scrollbar for error container */
  &::-webkit-scrollbar {
    width: 4px;
  }
  &::-webkit-scrollbar-thumb {
    background: rgba(var(--q-negative-rgb), 0.2);
    border-radius: 10px;
  }
}

.error-pre {
  white-space: pre-wrap;
  word-break: break-all;
  margin: 0;
  font-size: 13px;
  line-height: 1.5;
}

.letter-spacing-1 {
  letter-spacing: 0.05em;
}

.card-separator {
  opacity: 0.25;
  height: 1px;
  background: linear-gradient(
    90deg,
    rgba(var(--brand-primary-rgb), 0) 0%,
    rgba(var(--brand-primary-rgb), 0.4) 50%,
    rgba(var(--brand-primary-rgb), 0) 100%
  ) !important;
}

/* Dark Mode */
.body--dark {
  .execution-item {
    border-color: rgba(255, 255, 255, 0.06);
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.2);
  }

  .execution-item.q-expansion-item--expanded {
    border-color: rgba(var(--q-accent-rgb), 0.4) !important;
    box-shadow: 0 8px 32px rgba(0, 0, 0, 0.3);
  }

  .card-separator {
    opacity: 0.4;
    background: linear-gradient(
      90deg,
      rgba(var(--q-accent-rgb), 0) 0%,
      rgba(var(--q-accent-rgb), 0.6) 50%,
      rgba(var(--q-accent-rgb), 0) 100%
    ) !important;
  }
}

/* Fade Transition */
.fade-enter-active,
.fade-leave-active {
  transition: opacity 1s ease;
}

.fade-enter-from,
.fade-leave-to {
  opacity: 0;
}
</style>
