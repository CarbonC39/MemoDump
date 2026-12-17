<template>
  <div class="settings-section">
    <h3>{{ t('settings.customCss') }}</h3>
    <textarea
      class="input custom-css-input"
      v-model="local.customCss"
      :placeholder="t('settings.customCssHint')"
      spellcheck="false"
      @input="onCustomCssInput"
    ></textarea>
    <div class="css-actions">
      <button class="btn btn-sm btn-outline" @click="applyCustomCss">
        {{ t('editor.save') }}
      </button>
    </div>
  </div>

  <slot />

  <button class="btn btn-ghost reset-btn" @click="resetToDefaults">
    <span class="material-icons-outlined">restart_alt</span>
    {{ t('settings.resetToDefaults') }}
  </button>
</template>

<script setup>
import { useI18n } from '../../i18n'
import { useAppSettings } from '../../composables/useAppSettings.js'

const { t } = useI18n()
const { local, onCustomCssInput, applyCustomCss, resetToDefaults } = useAppSettings()
</script>

<style scoped>
/* ---- Custom CSS textarea ---- */
.custom-css-input {
  width: 100%;
  min-height: 120px;
  font-family: var(--editor-font-monospace);
  font-size: 12px;
  resize: vertical;
  padding: 8px;
}

.css-actions {
  display: flex;
  justify-content: flex-end;
  margin-top: 8px;
}

/* ---- Reset button ---- */
.reset-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  width: 100%;
  font-size: 13px;
  color: var(--text-muted);
  padding: 10px;
  border-radius: var(--radius-sm);
  transition: color 0.15s, background 0.15s;
}
.reset-btn:hover {
  color: var(--danger);
  background: var(--danger-light);
}
.reset-btn .material-icons-outlined { font-size: 16px; }
</style>
