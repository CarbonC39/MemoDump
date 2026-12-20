<template>
  <div class="settings-page">
    <div class="settings-body">
      <SettingsEditor>
        <hr class="settings-divider" />
        <SettingsAppearance />
        <div class="settings-section">
          <div class="setting-row">
            <span class="setting-row-label">{{ t('settings.shortcuts') }}</span>
            <button type="button" class="btn btn-sm btn-ghost" @click="$emit('open-shortcuts')">
              {{ t('settings.shortcutsButton') }}
            </button>
          </div>
        </div>
        <hr class="settings-divider" />
      </SettingsEditor>

      <hr class="settings-divider" />
      <TrashSettings />

      <hr class="settings-divider" />
      <SettingsImageHosting />

      <hr v-if="cloudSyncAvailable()" class="settings-divider" />
      <SyncPanel />

      <hr class="settings-divider" />
      <SettingsCustomCss>
        <hr class="settings-divider" />
      </SettingsCustomCss>
    </div>
  </div>
</template>

<script setup>
import SettingsAppearance from './settings/SettingsAppearance.vue'
import SettingsEditor from './settings/SettingsEditor.vue'
import SettingsImageHosting from './settings/SettingsImageHosting.vue'
import SettingsCustomCss from './settings/SettingsCustomCss.vue'
import SyncPanel from './SyncPanel.vue'
import TrashSettings from './TrashSettings.vue'
import { useI18n } from '../i18n'
import { cloudSyncAvailable } from '../composables/runtime'

const { t } = useI18n()

defineEmits(['close', 'open-shortcuts'])
</script>

<style scoped>
.settings-page {
  height: 100%;
  overflow-y: auto;
  scrollbar-gutter: stable;
  background: var(--bg);
}

.settings-body {
  max-width: 600px;
  margin: 0 auto;
  padding: 24px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.settings-body :deep(.settings-section) {
  background: var(--bg-card);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-card);
  padding: 18px 20px;
}

/* ---- Dividers ---- */
/* Kept in DOM for structural compatibility; hidden visually in favor of grouped cards */
.settings-divider {
  display: none;
}

@media (max-width: 768px) {
  .settings-body {
    padding: 16px 14px;
    gap: 14px;
  }

  .settings-body :deep(.settings-section) {
    padding: 16px;
  }

  .settings-body :deep(h3) {
    font-size: 15.5px;
  }
}
</style>

<style scoped src="./settings-controls.css"></style>
