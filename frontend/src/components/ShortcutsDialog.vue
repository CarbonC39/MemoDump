<template>
  <div v-if="visible" class="modal-overlay" @click.self="$emit('close')">
    <div
      class="modal-card shortcuts-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-dialog-title"
    >
      <div class="shortcuts-header">
        <h2 id="shortcuts-dialog-title" class="shortcuts-title">{{ t('shortcuts.title') }}</h2>
        <button
          type="button"
          class="shortcuts-close"
          :title="t('actions.close')"
          :aria-label="t('actions.close')"
          @click="$emit('close')"
        >
          <AppIcon name="close" :size="18" />
        </button>
      </div>

      <div class="shortcuts-body">
        <div class="shortcuts-grid">
          <section class="shortcuts-group">
            <h3 class="shortcuts-group-title">{{ t('shortcuts.groupNavigation') }}</h3>
            <dl class="shortcuts-list">
              <div class="shortcut-row">
                <dt>{{ t('shortcuts.search') }}</dt>
                <dd><kbd>{{ formatShortcut('Mod+K') }}</kbd></dd>
              </div>
              <div class="shortcut-row">
                <dt>{{ t('shortcuts.newNote') }}</dt>
                <dd>
                  <kbd>{{ formatShortcut('Mod+N') }}</kbd>
                  <span class="shortcut-sep">/</span>
                  <kbd>{{ formatShortcut('Alt+N') }}</kbd>
                </dd>
              </div>
              <div class="shortcut-row">
                <dt>{{ t('shortcuts.closeOrBack') }}</dt>
                <dd><kbd>{{ formatShortcut('Esc') }}</kbd></dd>
              </div>
              <div class="shortcut-row">
                <dt>{{ t('shortcuts.openShortcuts') }}</dt>
                <dd><kbd>?</kbd></dd>
              </div>
            </dl>
          </section>

          <section class="shortcuts-group">
            <h3 class="shortcuts-group-title">{{ t('shortcuts.groupPreview') }}</h3>
            <dl class="shortcuts-list">
              <div class="shortcut-row">
                <dt>{{ t('shortcuts.editFromPreview') }}</dt>
                <dd>
                  <kbd>E</kbd>
                  <span class="shortcut-sep">/</span>
                  <span class="shortcut-note">{{ t('shortcuts.doubleClickPreview') }}</span>
                </dd>
              </div>
              <div class="shortcut-row">
                <dt>{{ t('shortcuts.toggleTask') }}</dt>
                <dd><span class="shortcut-note">{{ t('shortcuts.clickCheckbox') }}</span></dd>
              </div>
              <div class="shortcut-row">
                <dt>{{ t('shortcuts.closePreview') }}</dt>
                <dd><kbd>{{ formatShortcut('Esc') }}</kbd></dd>
              </div>
            </dl>
          </section>

          <section class="shortcuts-group">
            <h3 class="shortcuts-group-title">{{ t('shortcuts.groupEditor') }}</h3>
            <dl class="shortcuts-list">
              <div class="shortcut-row">
                <dt>{{ t('shortcuts.save') }}</dt>
                <dd><kbd>{{ formatShortcut('Mod+S') }}</kbd></dd>
              </div>
              <div class="shortcut-row">
                <dt>{{ t('shortcuts.toggleMode') }}</dt>
                <dd><kbd>{{ formatShortcut('Mod+Shift+M') }}</kbd></dd>
              </div>
              <div class="shortcut-row">
                <dt>{{ t('shortcuts.slashMenu') }}</dt>
                <dd><kbd>/</kbd></dd>
              </div>
              <div class="shortcut-row">
                <dt>{{ t('shortcuts.bold') }}</dt>
                <dd><kbd>{{ formatShortcut('Mod+B') }}</kbd></dd>
              </div>
              <div class="shortcut-row">
                <dt>{{ t('shortcuts.italic') }}</dt>
                <dd><kbd>{{ formatShortcut('Mod+I') }}</kbd></dd>
              </div>
              <div class="shortcut-row">
                <dt>{{ t('shortcuts.strike') }}</dt>
                <dd><kbd>{{ formatShortcut('Mod+Shift+S') }}</kbd></dd>
              </div>
              <div class="shortcut-row">
                <dt>{{ t('shortcuts.inlineCode') }}</dt>
                <dd><kbd>{{ formatShortcut('Mod+E') }}</kbd></dd>
              </div>
              <div class="shortcut-row">
                <dt>{{ t('shortcuts.insertImage') }}</dt>
                <dd><span class="shortcut-note">{{ t('shortcuts.pasteOrDropImage') }}</span></dd>
              </div>
            </dl>
          </section>

          <section class="shortcuts-group">
            <h3 class="shortcuts-group-title">{{ t('shortcuts.groupTips') }}</h3>
            <ul class="shortcuts-tips">
              <li>{{ t('shortcuts.dragImport') }}</li>
              <li>{{ t('shortcuts.dragMove') }}</li>
              <li>{{ t('shortcuts.doubleClickFolder') }}</li>
              <li>{{ t('shortcuts.doubleClickResizer') }}</li>
              <li>{{ t('shortcuts.searchTagTip') }}</li>
            </ul>
          </section>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { onBeforeUnmount, watch } from 'vue'
