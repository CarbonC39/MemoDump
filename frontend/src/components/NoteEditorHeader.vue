<template>
  <button
    class="btn btn-icon btn-ghost editor-back-btn"
    :title="withShortcut(hasPrevPage ? t('editor.back') : t('editor.allNotes'), 'Esc')"
    :aria-label="hasPrevPage ? t('editor.back') : t('editor.allNotes')"
    @click="$emit('back')"
  >
    <AppIcon :name="hasPrevPage ? 'arrow_back' : 'home'" :size="20" />
  </button>

  <div class="header-actions">
    <button
      v-if="isProblem"
      class="save-status-problem"
      :class="saveStatus === 'offline' ? 'is-offline' : 'is-danger'"
      :disabled="isSaving"
      :title="saveButtonTitle || withShortcut(problemLabel, 'Mod+S')"
      :aria-label="problemLabel"
      @click="$emit('save')"
    >
      <AppIcon
        :name="saveStatus === 'offline' ? 'cloud_off' : 'error_outline'"
        :size="15"
        class="save-btn-icon"
      />
      <span>{{ problemLabel }}</span>
    </button>

    <template v-else-if="autoSaveEnabled">
      <button
        v-if="saveStatus !== 'synced' || canDelete"
        class="btn btn-sm btn-icon save-status-icon"
        :class="autoSaveStateClass"
        :data-save-status="effectiveStatus"
        :disabled="isSaving"
        :title="saveButtonTitle || withShortcut(quietStatusLabel, 'Mod+S')"
        :aria-label="quietStatusLabel"
        @click="$emit('save')"
      >
        <AppIcon :name="autoSaveIconName" :size="18" class="action-icon" />
      </button>
    </template>

    <button
      v-else
      class="btn btn-sm btn-icon save-btn"
      :class="manualSaveStateClass"
      :data-save-status="effectiveStatus"
      :disabled="isSaving"
      :title="saveButtonTitle || withShortcut(manualStatusLabel, 'Mod+S')"
      :aria-label="manualStatusLabel"
      @click="$emit('save')"
    >
      <AppIcon name="save" :size="18" class="action-icon" />
    </button>

    <button
      class="btn btn-sm btn-icon btn-ghost"
      :title="withShortcut(editorMode === 'wysiwyg' ? t('editor.switchToRaw') : t('editor.switchToRich'), 'Mod+Shift+M')"
      :aria-label="editorMode === 'wysiwyg' ? t('editor.switchToRaw') : t('editor.switchToRich')"
      @click="$emit('toggle-mode')"
    >
      <AppIcon
        :name="editorMode === 'wysiwyg' ? 'code' : 'visibility'"
        :size="18"
        class="action-icon"
      />
    </button>

    <button
      v-if="canDelete"
      class="btn btn-sm btn-icon btn-danger-subtle"
      :title="t('editor.deleteNote')"
      :aria-label="t('editor.deleteNote')"
      @click="$emit('delete')"
    >
      <AppIcon name="delete_outline" :size="18" class="action-icon" />
    </button>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from '../i18n'
import { withShortcut } from '../utils/shortcuts'
import AppIcon from './AppIcon.vue'

const props = defineProps({
  hasPrevPage: { type: Boolean, default: false },
  editorMode: { type: String, required: true },
  autoSaveEnabled: { type: Boolean, default: true },
  saveStatus: { type: String, default: 'synced' },
  isSaving: { type: Boolean, default: false },
  canDelete: { type: Boolean, default: false },
  saveButtonTitle: { type: String, default: '' },
})
defineEmits([
  'back',
  'toggle-mode',
  'save',
  'delete',
])

const { t } = useI18n()

const isProblem = computed(() =>
  props.saveStatus === 'offline' || props.saveStatus === 'error' || props.saveStatus === 'conflict',
)

const effectiveStatus = computed(() => (
  props.isSaving || props.saveStatus === 'saving' ? 'saving' : props.saveStatus
))

const problemLabel = computed(() => {
  if (props.saveStatus === 'offline') return t('status.offlineShort')
  if (props.saveStatus === 'conflict') return t('status.conflictShort')
  return t('status.errorShort')
})

