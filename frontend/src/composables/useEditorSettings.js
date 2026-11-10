import { ref } from 'vue'

const STORAGE_KEY = 'memodump_settings'

function readAutoSaveEnabled() {
  try {
    const settings = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}')
    return settings.autoSaveEnabled !== false
  } catch (_) {
    return true
  }
}

// Module-scoped so editor composables can read the preference before SettingsPanel mounts.
export const autoSaveEnabled = ref(readAutoSaveEnabled())

export function setAutoSaveEnabled(value) {
  autoSaveEnabled.value = Boolean(value)
  try {
    const settings = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}')
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...settings, autoSaveEnabled: autoSaveEnabled.value }))
  } catch (_) {
    // Keep the in-memory setting usable when storage is unavailable.
  }
}
