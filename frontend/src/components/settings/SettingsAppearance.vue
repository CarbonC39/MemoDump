<template>
  <div class="settings-section">
    <h3>{{ t('settings.appearance') }}</h3>

    <div class="setting-row">
      <span class="setting-row-label">{{ t('settings.theme') }}</span>
      <div class="theme-toggle-group">
        <button
          class="theme-option-btn"
          :class="{ active: theme === 'light' }"
          @click="setTheme('light')"
        >
          <AppIcon name="light_mode" :size="14" />
          {{ t('settings.themeLight') }}
        </button>
        <button
          class="theme-option-btn"
          :class="{ active: theme === 'dark' }"
          @click="setTheme('dark')"
        >
          <AppIcon name="dark_mode" :size="14" />
          {{ t('settings.themeDark') }}
        </button>
        <button
          class="theme-option-btn"
          :class="{ active: theme === 'system' }"
          @click="setTheme('system')"
        >
          <AppIcon name="settings_brightness" :size="14" />
          {{ t('settings.themeSystem') }}
        </button>
      </div>
    </div>

    <div class="setting-row">
      <span class="setting-row-label">{{ t('settings.language') }}</span>
      <select class="input input-select" :value="locale" @change="setLocale($event.target.value)">
        <option value="en">English</option>
        <option value="zh-CN">简体中文</option>
      </select>
    </div>

    <div class="setting-row">
      <span class="setting-row-label">{{ t('settings.defaultHome') }}</span>
      <div class="theme-toggle-group">
        <button
          class="theme-option-btn"
          :class="{ active: local.defaultHome === 'all' }"
          @click="setDefaultHome('all')"
        >
          <AppIcon name="home" :size="14" />
          {{ t('settings.defaultHomeAll') }}
        </button>
        <button
          class="theme-option-btn"
          :class="{ active: local.defaultHome === 'new' }"
          @click="setDefaultHome('new')"
        >
          <AppIcon name="edit_note" :size="14" />
          {{ t('settings.defaultHomeNew') }}
        </button>
      </div>
    </div>

    <div class="setting-row">
      <span class="setting-row-label">{{ t('settings.appFontSize') }}</span>
      <div class="number-input-group">
        <input
          type="number"
          class="input input-number"
          v-model.number="local.appFontSize"
          :min="10" :max="24" :step="1"
          @blur="clamp('appFontSize', 10, 24)"
          @change="onSettingChange"
        />
        <span class="unit">px</span>
      </div>
    </div>

    <div class="setting-row">
      <label for="show-card-timestamp" class="setting-row-label">{{ t('settings.showCardTimestamp') }}</label>
      <input
        id="show-card-timestamp"
        type="checkbox"
        class="input-checkbox"
        v-model="local.showCardTimestamp"
        @change="onSettingChange"
      />
    </div>
  </div>
</template>

<script setup>
import { useI18n } from '../../i18n'
import { useAppSettings } from '../../composables/useAppSettings.js'

import { useTheme } from '../../composables/useTheme.js'
import AppIcon from '../AppIcon.vue'

const { t, locale, setLocale } = useI18n()
const { theme, setTheme } = useTheme()
const { local, clamp, onSettingChange, setDefaultHome } = useAppSettings()
</script>

<style scoped>
/* ---- Theme segmented control ---- */
.theme-toggle-group {
  display: flex;
  gap: 0;
  border-radius: var(--radius-sm);
  overflow: hidden;
  border: 1px solid var(--border);
}

.theme-option-btn {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 5px 12px;
  font-size: 12px;
  font-weight: 500;
  border: none;
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
  transition: background 0.12s, color 0.12s;
  border-right: 1px solid var(--border);
}

.theme-option-btn:last-child { border-right: none; }

.theme-option-btn.active {
  background: var(--primary);
  color: var(--on-accent);
}

.theme-option-btn:not(.active):hover {
  background: var(--primary-bg);
}

@media (max-width: 768px) {
  .theme-toggle-group {
    flex-wrap: wrap;
    max-width: 100%;
  }

  .theme-option-btn {
    min-height: 36px;
    padding: 7px 12px;
    font-size: 13.5px;
    gap: 5px;
  }
}
</style>

<style scoped src="../settings-controls.css"></style>
