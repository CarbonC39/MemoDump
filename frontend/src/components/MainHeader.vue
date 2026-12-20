<template>
  <header
    class="main-header"
    :class="{
      scrolled,
      editing,
      'editing-floating': editing && !showSettings && !specialTitle && !searchOpen,
    }"
  >
    <button
      class="btn btn-icon btn-ghost menu-toggle"
      :title="t('actions.menu')"
      :aria-label="t('actions.menu')"
      @click="$emit('toggle-mobile-menu')"
    >
      <AppIcon name="menu" :size="20" />
    </button>

    <template v-if="showSettings">
      <h2 class="settings-title">{{ t('settings.title') }}</h2>
      <div class="header-actions">
        <button
          class="btn btn-icon btn-ghost"
          :title="withShortcut(t('actions.close'), 'Esc')"
          :aria-label="t('actions.close')"
          @click="$emit('close-settings')"
        >
          <AppIcon name="close" :size="20" />
        </button>
      </div>
    </template>

    <template v-else-if="specialTitle">
      <h2 class="mode-title">{{ specialTitle }}</h2>
      <div class="header-actions"><slot name="special-actions" /></div>
    </template>

    <NoteEditorHeader
      v-else-if="editing"
      :has-prev-page="hasPrevPage"
      :editor-mode="editorMode"
      :auto-save-enabled="autoSaveEnabled"
      :save-status="saveStatus"
      :is-saving="isSaving"
      :can-delete="canDelete"
      :save-button-title="saveButtonTitle"
      @back="$emit('back')"
      @toggle-mode="$emit('toggle-mode')"
      @save="$emit('save')"
      @delete="$emit('delete')"
    />

    <template v-else-if="selectionMode">
      <div class="header-left multiselect-left">
        <button
          class="btn btn-icon btn-ghost"
          :title="t('multiSelect.done')"
          :aria-label="t('multiSelect.done')"
          @click="$emit('exit-select')"
        >
          <AppIcon name="close" :size="20" />
        </button>
        <span class="multiselect-count">{{ t('multiSelect.selectedCount', { count: selectedCount }) }}</span>
        <button
          class="btn btn-ghost btn-sm multiselect-toggle-all"
          @click="$emit(allSelected ? 'clear-selection' : 'select-all')"
        >
          {{ allSelected ? t('multiSelect.clearSelection') : t('multiSelect.selectAll') }}
        </button>
      </div>
      <div class="header-actions">
        <button
          class="btn btn-icon btn-ghost multiselect-action-btn"
          :disabled="selectedCount === 0"
          :title="t('multiSelect.move')"
          :aria-label="t('multiSelect.move')"
          @click="$emit('batch-move')"
        >
          <AppIcon name="drive_file_move" :size="20" />
        </button>
        <button
          class="btn btn-icon btn-ghost multiselect-action-btn"
          :disabled="selectedCount === 0"
          :title="t('multiSelect.addTag')"
          :aria-label="t('multiSelect.addTag')"
          @click="$emit('batch-add-tag')"
        >
          <AppIcon name="label" :size="20" />
        </button>
        <button
          class="btn btn-icon btn-ghost multiselect-action-btn multiselect-delete-btn"
          :disabled="selectedCount === 0"
          :title="t('multiSelect.delete')"
          :aria-label="t('multiSelect.delete')"
          @click="$emit('batch-delete')"
        >
          <AppIcon name="delete_outline" :size="20" />
        </button>
      </div>
    </template>

    <template v-else-if="searchOpen">
      <div class="header-left">
        <h2 class="mode-title">{{ t('search.searchNotes') }}</h2>
      </div>
      <div class="header-actions">
        <button
          class="btn btn-icon btn-ghost"
          :title="withShortcut(t('actions.close'), 'Esc')"
          :aria-label="t('actions.close')"
          @click="$emit('close-search')"
        >
          <AppIcon name="close" :size="20" />
        </button>
      </div>
    </template>

    <template v-else>
      <div class="header-left">
        <span v-if="currentFolder" class="header-folder-display">
          <AppIcon name="folder_open" :size="18" class="folder-icon" />
          {{ currentFolder }}
        </span>
      </div>
      <BrowseHeaderActions
        :sort-mode="sortMode"
        @sort="$emit('sort', $event)"
        @new-note="$emit('new-note')"
        @enter-select="$emit('enter-select')"
      />
    </template>
  </header>
</template>

<script setup>
import { useI18n } from '../i18n'
import { withShortcut } from '../utils/shortcuts'
import AppIcon from './AppIcon.vue'
import BrowseHeaderActions from './BrowseHeaderActions.vue'
import NoteEditorHeader from './NoteEditorHeader.vue'

