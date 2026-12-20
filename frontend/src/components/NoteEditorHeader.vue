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
      class="save-btn"
      :class="saveStatus === 'synced' ? 'save-btn-clean' : 'save-btn-dirty'"
      :disabled="isSaving"
      :title="saveButtonTitle || withShortcut(t('editor.save'), 'Mod+S')"
      @click="$emit('save')"
    >
      {{ isSaving ? t('status.saving') : t('editor.save') }}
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

const autoSaveIconName = computed(() => (
  effectiveStatus.value === 'synced' ? 'check' : 'save'
))

const autoSaveStateClass = computed(() => ({
  'is-synced': effectiveStatus.value === 'synced',
  'is-dirty': effectiveStatus.value === 'dirty',
  'is-saving': effectiveStatus.value === 'saving',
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

/* Auto-save mode: fixed-size quiet icon indicator — no dot badge, no width jump */
.save-status-icon {
  flex-shrink: 0;
  color: var(--text-muted);
  background: transparent;
  border: 1px solid transparent;
  transition: color 0.2s ease, background-color 0.2s ease, opacity 0.2s ease;
}
.save-status-icon:disabled {
  cursor: wait;
}
.save-status-icon.is-synced {
  color: var(--text-muted);
  opacity: 0.52;
}
.save-status-icon.is-synced:hover {
  opacity: 1;
  color: var(--text-secondary);
  background: var(--border-light);
}
.save-status-icon.is-dirty {
  color: var(--text-secondary);
  opacity: 0.85;
}
.save-status-icon.is-dirty:hover {
  opacity: 1;
  color: var(--text);
  background: var(--border-light);
}
.save-status-icon.is-saving {
  color: var(--text-muted);
  opacity: 0.45;
}

/* Manual-save mode: clear clickable text button */
.save-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  gap: 6px;
  padding: 5px 11px;
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  border-radius: var(--radius-sm);
  transition: background 0.15s, color 0.15s, border-color 0.15s;
}
.save-btn:disabled {
  cursor: wait;
  opacity: 0.65;
}
.save-btn-clean {
  color: var(--text-muted);
  background: transparent;
  border: 1px solid transparent;
}
.save-btn-clean:hover {
  color: var(--text-secondary);
  background: var(--border-light);
}
.save-btn-dirty {
  color: var(--primary-dark);
  background: var(--primary-bg);
  border: 1px solid var(--border-subtle);
}
.save-btn-dirty::before {
  content: '';
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--primary);
  flex-shrink: 0;
}
.save-btn-dirty:hover {
  background: var(--primary-bg);
  border-color: var(--border);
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
  .save-btn {
    min-height: 36px;
    padding: 6px 12px;
    font-size: 14px;
    margin-right: 2px;
  }
  .save-status-problem {
    min-height: 34px;
    padding: 4px 12px;
    font-size: 13px;
  }
}
</style>
