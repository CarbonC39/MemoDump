<template>
  <div v-if="cloudSyncAvailable()" class="settings-section">
    <div class="settings-section-header-row">
      <button
        type="button"
        class="settings-section-title-btn"
        :aria-expanded="open"
        @click="open = !open"
      >
        <h3>{{ t('settings.syncSection') }}</h3>
      </button>
      <InfoTooltip class="sync-heading-tip" :text="t('settings.syncSafety')" :label="t('settings.syncSafety')" />
      <button
        type="button"
        class="settings-section-header"
        :aria-label="t('settings.syncSection')"
        :aria-expanded="open"
        @click="open = !open"
      >
        <span class="sync-mode-summary">{{ headerSummary }}</span>
        <AppIcon name="expand_more" :size="20" class="settings-caret" :class="{ open }" />
      </button>
    </div>

    <div v-show="open" class="settings-sync-body">
      <SyncStatusCard
        :state="state"
        :connected-title="connectedTitle"
        :action-busy="actionBusy"
        @run="onRun"
        @disconnect="onDisconnect"
        @forget="onReset"
      >
        <SyncProviderForm
          v-model:show-secrets="showSecrets"
          :state="state"
          :cfg="cfg"
          :action-busy="actionBusy"
          @connect="onConnect"
          @authorize-dropbox="onAuthorizeDropbox"
        />
      </SyncStatusCard>

      <SyncRecoveryList :state="state" @restore="onRestore" />

      <div v-if="syncMessage" class="sync-status" :class="syncError ? 'sync-status-error' : 'sync-status-ok'" aria-live="polite">
        <AppIcon :name="syncError ? 'error' : 'check_circle'" :size="16" class="sync-status-icon" />
        <span>{{ syncMessage }}</span>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useI18n } from '../i18n'
import AppIcon from './AppIcon.vue'
import InfoTooltip from './InfoTooltip.vue'
import SyncStatusCard from './sync/SyncStatusCard.vue'
import SyncProviderForm from './sync/SyncProviderForm.vue'
import SyncRecoveryList from './sync/SyncRecoveryList.vue'
import { cloudSyncAvailable } from '../composables/runtime'
import { initSyncConfig, getSyncConfigState, saveConfig, authorizeDropboxConfig } from '../composables/useSyncConfig'
import {
  initSyncSettings,
  getSyncSettings,
  enableSync,
  runSync,
  disableSync,
  resetSync,
  restoreRecovery,
} from '../composables/useSyncSettings'

const { t } = useI18n()
const state = getSyncSettings()
const cfg = getSyncConfigState()
const open = ref(false)
const syncMessage = ref('')
const syncError = ref(false)
const showSecrets = ref(false)
const configBusy = ref(false)

const actionBusy = computed(() => configBusy.value || state.busy)
const connectedTitle = computed(() => {
  if (state.autoPaused) return t('settings.syncAttention')
  if (state.syncRunning) return t('settings.syncRunningLabel')
  return t('settings.syncConnected')
})
const headerSummary = computed(() => {
  if (state.connected) return connectedTitle.value
  if (state.connection) return t('settings.syncDisconnectedShort')
  return t('settings.syncNotConnected')
})

onMounted(() => {
  initSyncSettings()
  initSyncConfig()
})

function setMessage(message, error = false) {
  syncMessage.value = message
  syncError.value = error
}

function errorMessage(error, fallback) {
  return error?.response?.data?.error || fallback
}

async function onAuthorizeDropbox() {
  setMessage('')
  configBusy.value = true
  try {
    await authorizeDropboxConfig()
    setMessage(t('settings.syncDropboxAuthorized'))
  } catch (error) {
    setMessage(typeof error === 'string' ? error : error.message || t('settings.syncFailed'), true)
  } finally {
    configBusy.value = false
  }
}

async function onConnect() {
  setMessage('')
  configBusy.value = true
  try {
    if (cfg.editable) await saveConfig()
    await enableSync()
    setMessage(t('settings.syncConnectedOk'))
  } catch (error) {
    setMessage(errorMessage(error, t('settings.syncFailed')), true)
  } finally {
    configBusy.value = false
  }
}

async function onRun() {
  setMessage('')
  try {
    await runSync()
    setMessage(
      state.lastRun?.Synced ? t('settings.syncRunOk') : t('settings.syncRunFailed'),
      !state.lastRun?.Synced,
    )
  } catch (error) {
    setMessage(errorMessage(error, t('settings.syncFailed')), true)
  }
}

async function onDisconnect() {
  setMessage('')
  try {
    await disableSync()
    setMessage(t('settings.syncDisconnectedOk'))
  } catch (error) {
    setMessage(errorMessage(error, t('settings.syncFailed')), true)
  }
}

async function onReset() {
  if (!window.confirm(t('settings.syncResetConfirm'))) return
  setMessage('')
  try {
    await resetSync()
    setMessage(t('settings.syncResetOk'))
  } catch (error) {
    setMessage(errorMessage(error, t('settings.syncResetFailed')), true)
  }
}

async function onRestore(index) {
  const copy = state.recovery[index]
  setMessage('')
  try {
    await restoreRecovery(copy.syncId, copy.stateHash)
    setMessage(t('settings.syncRestoredOk'))
  } catch (error) {
    setMessage(errorMessage(error, t('settings.syncFailed')), true)
  }
}
</script>

<style scoped>
.settings-section-header-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.settings-section-title-btn {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  background: none;
  border: none;
  padding: 0;
  cursor: pointer;
  text-align: left;
}
.settings-section-title-btn h3 { margin: 0; }
.settings-section-header {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 10px;
  background: none;
  border: none;
  padding: 0;
  cursor: pointer;
  text-align: left;
}
.sync-heading-tip { flex-shrink: 0; }
.sync-mode-summary {
  flex: 1;
  overflow: hidden;
  color: var(--text-muted);
  font-size: 12px;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.settings-caret {
  color: var(--text-muted);
  font-size: 18px;
  transition: transform 0.15s ease;
}
.settings-caret.open { transform: rotate(180deg); }
.settings-sync-body { padding-top: 14px; }
</style>

<style scoped src="./sync/sync-controls.css"></style>
