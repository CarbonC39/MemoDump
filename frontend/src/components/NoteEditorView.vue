<template>
  <div class="editor-wrap" @compositionstart="$emit('composition', true)" @compositionend="$emit('composition', false)">
    <div class="editor-paper-meta">
      <input
        class="editor-title-input"
        :value="name"
        :placeholder="t('editor.titlePlaceholder')"
        :aria-label="t('editor.untitled')"
        @input="updateName"
      />
      <div class="editor-meta-row">
        <button
          type="button"
          class="note-folder-btn"
          :title="t('notes.selectFolder')"
          :aria-label="t('notes.selectFolder')"
          @click="$emit('pick-folder')"
        >
          <AppIcon :name="folder ? 'folder' : 'home'" :size="14" />
          <span class="note-folder-label">{{ folder || t('notes.root') }}</span>
        </button>
        <div class="note-tags-inline">
          <span v-for="(item, index) in tags" :key="`${item}-${index}`" class="tag">
            {{ item }}<span class="remove" @click="removeTag(index)">×</span>
          </span>
          <input
            class="tag-inline-input"
            :value="tagInput"
            :placeholder="t('notes.tagPlaceholder')"
            @input="onTagInput"
            @keydown="e => { if (e.key === 'Enter') { e.preventDefault(); $emit('add-tag') } else if (e.key === 'Backspace' && !tagInput && tags.length && !e.isComposing) { e.preventDefault(); removeTag(tags.length - 1) } }"
            @blur="$emit('add-tag')"
          />
        </div>
      </div>
    </div>

    <LazyRichEditor
      v-if="richEditorMounted"
      v-show="mode === 'wysiwyg'"
      :document-version="editorKey"
      :initial-content="initialContent"
      :active="mode === 'wysiwyg'"
      @update="$emit('update', $event)"
      @document-ready="$emit('document-ready', $event)"
      @fallback-raw="$emit('update:mode', 'raw')"
    />
    <textarea
      ref="rawEditor"
      v-show="mode === 'raw'"
      class="raw-editor"
      :value="content"
      :placeholder="t('editor.rawMarkdown')"
      @input="handleRawInput"
    ></textarea>
  </div>
</template>