const quietStatusLabel = computed(() => {
  if (effectiveStatus.value === 'saving') return t('status.saving')
  if (effectiveStatus.value === 'dirty') return t('status.unsaved')
  return t('status.saved')
})

const manualStatusLabel = computed(() => (
  effectiveStatus.value === 'saving' ? t('status.saving') : t('editor.save')
))

const autoSaveIconName = computed(() => (
  effectiveStatus.value === 'synced' ? 'check' : 'save'
))

const autoSaveStateClass = computed(() => ({
  'is-synced': effectiveStatus.value === 'synced',
  'is-dirty': effectiveStatus.value === 'dirty',
  'is-saving': effectiveStatus.value === 'saving',
}))

const manualSaveStateClass = computed(() => ({
  'save-btn-saving': effectiveStatus.value === 'saving',
  'save-btn-clean': effectiveStatus.value === 'synced',
  'save-btn-dirty': effectiveStatus.value !== 'synced' && effectiveStatus.value !== 'saving',
}))
</script>

<style scoped>
.editor-back-btn {
  display: flex;
  flex-shrink: 0;
}
.header-actions {
  display: flex;
  align-items: center;
  flex-shrink: 0;
  gap: 6px;
  margin-left: auto;
}
.btn-danger-subtle { color: var(--text-muted); }
.btn-danger-subtle:hover {
  color: var(--danger);
  background: var(--danger-light);
}

/* Fixed-size calm icon indicator — zero layout shift across synced/dirty/saving */
.save-status-icon,
.save-btn {
  position: relative;
  flex-shrink: 0;
  color: var(--text-muted);
  background: transparent;
  border: 1px solid transparent;
  transition: color 0.18s ease, background-color 0.18s ease, border-color 0.18s ease, opacity 0.18s ease;
}
.save-status-icon:disabled,
.save-btn:disabled {
  cursor: wait;
}

.save-status-icon.is-synced {
  color: var(--text-muted);
  opacity: 0.62;
}
.save-status-icon.is-synced:hover {
  opacity: 1;
  color: var(--text-secondary);
  background: var(--border-light);
}

.save-status-icon.is-dirty {
  color: var(--text-secondary);
}
.save-status-icon.is-dirty:hover {
  color: var(--primary-dark);
  background: var(--primary-bg);
}

.save-status-icon.is-saving,
.save-btn-saving {
  color: var(--primary);
  animation: save-breathe 1.3s ease-in-out infinite;
}

/* Small calm corner dot when there are unsaved changes */
.save-status-icon.is-dirty::after,
.save-btn-dirty::after {
  content: '';
  position: absolute;
  top: 5px;
  right: 5px;
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: var(--primary);
  pointer-events: none;
}

.save-btn-clean {
  color: var(--text-muted);
  opacity: 0.72;
}
.save-btn-clean:hover {
  opacity: 1;
  color: var(--text-secondary);
  background: var(--border-light);
}
.save-btn-dirty {
  color: var(--primary-dark);
  background: var(--primary-bg);
  border-color: var(--border-subtle);
}
.save-btn-dirty:hover {
  border-color: var(--border);
}

@keyframes save-breathe {
  0%, 100% { opacity: 0.9; }
  50% { opacity: 0.4; }
}

.save-status-problem {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  gap: 4px;
  padding: 4px 10px;
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 600;
  border-radius: 100px;
  border: 1px solid transparent;
  cursor: pointer;
  transition: opacity 0.12s;
}
.save-status-problem.is-offline {
  color: var(--text-secondary);
  background: var(--border-light);
  border-color: var(--border);
}
.save-status-problem.is-danger {
  color: var(--danger);
  background: var(--danger-light);
}
.save-status-problem:hover { opacity: 0.85; }
.save-status-problem:disabled {
  cursor: wait;
  opacity: 0.65;
}

@media (max-width: 768px) {
  .header-actions {
    gap: 2px;
  }
  .action-icon {
    width: 20px;
    height: 20px;
  }
  .save-status-icon.is-dirty::after,
  .save-btn-dirty::after {
    top: 7px;
    right: 7px;
    width: 6px;
    height: 6px;
  }
  .save-status-problem {
    min-height: 34px;
    padding: 4px 12px;
    font-size: 13px;
  }
}
</style>