defineProps({
  specialTitle: { type: String, default: '' },
  showSettings: { type: Boolean, default: false },
  editing: { type: Boolean, default: false },
  scrolled: { type: Boolean, default: false },
  searchOpen: { type: Boolean, default: false },
  hasPrevPage: { type: Boolean, default: false },
  currentFolder: { type: String, default: '' },
  editorMode: { type: String, required: true },
  autoSaveEnabled: { type: Boolean, default: true },
  saveStatus: { type: String, default: 'synced' },
  isSaving: { type: Boolean, default: false },
  canDelete: { type: Boolean, default: false },
  saveButtonTitle: { type: String, default: '' },
  sortMode: { type: String, required: true },
  selectionMode: { type: Boolean, default: false },
  selectedCount: { type: Number, default: 0 },
  allSelected: { type: Boolean, default: false },
})
defineEmits([
  'toggle-mobile-menu',
  'close-settings',
  'back',
  'toggle-mode',
  'save',
  'delete',
  'close-search',
  'sort',
  'new-note',
  'enter-select',
  'exit-select',
  'select-all',
  'clear-selection',
  'batch-move',
  'batch-add-tag',
  'batch-delete',
])

const { t } = useI18n()
</script>

<style scoped>
.main-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-shrink: 0;
  gap: 8px;
  height: var(--header-height);
  padding: 0 12px 0 8px;
  background: var(--bg-header);
  backdrop-filter: blur(8px);
  border-bottom: 1px solid transparent;
  transition: border-color 0.15s ease, background 0.15s ease;
}
.main-header.editing {
  background: var(--bg-card);
}
.main-header.editing-floating {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  z-index: 20;
  background: transparent;
  backdrop-filter: none;
  border-bottom: none;
  pointer-events: none;
  padding: 8px 16px 0;
}
.main-header.editing-floating .menu-toggle,
.main-header.editing-floating :deep(.editor-back-btn),
.main-header.editing-floating :deep(.header-actions) {
  pointer-events: auto;
}
.main-header.editing-floating.scrolled .menu-toggle,
.main-header.editing-floating.scrolled :deep(.editor-back-btn),
.main-header.editing-floating.scrolled :deep(.header-actions) {
  background: var(--bg-header);
  backdrop-filter: blur(12px);
  -webkit-backdrop-filter: blur(12px);
  border-radius: var(--radius);
  box-shadow: var(--shadow-sm);
}
.main-header.editing-floating.scrolled :deep(.header-actions) {
  padding: 2px 6px;
}
.main-header.scrolled:not(.editing-floating) {
  border-bottom-color: var(--border-subtle);
}
.menu-toggle { display: none; }
.settings-title {
  flex: 1;
  min-width: 0;
  margin: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.mode-title {
  flex: 1;
  min-width: 0;
  margin: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.header-left {
  display: flex;
  align-items: center;
  flex: 1;
  min-width: 0;
  gap: 6px;
}
.header-actions {
  display: flex;
  align-items: center;
  flex-shrink: 0;
  gap: 6px;
}
.header-folder-display {
  display: flex;
  align-items: center;
  gap: 4px;
  overflow: hidden;
  color: var(--text-secondary);
  font-size: 13px;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.folder-icon {
  font-size: 16px;
  opacity: 0.6;
}
.multiselect-left {
  gap: 8px;
}
.multiselect-count {
  font-size: 13px;
  font-weight: 500;
  color: var(--text);
  white-space: nowrap;
}
.multiselect-toggle-all {
  font-size: 12px;
  color: var(--text-secondary);
  padding: 4px 8px;
  white-space: nowrap;
  flex-shrink: 0;
}
.multiselect-action-btn {
  color: var(--text-secondary);
}
.multiselect-action-btn:hover:not(:disabled) {
  color: var(--text);
  background: var(--border-light);
}
.multiselect-delete-btn:hover:not(:disabled) {
  color: var(--danger);
  background: var(--danger-light);
}
.multiselect-action-btn:disabled {
  opacity: 0.4;
  cursor: default;
}

@media (max-width: 768px) {
  .menu-toggle { display: flex; }
  .main-header { padding: 0 8px; gap: 4px; }
  /* On mobile the editor fills full width, so keep the header cleanly in-flow
     instead of floating over content with arbitrary top offsets. */
  .main-header.editing-floating {
    position: relative;
    padding: 0 8px;
    background: var(--bg-card);
    pointer-events: auto;
    border-bottom: 1px solid transparent;
  }
  .main-header.editing-floating.scrolled {
    border-bottom-color: var(--border-subtle);
  }
  .main-header.editing-floating.scrolled .menu-toggle,
  .main-header.editing-floating.scrolled :deep(.editor-back-btn),
  .main-header.editing-floating.scrolled :deep(.header-actions) {
    background: transparent;
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
    border-radius: 0;
    box-shadow: none;
    padding: 0;
  }
  .header-folder-display { font-size: 14.5px; }
  .settings-title,
  .mode-title { font-size: 17px; }
  .multiselect-left { gap: 4px; }
  .multiselect-count { font-size: 14px; }
  .multiselect-toggle-all { padding: 4px 8px; font-size: 13.5px; }
  .header-actions { gap: 2px; }
}
</style>
