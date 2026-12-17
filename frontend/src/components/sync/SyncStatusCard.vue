<template>
  <div v-if="state.connectionError || state.identityError" class="sync-status sync-status-error" role="alert">
    <span class="material-icons-outlined sync-status-icon" aria-hidden="true">error</span>
    <span>{{ state.connectionError || state.identityError }}</span>
  </div>

  <template v-if="state.connected">
    <div class="setting-row sync-status-row">
      <span class="setting-row-label">{{ t('settings.syncStatus') }}</span>
      <span class="sync-state-copy">
        <strong>{{ connectedTitle }}</strong>
        <span>{{ connectedDetail }}</span>
        <span v-if="state.autoPaused && state.pauseReason" class="sync-state-warning">{{ state.pauseReason }}</span>
        <span v-if="state.lastRun?.LastError" class="sync-state-warning">{{ state.lastRun.LastError }}</span>
      </span>
    </div>

    <div v-if="state.lastRun?.Conflicts" class="setting-row">
      <span class="setting-row-label">{{ t('settings.syncConflicts') }}</span>
      <span class="sync-field-value">{{ state.lastRun.Conflicts }}</span>
    </div>

    <div class="setting-row">
      <span class="setting-row-label"></span>
      <div class="sync-actions">
        <button
          type="button"
          class="btn btn-sm btn-primary"
          data-testid="sync-run"
          :disabled="actionBusy"
          @click="$emit('run')"
        >
          {{ state.syncRunning ? t('settings.syncRunningLabel') : t('settings.syncRun') }}
        </button>
        <button
          type="button"
          class="btn btn-sm btn-outline"
          data-testid="sync-disconnect"
          :disabled="actionBusy"
          @click="$emit('disconnect')"
        >
          {{ t('settings.syncDisconnect') }}
        </button>
      </div>
    </div>
  </template>

  <template v-else>
    <div v-if="state.connection" class="sync-status">
      <span class="material-icons-outlined sync-status-icon" aria-hidden="true">cloud_off</span>
      <span>{{ t('settings.syncDisconnected') }}</span>
    </div>

    <slot />

    <button
      v-if="state.connection || state.connectionError || state.identityError"
      type="button"
      class="sync-text-action"
      :disabled="actionBusy"
      @click="$emit('forget')"
    >
      {{ t('settings.syncForget') }}
    </button>
  </template>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from '../../i18n'

const props = defineProps({
  state: { type: Object, required: true },
  connectedTitle: { type: String, required: true },
  actionBusy: Boolean,
})
defineEmits(['run', 'disconnect', 'forget'])
const { t } = useI18n()

const connectedDetail = computed(() => {
  if (props.state.syncRunning) return t('settings.syncSyncingDetail')
  if (props.state.lastCompleted) return `${t('settings.syncLastSynced')}: ${formatTime(props.state.lastCompleted)}`
  return t('settings.syncConnectedHelp')
})

function formatTime(value) {
  const d = new Date(value)
  return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleString()
}
</script>

<style scoped src="./sync-controls.css"></style>

<style scoped>
.sync-status-row { align-items: flex-start; }
.sync-state-copy {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 3px;
  align-items: flex-end;
  color: var(--text-muted);
  font-size: 12px;
  line-height: 1.45;
  text-align: right;
  overflow-wrap: anywhere;
}
.sync-state-copy strong {
  color: var(--text-primary);
  font-size: 13px;
}
.sync-state-warning { color: var(--danger); overflow-wrap: anywhere; }
.sync-field-value {
  overflow-wrap: anywhere;
  min-width: 0;
  text-align: right;
  color: var(--text-muted);
  font-size: 13px;
}
.sync-text-action {
  margin: 0 0 14px;
  padding: 2px 0;
  border: 0;
  color: var(--text-muted);
  background: transparent;
  font-size: 12px;
  text-decoration: underline;
  text-underline-offset: 2px;
}
.sync-text-action:hover:not(:disabled) { color: var(--text-secondary); }
.sync-text-action:disabled { opacity: 0.5; }
@media (max-width: 560px) {
  .sync-state-copy { max-width: 70%; }
}
</style>
