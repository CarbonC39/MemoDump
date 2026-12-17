<template>
  <div
    v-if="visible && modalReady"
    class="preview-backdrop"
    role="dialog"
    aria-modal="true"
    @click.self="$emit('close')"
  >
    <div class="preview-modal">
      <div
        class="preview-topbar"
        :class="{ 'preview-topbar--compact': !activeNote?.hasCustomName }"
      >
        <h2 v-if="activeNote?.hasCustomName" class="preview-title">{{ activeNote.name }}</h2>
        <div class="preview-actions">
          <button
            type="button"
            class="btn btn-icon btn-ghost preview-action-btn"
            :title="t('actions.edit')"
            :aria-label="t('actions.edit')"
            @click="$emit('edit', activeNote)"
          >
            <AppIcon name="edit" :size="18" />
          </button>
          <button
            type="button"
            class="btn btn-icon btn-ghost preview-action-btn"
            :title="t('actions.copyFullText')"
            :aria-label="t('actions.copyFullText')"
            @click="$emit('copy', activeNote)"
          >
            <AppIcon name="content_copy" :size="18" />
          </button>
          <button
            type="button"
            class="btn btn-icon btn-ghost preview-action-btn"
            aria-haspopup="menu"
            @click.stop="$emit('open-menu', $event, activeNote)"
          >
            <AppIcon name="more_vert" :size="18" />
          </button>
          <button
            type="button"
            class="btn btn-icon btn-ghost preview-action-btn"
            @click="$emit('close')"
          >
            <AppIcon name="close" :size="18" />
          </button>
        </div>
      </div>

      <div
        class="preview-body"
        :class="{ 'preview-body--untitled': !activeNote?.hasCustomName }"
      >
        <div v-if="loading" class="preview-loading">
          <p class="preview-status">{{ t('preview.loading') }}</p>
        </div>
        <div
          v-else
          ref="proseEl"
          class="md-prose preview-prose"
          @click="onProseClick"
          @dblclick="onProseDblClick"
          v-html="renderedHtml"
        ></div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, h, nextTick, onBeforeUnmount, onMounted, ref, render, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import apiClient from '../api'
import { useI18n } from '../i18n'
import { resolvePending } from '../composables/mediaOutbox'
import { showToast } from '../composables/useToast'
import { renderMarkdownPreview, toggleTaskCheckboxInMarkdown } from '../utils/markdownPreview'

const props = defineProps({
  visible: { type: Boolean, default: false },
  note: { type: Object, default: null },
  api: { type: Object, default: () => apiClient },
})

const emit = defineEmits(['close', 'edit', 'copy', 'open-menu', 'updated'])

const { t } = useI18n()
const proseEl = ref(null)
const loading = ref(false)
const modalReady = ref(false)
const content = ref('')
const tags = ref([])
const revision = ref(null)
const loadedNote = ref(null)
let loadSeq = 0
let readyTimer = null

const activeNote = computed(() => loadedNote.value || props.note)

const renderedHtml = computed(() => renderMarkdownPreview(content.value, resolvePending))

function clearReadyTimer() {
  if (readyTimer !== null) {
    clearTimeout(readyTimer)
    readyTimer = null
  }
}

async function loadFullNote() {
  if (!props.visible || !props.note?.path) return
  const seq = ++loadSeq
  clearReadyTimer()
  loading.value = true
  content.value = ''
  tags.value = props.note.tags ? [...props.note.tags] : []
  revision.value = null
  loadedNote.value = null
  readyTimer = setTimeout(() => {
    readyTimer = null
    if (seq === loadSeq && props.visible) {
      modalReady.value = true
    }
  }, 180)
  try {
    const res = await props.api.getNote(props.note.path)
    if (seq !== loadSeq) return
    const data = res?.data || {}
    content.value = data.content || ''
    tags.value = data.tags || props.note.tags || []
    revision.value = data.revision ?? null
    loadedNote.value = { ...props.note, ...data, path: props.note.path }
  } catch (err) {
    if (seq === loadSeq) {
      content.value = props.note.preview || ''
    }
  } finally {
    if (seq === loadSeq) {
      clearReadyTimer()
      loading.value = false
      modalReady.value = true
    }
  }
}

async function copyCodeText(text) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      showToast(t('toast.copied'))
      return
    }
  } catch (_) {}
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0.01;'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(ta)
    if (ok) showToast(t('toast.copied'))
  } catch (_) {}
}

