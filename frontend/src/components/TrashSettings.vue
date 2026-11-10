<template>
  <details class="trash-settings" @toggle="onToggle">
    <summary>{{ t('trash.title') }}</summary>
    <p v-if="error" role="alert">{{ error }}</p>
    <div class="trash-setting-row">
      <label for="trash-auto-empty">{{ t('trash.autoEmpty') }}</label>
      <input id="trash-auto-empty" type="checkbox" :checked="settings.autoEmptyEnabled" :disabled="!loaded || busy" @change="save($event.target.checked, settings.retentionDays)" />
    </div>
    <div v-if="settings.autoEmptyEnabled" class="trash-setting-row">
      <label for="trash-retention">{{ t('trash.retentionDays') }}</label>
      <input id="trash-retention" class="input" type="number" min="1" max="365" :value="settings.retentionDays" :disabled="busy" @change="save(true, Number($event.target.value))" />
    </div>
  </details>
</template>
<script setup>
import { ref } from 'vue'
import api from '../api'
import { useI18n } from '../i18n'
const { t } = useI18n()
const settings = ref({ autoEmptyEnabled: false, retentionDays: 30 })
const loaded = ref(false)
const busy = ref(false)
const error = ref('')
async function onToggle(event) {
  if (!event.target.open || loaded.value) return
  try { settings.value = (await api.trashSettingsGet()).data; loaded.value = true; error.value = '' }
  catch (_) { error.value = t('trash.failed') }
}
async function save(autoEmptyEnabled, retentionDays) {
  busy.value = true
  try {
    settings.value = (await api.trashSettingsSave({ autoEmptyEnabled, retentionDays })).data
    error.value = ''
  } catch (_) { error.value = t('trash.failed') }
  finally { busy.value = false }
}
</script>
<style scoped>
.trash-settings { margin-top: 24px; }
summary { cursor: pointer; color: var(--primary-dark); font-weight: 500; margin-bottom: 14px; }
.trash-setting-row { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin-bottom: 12px; font-size: 13px; }
input[type=number] { width: 80px; }
p { color: var(--danger); font-size: 13px; }
</style>
