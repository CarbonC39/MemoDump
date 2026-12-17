<template>
  <div v-if="state.recovery.length" class="sync-recovery">
    <div class="sync-recovery-heading">
      <strong>{{ t('settings.syncRecoveryCopies') }}</strong>
      <span>{{ state.recovery.length }}</span>
    </div>
    <ul class="sync-recovery-list">
      <li v-for="(copy, i) in state.recovery" :key="copy.syncId + copy.stateHash">
        <span>{{ copy.path || copy.syncId }} ({{ copy.size }} B)</span>
        <button type="button" class="btn btn-sm btn-outline" :disabled="state.busy" @click="$emit('restore', i)">
          {{ t('settings.syncRestore') }}
        </button>
      </li>
    </ul>
  </div>
  <div v-else-if="state.recoveryError" class="sync-status sync-status-error">
    <AppIcon name="error" :size="16" class="sync-status-icon" />
    <span>{{ t('settings.syncRecoveryError') }}: {{ state.recoveryError }}</span>
  </div>
</template>

<script setup>
import { useI18n } from '../../i18n'
import AppIcon from '../AppIcon.vue'

defineProps({ state: { type: Object, required: true } })
defineEmits(['restore'])
const { t } = useI18n()
</script>

<style scoped src="./sync-controls.css"></style>

<style scoped>
.sync-recovery {
  margin-top: 16px;
  padding-top: 14px;
  border-top: 1px solid var(--border);
}
.sync-recovery-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  color: var(--text-secondary);
  font-size: 12px;
}
.sync-recovery-list {
  display: flex;
  flex-direction: column;
  gap: 7px;
  margin: 8px 0 0;
  padding: 0;
  list-style: none;
}
.sync-recovery-list li {
  display: flex;
  min-width: 0;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  color: var(--text-secondary);
  font-size: 12px;
}
.sync-recovery-list li > span {
  min-width: 0;
  overflow-wrap: anywhere;
}
</style>
