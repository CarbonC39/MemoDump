<template>
  <div v-if="visible" class="modal-overlay" @click.self="$emit('close')">
    <div class="folder-picker-modal" role="dialog" aria-modal="true" aria-labelledby="folder-picker-title">
      <div class="folder-picker-head">
        <h2 id="folder-picker-title" class="picker-title">
          {{ mode === 'move' ? t('modals.moveToFolder') : t('modals.selectFolder') }}
        </h2>
        <button class="picker-close" :title="t('modals.close')" :aria-label="t('modals.close')" @click="$emit('close')">
          <AppIcon name="close" :size="18" />
        </button>
      </div>

      <div class="folder-picker-list">
        <button
          type="button"
          class="folder-picker-item"
          :class="{ active: selected === '' }"
          @click="$emit('update:selected', '')"
        >
          <AppIcon name="home" :size="17" class="folder-picker-icon" />
          <span class="folder-picker-name">{{ t('notes.root') }}</span>
          <AppIcon v-if="selected === ''" name="check" :size="16" class="selected-check" />
        </button>
        <button
          v-for="folder in folders"
          :key="folder.path"
          type="button"
          class="folder-picker-item"
          :class="{ active: selected === folder.path }"
          :style="{ paddingLeft: `${12 + folder.depth * 18}px` }"
          @click="$emit('update:selected', folder.path)"
        >
          <AppIcon name="folder" :size="17" class="folder-picker-icon" />
          <span class="folder-picker-name">{{ folder.name }}</span>
          <AppIcon v-if="selected === folder.path" name="check" :size="16" class="selected-check" />
        </button>
        <div v-if="folders.length === 0" class="folder-picker-empty">{{ t('notes.noFolders') }}</div>
      </div>

      <button v-if="!newFolderActive" type="button" class="btn-new-folder" @click="$emit('start-create')">
        <AppIcon name="create_new_folder" :size="18" />
        <span class="btn-new-folder-label">{{ t('modals.newFolderIn').replace('{folder}', selectedLabel) }}</span>
      </button>
      <div v-else class="folder-picker-new-row">
        <AppIcon name="create_new_folder" :size="16" />
        <span class="folder-picker-new-parent">{{ selected ? selected + '/' : '' }}</span>
        <input
          ref="newFolderInput"
          class="folder-picker-new-input"
          :value="newFolderName"
          :placeholder="t('modals.folderName')"
          @input="$emit('update:new-folder-name', $event.target.value)"
          @keydown.enter.prevent="$emit('submit-create')"
          @keydown.esc.prevent.stop="$emit('cancel-create')"
        />
        <button class="fa-btn-sm" :title="t('modals.create')" @click="$emit('submit-create')">
          <AppIcon name="check" :size="15" />
        </button>
        <button class="fa-btn-sm" :title="t('modals.cancel')" @click="$emit('cancel-create')">
          <AppIcon name="close" :size="15" />
        </button>
      </div>

      <div class="prompt-actions">
        <button class="btn btn-ghost" @click="$emit('close')">{{ t('modals.cancel') }}</button>
        <button class="btn btn-primary" :disabled="sameDestination" @click="$emit('confirm')">
          {{ mode === 'move' ? t('modals.moveHere') : t('modals.selectHere') }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from '../i18n'
import AppIcon from './AppIcon.vue'

const props = defineProps({
  visible: { type: Boolean, default: false },
  selected: { type: String, default: '' },
  newFolderActive: { type: Boolean, default: false },
  newFolderName: { type: String, default: '' },
  folders: { type: Array, default: () => [] },
  mode: { type: String, default: 'move' },
  currentFolder: { type: String, default: '' },
})
defineEmits([
  'close',
  'confirm',
  'start-create',
  'cancel-create',
  'submit-create',
  'update:selected',
  'update:new-folder-name',
])

const { t } = useI18n()
const newFolderInput = ref(null)
const selectedLabel = computed(() => props.selected || t('notes.root'))
const sameDestination = computed(() => props.mode === 'move' && props.selected === props.currentFolder)

watch(() => props.newFolderActive, (active) => {
  if (active) nextTick(() => newFolderInput.value?.focus())
})
</script>

<style scoped>
.modal-overlay {
  position: fixed;
  z-index: 999;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(15, 23, 42, 0.24);
  backdrop-filter: blur(2px);
}
.folder-picker-modal {
  display: flex;
  flex-direction: column;
  width: 380px;
  max-width: calc(100vw - 24px);
  max-height: min(600px, calc(100vh - 40px));
  padding: 18px 20px;
  background: var(--bg-card);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-modal);
}
.folder-picker-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 12px;
}
.picker-title {
  margin: 0;
  color: var(--waterfall-title);
  font-size: 15px;
  font-weight: 600;
}
.picker-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  color: var(--text-muted);
  cursor: pointer;
  background: transparent;
  border: none;
  border-radius: var(--radius-sm);
  transition: color 0.12s, background 0.12s;
}
.picker-close:hover { color: var(--text); background: var(--border-light); }
.btn-new-folder {
  display: flex;
  align-items: center;
  gap: 7px;
  width: 100%;
  max-width: 100%;
  margin-top: 8px;
  padding: 7px 10px;
  overflow: hidden;
  text-overflow: ellipsis;
  color: var(--text-secondary);
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  background: transparent;
  border: none;
  border-radius: var(--radius-sm);
  transition: color 0.12s, background 0.12s;
}
.btn-new-folder .app-icon {
  flex-shrink: 0;
}
.btn-new-folder-label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.btn-new-folder:hover { color: var(--text); background: var(--border-light); }
.folder-picker-new-row {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-top: 8px;
  padding: 7px 10px;
  background: var(--bg);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
}
.folder-picker-new-row .app-icon {
  color: var(--text-secondary);
}
.folder-picker-new-parent {
  max-width: 40%;
  overflow: hidden;
  color: var(--text-muted);
  font-size: 12px;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.folder-picker-new-input {
  flex: 1;
  min-width: 0;
  padding: 2px 0;
  color: var(--text);
  font-family: inherit;
  font-size: 13px;
  background: transparent;
  border: none;
  outline: none;
}
.fa-btn-sm {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  color: var(--text-secondary);
  cursor: pointer;
  background: none;
  border: none;
  border-radius: 4px;
}
.fa-btn-sm:hover { background: var(--border); }
.folder-picker-list {
  flex: 1;
  min-height: 160px;
  max-height: 320px;
  padding: 4px 0;
  overflow-y: auto;
  border-top: 1px solid var(--border-subtle);
  border-bottom: 1px solid var(--border-subtle);
}
.folder-picker-item {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 8px;
  min-height: 36px;
  padding: 6px 12px;
  color: var(--text);
  font-size: 13px;
  cursor: pointer;
  text-align: left;
  background: transparent;
  border: none;
  border-radius: var(--radius-sm);
  transition: background 0.1s, color 0.1s;
}
.folder-picker-item:hover { background: var(--border-light); }
.folder-picker-item.active {
  color: var(--primary-dark);
  font-weight: 600;
  background: var(--primary-bg);
}
.folder-picker-icon {
  flex-shrink: 0;
  color: var(--text-secondary);
}
.folder-picker-item.active .folder-picker-icon {
  color: var(--primary);
}
.folder-picker-name { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.selected-check { flex-shrink: 0; color: var(--primary); }
.folder-picker-empty {
  padding: 20px;
  color: var(--text-muted);
  font-size: 13px;
  text-align: center;
}
.prompt-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 14px;
}
.prompt-actions .btn-primary:disabled { cursor: default; opacity: 0.45; }

@media (max-width: 768px) {
  .folder-picker-modal {
    max-height: 85vh;
    max-height: 85dvh;
    padding: 18px;
  }
  .picker-title { font-size: 17px; }
  .picker-close { width: 36px; height: 36px; }
  .folder-picker-item {
    min-height: 44px;
    font-size: 15px;
    gap: 10px;
  }
  .btn-new-folder {
    min-height: 42px;
    padding: 8px 10px;
    font-size: 14px;
  }
  .folder-picker-new-input { font-size: 16px; }
}

@media (hover: none) {
  .fa-btn-sm {
    width: 28px;
    height: 28px;
  }
}
</style>
