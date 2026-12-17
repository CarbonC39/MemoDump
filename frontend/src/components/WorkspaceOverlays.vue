<template>
  <!-- File drop overlay -->
  <div v-if="fileDropOnly && isFileDragOver" class="file-drop-overlay">
    <div class="file-drop-inner">
      <span class="material-icons-outlined">upload_file</span>
      <p>{{ t('notes.dropToImport') }}</p>
    </div>
  </div>
  <template v-if="!fileDropOnly">
    <FolderPickerDialog
      :visible="folderPicker.visible"
      :selected="folderPicker.selected"
      :new-folder-active="folderPicker.newFolderActive"
      :new-folder-name="folderPicker.newFolderName"
      :folders="flatFoldersForPicker"
      :mode="folderPicker.mode"
      :current-folder="folderPicker.currentFolder"
      @update:selected="$emit('update:selected', $event)"
      @update:new-folder-name="$emit('update:new-folder-name', $event)"
      @close="$emit('close-folder-picker')"
      @confirm="$emit('confirm')"
      @start-create="$emit('start-create')"
      @cancel-create="$emit('cancel-create')"
      @submit-create="$emit('submit-create')"
    />

    <BasicDialogs
      :prompt-visible="promptVisible"
      :prompt-title="promptTitle"
      :prompt-value="promptValue"
      :confirm-dialog="confirmDialog"
      :copy-dialog="copyDialog"
      @update:prompt-value="$emit('update:prompt-value', $event)"
      @submit-prompt="$emit('submit-prompt')"
      @cancel-prompt="$emit('cancel-prompt')"
      @accept-confirm="$emit('accept-confirm')"
      @cancel-confirm="$emit('cancel-confirm')"
      @close-copy="$emit('close-copy')"
      @copy="$emit('copy-dialog-text', $event)"
    />

    <!-- Note Preview Modal -->
    <NotePreviewModal
      :visible="previewVisible"
      :note="previewNote"
      @close="$emit('close-preview')"
      @edit="$emit('preview-edit', $event)"
      @copy="$emit('preview-copy', $event)"
      @open-menu="(...args) => $emit('preview-open-menu', ...args)"
      @updated="$emit('preview-updated', $event)"
    />

    <!-- Context Menu -->
    <ContextMenu v-if="contextMenu.visible" :visible="contextMenu.visible" :x="contextMenu.x" :y="contextMenu.y"
      @edit="$emit('edit')" @copy="$emit('copy-note-content')" @duplicate="$emit('duplicate')"
      @download="$emit('download')" @move="$emit('move')" @delete="$emit('delete')" @close="$emit('close-context-menu')" />
  </template>
</template>

<script setup>
import { useI18n } from '../i18n'
import BasicDialogs from './BasicDialogs.vue'
import FolderPickerDialog from './FolderPickerDialog.vue'
import ContextMenu from './ContextMenu.vue'
import NotePreviewModal from './NotePreviewModal.vue'

defineProps({
  fileDropOnly: Boolean,
  isFileDragOver: Boolean,
  folderPicker: Object,
  flatFoldersForPicker: Array,
  promptVisible: Boolean,
  promptTitle: String,
  promptValue: String,
  confirmDialog: Object,
  copyDialog: Object,
  contextMenu: Object,
  previewVisible: Boolean,
  previewNote: Object,
})
defineEmits([
  'update:selected',
  'update:new-folder-name',
  'close-folder-picker',
  'confirm',
  'start-create',
  'cancel-create',
  'submit-create',
  'update:prompt-value',
  'submit-prompt',
  'cancel-prompt',
  'accept-confirm',
  'cancel-confirm',
  'close-copy',
  'copy-dialog-text',
  'edit',
  'copy-note-content',
  'duplicate',
  'download',
  'move',
  'delete',
  'close-context-menu',
  'close-preview',
  'preview-edit',
  'preview-copy',
  'preview-open-menu',
  'preview-updated',
])

const { t } = useI18n()
</script>

<style scoped>
/* ===== FILE DROP OVERLAY ===== */
.file-drop-overlay {
  position: fixed;
  inset: 0;
  z-index: 500;
  background: rgba(100, 149, 237, 0.10);
  backdrop-filter: blur(2px);
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none;
}
.file-drop-inner {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 12px;
  background: var(--bg-card);
  border: 2px dashed var(--primary);
  border-radius: var(--radius-lg);
  padding: 48px 64px;
  color: var(--primary-dark);
  font-size: 15px;
  font-weight: 600;
  box-shadow: var(--shadow-md);
}
.file-drop-inner .material-icons-outlined {
  font-size: 48px;
  color: var(--primary);
}
</style>
