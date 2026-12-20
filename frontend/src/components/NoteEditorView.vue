<template>
  <div class="editor-wrap" @compositionstart="$emit('composition', true)" @compositionend="$emit('composition', false)">
    <div class="editor-paper-meta" :class="{ 'has-collapsed-title': titleCollapsedMobile }">
      <input
        ref="titleInputRef"
        class="editor-title-input"
        :class="{ 'is-empty-collapsed': titleCollapsedMobile }"
        :value="name"
        :placeholder="t('editor.titlePlaceholder')"
        :aria-label="t('editor.untitled')"
        @input="updateName"
        @focus="titleFocused = true"
        @blur="titleFocused = false"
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
        <button
          v-if="titleCollapsedMobile"
          type="button"
          class="add-title-btn"
          @click="openTitleEditor"
        >
          {{ t('editor.addTitle') }}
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
import { computed, nextTick, onMounted, onBeforeUnmount, ref, watch } from 'vue'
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
const titleInputRef = ref(null)
const titleFocused = ref(false)
const titleCollapsedMobile = computed(() => !props.name.trim() && !titleFocused.value)
let resizeObserver
let lastWidth = 0

function openTitleEditor() {
  titleFocused.value = true
  titleInputRef.value?.focus()
  nextTick(() => titleInputRef.value?.focus())
}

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
.add-title-btn {
  display: none;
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
  .editor-wrap { padding: 10px 18px 24px; }
  .editor-paper-meta { padding: 0 0 6px; }
  .editor-title-input {
    font-size: 22px;
    line-height: 1.35;
    margin-bottom: 10px;
  }
  .editor-title-input::placeholder {
    opacity: 0.45;
  }
  .editor-title-input.is-empty-collapsed {
    display: block;
    height: 0;
    min-height: 0;
    margin: 0;
    padding: 0;
    opacity: 0;
    pointer-events: none;
    overflow: hidden;
  }
  .editor-meta-row {
    margin-top: 0;
    gap: 8px;
  }
  .note-folder-btn {
    min-height: 32px;
    padding: 4px 12px 4px 9px;
    font-size: 13.5px;
    gap: 5px;
  }
  .add-title-btn {
    display: inline-flex;
    align-items: center;
    flex-shrink: 0;
    min-height: 32px;
    padding: 4px 10px;
    color: var(--text-muted);
    font-family: inherit;
    font-size: 13.5px;
    font-weight: 500;
    background: transparent;
    border: 1px dashed var(--border);
    border-radius: 100px;
    cursor: pointer;
    transition: color 0.12s, border-color 0.12s, background 0.12s;
  }
  .add-title-btn:hover,
  .add-title-btn:active {
    color: var(--primary-dark);
    border-color: var(--primary);
    background: var(--primary-bg);
  }
  .note-tags-inline {
    display: contents;
  }
  .tag-inline-input {
    font-size: 16px !important;
    height: 32px;
    line-height: 1.4;
    padding: 0 4px;
    width: 72px;
  }
  .tag-inline-input:focus {
    width: 96px;
  }
  .raw-editor { font-size: 16px; padding: 8px 0 45vh; }
}
</style>
