<template>
  <div class="settings-section trash-settings">
    <h3>{{ t('trash.title') }}</h3>
    <p v-if="error" role="alert">{{ error }}</p>
    <div class="setting-row">
      <label class="setting-row-label" for="trash-auto-empty">{{ t('trash.autoEmpty') }}</label>
      <input id="trash-auto-empty" class="input-checkbox" type="checkbox" :checked="settings.autoEmptyEnabled" :disabled="!loaded || busy" @change="save($event.target.checked, settings.retentionDays)" />
    </div>
    <div v-if="settings.autoEmptyEnabled" class="setting-row">
      <label class="setting-row-label" for="trash-retention">{{ t('trash.retentionDays') }}</label>
      <input id="trash-retention" class="input input-number" type="number" min="1" max="365" :value="settings.retentionDays" :disabled="busy" @change="save(true, Number($event.target.value))" />
    </div>
  </div>
</template>
<script setup>
import { onMounted, ref } from 'vue'
import api from '../api'
import { useI18n } from '../i18n'
const { t } = useI18n()
const settings = ref({ autoEmptyEnabled: false, retentionDays: 30 })
const loaded = ref(false)
const busy = ref(false)
const error = ref('')
onMounted(async () => {
  try { settings.value = (await api.trashSettingsGet()).data; loaded.value = true; error.value = '' }
  catch (_) { error.value = t('trash.failed') }
})
async function save(autoEmptyEnabled, retentionDays) {
  busy.value = true
  try {
    settings.value = (await api.trashSettingsSave({ autoEmptyEnabled, retentionDays })).data
    error.value = ''
  } catch (_) { error.value = t('trash.failed') }
  finally { busy.value = false }
}
</script>
<style scoped src="./settings-controls.css"></style>
<style scoped>
p { color: var(--danger); font-size: 13px; }
</style>