<script setup>
import { nextTick, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import AppIcon from './AppIcon.vue'
import LazyRichEditor from './LazyRichEditor.vue'
import { fitTextareaToContent } from './rawEditorLayout'
import { useI18n } from '../i18n'
import { useToast } from '../composables/useToast'

const props = defineProps({
  mode: { type: String, required: true },
  editorKey: { type: Number, required: true },
  initialContent: { type: String, default: '' },
  content: { type: String, default: '' },
  name: { type: String, default: '' },
  folder: { type: String, default: '' },
  tags: { type: Array, default: () => [] },
  tagInput: { type: String, default: '' },
})
const emit = defineEmits([
  'update',
  'document-ready',
  'update:mode',
  'update:content',
  'composition',
  'update:name',
  'update:tags',
  'update:tag-input',
  'dirty',
  'pick-folder',
  'add-tag',
])

const { t } = useI18n()
const { showToast } = useToast()
const richEditorMounted = ref(props.mode === 'wysiwyg')
const rawEditor = ref(null)
let resizeObserver
let lastWidth = 0

function resizeRawEditor() {
  const element = rawEditor.value
  if (!element || props.mode !== 'raw') return
  fitTextareaToContent(element)
}

function handleRawInput(event) {
  emit('update:content', event.target.value)
}

function hasImageFiles(files) {
  return Array.from(files || []).some(file =>
    file.type.startsWith('image/') || /\.(png|jpe?g|gif|webp|avif)$/i.test(file.name),
  )
}

function handleRawImageTransfer(event, files) {
  if (!hasImageFiles(files)) return
  event.preventDefault()
  event.stopPropagation()
  showToast(t('editor.rawImageUnsupported'), { variant: 'info' })
}

function onRawDrop(event) {
  handleRawImageTransfer(event, event.dataTransfer?.files)
}

function onRawPaste(event) {
  handleRawImageTransfer(event, event.clipboardData?.files)
}

function updateName(event) {
  emit('update:name', event.target.value)
  emit('dirty')
}

function removeTag(index) {
  emit('update:tags', props.tags.filter((_, itemIndex) => itemIndex !== index))
  emit('dirty')
}

function onTagInput(event) {
  const value = event.target.value
  emit('update:tag-input', value)
  if (/[,，]/.test(value)) {
    emit('add-tag')
  }
}

watch(() => props.mode, (mode) => {
  if (mode === 'wysiwyg') richEditorMounted.value = true
  else nextTick(resizeRawEditor)
})

watch(() => props.content, () => nextTick(resizeRawEditor))
onMounted(() => {
  nextTick(resizeRawEditor)
  rawEditor.value?.addEventListener('drop', onRawDrop)
  rawEditor.value?.addEventListener('paste', onRawPaste)
  if (typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(([entry]) => {
      const width = entry.contentRect.width
      if (width === lastWidth) return
      lastWidth = width
      resizeRawEditor()
    })
    resizeObserver.observe(rawEditor.value)
  }
})
onBeforeUnmount(() => {
  rawEditor.value?.removeEventListener('drop', onRawDrop)
  rawEditor.value?.removeEventListener('paste', onRawPaste)
  resizeObserver?.disconnect()
})
</script>

<style scoped>
.editor-wrap {
  max-width: 860px;
  min-width: 0;
  margin: 0 auto;
  padding: 14px 72px 20px;
  background: var(--bg-card);
  min-height: 100%;
  display: flex;
  flex-direction: column;
}
.editor-paper-meta {
  padding: 0 0 8px;
  margin-bottom: 0;
}
.editor-wrap :deep(.md-prose) {
  padding-top: 8px;
}
.editor-title-input {
  width: 100%;
  padding: 0;
  color: var(--waterfall-title);
  font-family: inherit;
  font-size: 24px;
  font-weight: 600;
  line-height: 1.35;
  caret-color: var(--primary);
  background: transparent;
  border: none;
  outline: none;
}
.editor-title-input::placeholder {
  color: var(--text-muted);
  opacity: 0;
  transition: opacity 0.22s ease;
}
.editor-title-input:hover::placeholder,
.editor-title-input:focus::placeholder {
  opacity: 0.45;
}
.editor-meta-row {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-top: 10px;
}
.note-folder-btn {
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
  gap: 4px;
  padding: 3px 9px 3px 6px;
  color: var(--text-secondary);
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  background: var(--bg);
  border: 1px solid var(--border-subtle);
  border-radius: 100px;
  transition: background 0.12s, color 0.12s, border-color 0.12s;
}
.note-folder-btn:hover {
  color: var(--primary-dark);
  background: var(--primary-bg);
  border-color: transparent;
}
.note-folder-btn .app-icon {
  color: var(--primary);
}
.note-folder-label {
  max-width: 180px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.note-tags-inline {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
}
.tag-inline-input {
  min-width: 56px;
  width: 72px;
  padding: 2px 4px;
  color: var(--text-secondary);
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 500;
  background: transparent;
  border: none;
  outline: none;
  transition: color 0.12s, width 0.15s;
}
.tag-inline-input::placeholder {
  color: var(--text-muted);
  opacity: 0.75;
}
.tag-inline-input:focus {
  width: 96px;
  color: var(--primary-dark);
}
.raw-editor {
  flex: 1 0 auto;
  width: 100%;
  height: auto;
  min-height: 0;
  border: none;
  outline: none;
  resize: none;
  overflow-y: hidden;
  padding: 8px 0 45vh;
  font-family: var(--editor-font-monospace);
  font-size: var(--editor-raw-font-size);
  line-height: 1.75;
  color: var(--text);
  background: var(--bg-card);
}
@media (max-width: 768px) {
  .editor-wrap { padding: 52px 16px 20px; }
  .tag-inline-input { font-size: 16px !important; width: 96px; }
  .raw-editor { font-size: 16px; padding: 8px 0 45vh; }
}
</style>