import { useI18n } from '../i18n'
import { formatShortcut } from '../utils/shortcuts'
import AppIcon from './AppIcon.vue'

const props = defineProps({
  visible: { type: Boolean, default: false },
})
const emit = defineEmits(['close'])

const { t } = useI18n()

function onKeydown(event) {
  if (event.key !== 'Escape') return
  event.preventDefault()
  event.stopPropagation()
  emit('close')
}

watch(() => props.visible, (visible) => {
  if (visible) {
    document.addEventListener('keydown', onKeydown, true)
  } else {
    document.removeEventListener('keydown', onKeydown, true)
  }
}, { immediate: true })

onBeforeUnmount(() => {
  document.removeEventListener('keydown', onKeydown, true)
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
  padding: 16px;
  background: rgba(15, 23, 42, 0.24);
  backdrop-filter: blur(2px);
}
.modal-card {
  width: 680px;
  max-width: 100%;
  max-height: min(640px, calc(100vh - 32px));
  display: flex;
  flex-direction: column;
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-modal);
  overflow: hidden;
}
.shortcuts-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 20px;
  border-bottom: 1px solid var(--border-subtle);
}
.shortcuts-title {
  margin: 0;
  color: var(--waterfall-title);
  font-size: 16px;
  font-weight: 600;
}
.shortcuts-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  color: var(--text-muted);
  background: transparent;
  border: none;
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: color 0.12s, background 0.12s;
}
.shortcuts-close:hover {
  color: var(--text);
  background: var(--border-light);
}
.shortcuts-body {
  padding: 18px 20px 20px;
  overflow-y: auto;
}
.shortcuts-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 20px 24px;
}
.shortcuts-group-title {
  margin: 0 0 10px;
  color: var(--text-secondary);
  font-size: 12px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.shortcuts-list {
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.shortcut-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font-size: 13px;
  line-height: 1.4;
}
.shortcut-row dt {
  color: var(--text);
  font-weight: 400;
}
.shortcut-row dd {
  margin: 0;
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  gap: 4px;
  color: var(--text-secondary);
  text-align: right;
}
kbd {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 22px;
  height: 22px;
  padding: 0 6px;
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 600;
  color: var(--text);
  background: var(--primary-bg);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
}
.shortcut-sep {
  color: var(--text-muted);
  font-size: 12px;
}
.shortcut-note {
  color: var(--text-secondary);
  font-size: 12px;
}
.shortcuts-tips {
  margin: 0;
  padding-left: 16px;
  display: flex;
  flex-direction: column;
  gap: 7px;
  color: var(--text-secondary);
  font-size: 12.5px;
  line-height: 1.45;
}

@media (max-width: 768px) {
  .modal-card {
    max-height: 85vh;
    max-height: 85dvh;
  }
  .shortcuts-grid {
    grid-template-columns: 1fr;
    gap: 18px;
  }
  .shortcuts-header {
    padding: 14px 16px;
  }
  .shortcuts-body {
    padding: 14px 16px 16px;
  }
  .shortcut-row {
    flex-wrap: wrap;
    gap: 4px 12px;
  }
  .shortcut-row dd {
    flex-shrink: 1;
    flex-wrap: wrap;
    justify-content: flex-end;
    text-align: right;
  }
}
</style>
