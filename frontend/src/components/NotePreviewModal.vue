<template>
  <div
    v-if="visible"
    class="preview-backdrop"
    role="dialog"
    aria-modal="true"
    @click.self="$emit('close')"
  >
    <div class="preview-modal">
      <div class="preview-topbar">
        <span class="preview-hint">{{ t('preview.doubleClickToEdit') }}</span>
        <div class="preview-actions">
          <button
            type="button"
            class="btn btn-icon btn-ghost preview-action-btn"
            :title="t('actions.edit')"
            :aria-label="t('actions.edit')"
            @click="$emit('edit', activeNote)"
          >
            <span class="material-icons-outlined">edit</span>
          </button>
          <button
            type="button"
            class="btn btn-icon btn-ghost preview-action-btn"
            :title="t('actions.copyFullText')"
            :aria-label="t('actions.copyFullText')"
            @click="$emit('copy', activeNote)"
          >
            <span class="material-icons-outlined">content_copy</span>
          </button>
          <button
            type="button"
            class="btn btn-icon btn-ghost preview-action-btn"
            aria-haspopup="menu"
            @click.stop="$emit('open-menu', $event, activeNote)"
          >
            <span class="material-icons-outlined">more_vert</span>
          </button>
          <button
            type="button"
            class="btn btn-icon btn-ghost preview-action-btn"
            @click="$emit('close')"
          >
            <span class="material-icons-outlined">close</span>
          </button>
        </div>
      </div>

      <div class="preview-body">
        <h2 v-if="activeNote?.hasCustomName" class="preview-title">{{ activeNote.name }}</h2>

        <div v-if="folderPath || formattedTime || tags.length" class="preview-meta">
          <span v-if="folderPath" class="preview-meta-item">
            <span class="material-icons-outlined preview-meta-icon" aria-hidden="true">folder_open</span>
            <span>{{ folderPath }}</span>
          </span>
          <span v-if="formattedTime" class="preview-meta-item">{{ formattedTime }}</span>
          <div v-if="tags.length" class="preview-tags">
            <span v-for="tag in tags" :key="tag" class="tag">{{ tag }}</span>
          </div>
        </div>

        <p v-if="loading" class="preview-status">{{ t('preview.loading') }}</p>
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
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import apiClient from '../api'
import { useI18n } from '../i18n'
import { resolvePending } from '../composables/mediaOutbox'
import { showToast } from '../composables/useToast'
import { formatRelativeTime } from '../utils'
import { renderMarkdownPreview, toggleTaskCheckboxInMarkdown } from '../utils/markdownPreview'

const props = defineProps({
  visible: { type: Boolean, default: false },
  note: { type: Object, default: null },
  api: { type: Object, default: () => apiClient },
})

const emit = defineEmits(['close', 'edit', 'copy', 'open-menu', 'updated'])

const { t, locale } = useI18n()
const proseEl = ref(null)
const loading = ref(false)
const content = ref('')
const tags = ref([])
const revision = ref(null)
const loadedNote = ref(null)
let loadSeq = 0

const activeNote = computed(() => loadedNote.value || props.note)

const folderPath = computed(() => {
  const path = props.note?.path || ''
  const parts = path.split('/')
  return parts.length > 1 ? parts.slice(0, -1).join('/') : ''
})

const formattedTime = computed(() => {
  const modTime = activeNote.value?.modTime ?? activeNote.value?.modifiedAt ?? 0
  return formatRelativeTime(modTime, locale.value)
})

const renderedHtml = computed(() => renderMarkdownPreview(content.value, resolvePending))

async function loadFullNote() {
  if (!props.visible || !props.note?.path) return
  const seq = ++loadSeq
  loading.value = true
  content.value = ''
  tags.value = props.note.tags ? [...props.note.tags] : []
  revision.value = null
  loadedNote.value = null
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
    if (seq === loadSeq) loading.value = false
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
    btn.innerHTML = '<span class="material-icons-outlined">content_copy</span>'
    btn.addEventListener('click', (e) => {
      e.stopPropagation()
      const code = pre.querySelector('code')?.textContent ?? pre.textContent ?? ''
      void copyCodeText(code)
    })
    pre.appendChild(btn)
  }
}

watch([() => props.visible, () => props.note?.path], ([visible]) => {
  if (visible) void loadFullNote()
}, { immediate: true })

watch([renderedHtml, () => props.visible, loading], async ([, visible, isLoading]) => {
  if (!visible || isLoading) return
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
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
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
  padding: 10px 14px 8px 18px;
  flex-shrink: 0;
}
.preview-hint {
  color: var(--text-muted);
  font-size: 12px;
}
.preview-actions {
  display: flex;
  align-items: center;
  gap: 2px;
}
.preview-action-btn {
  width: 32px;
  height: 32px;
  color: var(--text-secondary);
  border-radius: var(--radius);
}
.preview-action-btn:hover {
  color: var(--text);
  background: var(--border-light);
}
.preview-action-btn .material-icons-outlined {
  font-size: 18px;
}
.preview-body {
  flex: 1;
  overflow-y: auto;
  padding: 4px 24px 24px;
}
.preview-title {
  margin: 0 0 8px;
  color: var(--text);
  font-size: 20px;
  font-weight: 600;
  word-break: break-word;
}
.preview-meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 12px;
  margin-bottom: 16px;
  color: var(--text-muted);
  font-size: 12px;
}
.preview-meta-item {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.preview-meta-icon {
  font-size: 14px;
}
.preview-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.preview-status {
  color: var(--text-muted);
  font-size: 13px;
}
.preview-prose {
  font-size: 15px;
  line-height: 1.7;
  user-select: text;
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
  border: 1px solid var(--border);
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
.preview-prose :deep(.code-copy-btn .material-icons-outlined) {
  font-size: 15px;
}

@media (max-width: 768px) {
  .preview-backdrop {
    padding: 12px;
  }
  .preview-modal {
    max-height: 88vh;
  }
  .preview-body {
    padding: 4px 16px 20px;
  }
}
</style>