function injectCodeCopyButtons() {
  const root = proseEl.value
  if (!root) return
  const pres = root.querySelectorAll('pre')
  for (const pre of pres) {
    if (pre.querySelector('.code-copy-btn')) continue
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'code-copy-btn'
    btn.title = t('preview.copyCode')
    btn.setAttribute('aria-label', t('preview.copyCode'))
    render(h(AppIcon, { name: 'content_copy', size: 15 }), btn)
    btn.addEventListener('click', (e) => {
      e.stopPropagation()
      const code = pre.querySelector('code')?.textContent ?? pre.textContent ?? ''
      void copyCodeText(code)
    })
    pre.appendChild(btn)
  }
}

watch([() => props.visible, () => props.note?.path], ([visible], prev = []) => {
  const [prevVisible] = prev
  if (!visible) {
    clearReadyTimer()
    modalReady.value = false
    return
  }
  if (!prevVisible) {
    modalReady.value = false
  }
  void loadFullNote()
}, { immediate: true })

watch([renderedHtml, () => props.visible, loading, modalReady], async ([, visible, isLoading, isReady]) => {
  if (!visible || isLoading || !isReady) return
  await nextTick()
  injectCodeCopyButtons()
})

async function onProseClick(event) {
  const target = event.target
  if (!(target instanceof HTMLInputElement) || target.type !== 'checkbox') return
  const rawIdx = target.dataset.taskIndex
  if (rawIdx === undefined) return
  const taskIndex = Number(rawIdx)
  const updated = toggleTaskCheckboxInMarkdown(content.value, taskIndex)
  if (updated === content.value) return
  try {
    const res = await props.api.updateNote(props.note.path, {
      content: updated,
      tags: tags.value,
      baseRevision: revision.value,
    })
    content.value = updated
    if (res?.data?.revision !== undefined) {
      revision.value = res.data.revision
    }
    emit('updated', { path: props.note.path, content: updated, tags: tags.value })
  } catch (err) {
    // Revert visual checkbox state if save failed
    target.checked = !target.checked
  }
}

function onProseDblClick() {
  window.getSelection()?.removeAllRanges()
  emit('edit', activeNote.value)
}

function onKeydown(event) {
  if (event.key === 'Escape' && props.visible && !event.defaultPrevented) {
    emit('close')
  }
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => {
  clearReadyTimer()
  window.removeEventListener('keydown', onKeydown)
})
</script>

<style scoped>
.preview-backdrop {
  position: fixed;
  inset: 0;
  z-index: 900;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  background: rgba(15, 23, 42, 0.24);
  backdrop-filter: blur(2px);
}
.preview-modal {
  display: flex;
  flex-direction: column;
  width: 100%;
  max-width: 700px;
  max-height: 82vh;
  background: var(--bg-card);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-modal);
  overflow: hidden;
}
.preview-topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 14px 6px 24px;
  flex-shrink: 0;
}
.preview-topbar--compact {
  padding: 10px 12px 0;
  justify-content: flex-end;
}
.preview-title {
  margin: 0;
  min-width: 0;
  color: var(--waterfall-title);
  font-size: 18px;
  font-weight: 600;
  line-height: 1.35;
  word-break: break-word;
}
.preview-actions {
  display: flex;
  align-items: center;
  gap: 2px;
  margin-left: auto;
  flex-shrink: 0;
}
.preview-action-btn {
  width: 32px;
  height: 32px;
  color: var(--text-secondary);
  border-radius: var(--radius-sm);
}
.preview-action-btn:hover {
  color: var(--text);
  background: var(--border-light);
}
.preview-body {
  flex: 1;
  overflow-y: auto;
  padding: 8px 24px 24px;
}
.preview-body--untitled {
  padding: 4px 24px 24px;
}
.preview-loading {
  min-height: 180px;
}
.preview-status {
  margin: 0;
  color: var(--text-muted);
  font-size: 13px;
}
.preview-prose {
  padding: 0;
  user-select: text;
}
.preview-prose :deep(> :first-child) {
  margin-top: 0;
}
.preview-prose :deep(> :last-child) {
  margin-bottom: 0;
}
.preview-prose :deep(pre) {
  position: relative;
}
.preview-prose :deep(.code-copy-btn) {
  position: absolute;
  top: 8px;
  right: 8px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-sm);
  background: var(--bg-card);
  color: var(--text-secondary);
  cursor: pointer;
  opacity: 0.75;
}
.preview-prose :deep(.code-copy-btn:hover) {
  opacity: 1;
  color: var(--text);
}

@media (max-width: 768px) {
  .preview-backdrop {
    padding: 12px;
  }
  .preview-modal {
    max-height: 88vh;
  }
  .preview-topbar {
    padding: 12px 12px 6px 16px;
  }
  .preview-topbar--compact {
    padding: 10px 12px 0;
  }
  .preview-body {
    padding: 8px 16px 20px;
  }
  .preview-body--untitled {
    padding: 4px 16px 20px;
  }
}
</style>
