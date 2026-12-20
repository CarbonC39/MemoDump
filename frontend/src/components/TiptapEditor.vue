<template>
  <div ref="editorEl" class="tiptap-editor" @keydown="handleKeyScroll">
    <BubbleMenu
      v-if="editorInstance && supportsBubbleMenu"
      :editor="editorInstance"
      :should-show="shouldShowBubbleMenu"
      :options="bubbleMenuOptions"
      class="tiptap-bubble-menu"
    >
      <template v-if="linkEditing">
        <input
          ref="linkInputEl"
          v-model="linkUrl"
          type="url"
          class="bubble-link-input"
          :placeholder="t('editor.linkPlaceholder')"
          @keydown.enter.prevent="applyLink"
          @keydown.esc.prevent="cancelLink"
        />
      </template>
      <template v-else>
        <button
          type="button"
          class="bubble-btn"
          :class="{ 'is-active': isMarkActive('bold') }"
          :title="withShortcut(t('editor.bold'), 'Mod+B')"
          :aria-label="t('editor.bold')"
          @mousedown.prevent
          @click="editorInstance.chain().focus().toggleBold().run()"
        >
          <AppIcon name="bold" :size="16" />
        </button>
        <button
          type="button"
          class="bubble-btn"
          :class="{ 'is-active': isMarkActive('italic') }"
          :title="withShortcut(t('editor.italic'), 'Mod+I')"
          :aria-label="t('editor.italic')"
          @mousedown.prevent
          @click="editorInstance.chain().focus().toggleItalic().run()"
        >
          <AppIcon name="italic" :size="16" />
        </button>
        <button
          type="button"
          class="bubble-btn"
          :class="{ 'is-active': isMarkActive('strike') }"
          :title="withShortcut(t('editor.strike'), 'Mod+Shift+S')"
          :aria-label="t('editor.strike')"
          @mousedown.prevent
          @click="editorInstance.chain().focus().toggleStrike().run()"
        >
          <AppIcon name="strikethrough" :size="16" />
        </button>
        <button
          type="button"
          class="bubble-btn"
          :class="{ 'is-active': isMarkActive('code') }"
          :title="withShortcut(t('editor.inlineCode'), 'Mod+E')"
          :aria-label="t('editor.inlineCode')"
          @mousedown.prevent
          @click="editorInstance.chain().focus().toggleCode().run()"
        >
          <AppIcon name="code" :size="16" />
        </button>
        <button
          type="button"
          class="bubble-btn"
          :class="{ 'is-active': isMarkActive('link') }"
          :title="t('editor.link')"
          :aria-label="t('editor.link')"
          @mousedown.prevent
          @click="toggleLinkEditor"
        >
          <AppIcon name="link" :size="16" />
        </button>
      </template>
    </BubbleMenu>
    <EditorContent ref="editorContent" :editor="editorInstance" />
    <Teleport to="body">
      <div
        v-if="active && slashMenu?.open && slashMenu.coords"
        ref="slashMenuEl"
        class="slash-menu"
        :style="slashMenuStyle"
      >
        <button
          v-for="(item, index) in slashMenu.items"
          :key="item.id"
          type="button"
          tabindex="-1"
          class="slash-item"
          :class="{ 'is-selected': index === slashMenu.selectedIndex }"
          @mousedown.prevent
          @click="slashMenu.selectItem(item)"
        >
          <component :is="item.icon" :size="15" aria-hidden="true" />
          {{ slashLabel(item) }}
        </button>
      </div>
    </Teleport>
    <Teleport to="body">
      <div
        v-if="imageDialogOpen"
        class="image-insert-overlay"
        @click.self="closeImageDialog({ refocus: true })"
      >
        <div
          class="image-insert-dialog"
          role="dialog"
          aria-modal="true"
          :aria-label="t('editor.insertImage')"
          @keydown.esc.prevent.stop="closeImageDialog({ refocus: true })"
        >
          <div class="image-insert-header">
            <h3 class="image-insert-title">{{ t('editor.insertImage') }}</h3>
            <button
              type="button"
              class="image-insert-close"
              :title="t('actions.close')"
              :aria-label="t('actions.close')"
              @click="closeImageDialog({ refocus: true })"
            >
              <AppIcon name="close" :size="18" />
            </button>
          </div>
          <button
            type="button"
            class="btn btn-primary image-upload-btn"
            @click="triggerImagePicker"
          >
            <AppIcon name="upload_file" :size="18" />
            <span>{{ t('editor.uploadImage') }}</span>
          </button>
          <input
            ref="imageFileInputEl"
            type="file"
            class="hidden-image-input"
            accept="image/png,image/jpeg,image/gif,image/webp,image/avif"
            multiple
            @change="onImageFilePicked"
          />
          <div class="image-insert-divider"></div>
          <input
            ref="imageUrlInputEl"
            v-model="imageUrlDraft"
            type="url"
            class="input image-insert-input"
            :placeholder="t('editor.imageUrlPlaceholder')"
            @keydown.enter.prevent="submitImageUrl"
          />
          <input
            v-model="imageAltDraft"
            type="text"
            class="input image-insert-input"
            :placeholder="t('editor.imageAltPlaceholder')"
            @keydown.enter.prevent="submitImageUrl"
          />
          <div class="image-insert-actions">
            <button type="button" class="btn btn-ghost" @click="closeImageDialog({ refocus: true })">
              {{ t('modals.cancel') }}
            </button>
            <button
              type="button"
              class="btn btn-primary"
              :disabled="!imageUrlDraft.trim()"
              @click="submitImageUrl"
            >
              {{ t('editor.imageInsert') }}
            </button>
          </div>
        </div>
      </div>
    </Teleport>
  </div>
</template>

<script setup>
import { ref, shallowRef, computed, watch, watchPostEffect, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { InputRule } from '@tiptap/core'
import { Editor, EditorContent } from '@tiptap/vue-3'
import { BubbleMenu } from '@tiptap/vue-3/menus'
import { EditorState, NodeSelection, TextSelection } from '@tiptap/pm/state'
import { Fragment } from '@tiptap/pm/model'
import { StarterKit } from '@tiptap/starter-kit'
import { Table, TableRow, TableHeader, TableCell } from '@tiptap/extension-table'
import { Placeholder } from '@tiptap/extension-placeholder'
import { TaskList } from '@tiptap/extension-task-list'
import { TaskItem } from '@tiptap/extension-task-item'
import { useI18n } from '../i18n'
import { useToast } from '../composables/useToast'
import { withShortcut } from '../utils/shortcuts'
import { stageAndUploadImage, revokeObjectUrls } from '../composables/mediaOutbox'
import { markdownToTiptapHtml, tiptapJsonToMarkdown } from '../editor/markdownCodec'
import { CjkBold, CjkItalic, CjkStrike } from '../editor/cjkMarks'
import { TiptapImage } from '../editor/tiptapImage'
import { CodeBlockPrism } from '../editor/codeBlockPrism'
import { SlashCommand } from '../editor/slashCommand'
import { imageInsertStillCurrent } from './imageInsertGuard'
import { createEditorChangeBridge } from './editorChangeBridge'
import AppIcon from './AppIcon.vue'

const props = defineProps({
  documentVersion: { type: Number, required: true },
  initialContent: { type: String, default: '' },
  active: { type: Boolean, default: true },
})

const emit = defineEmits(['update', 'document-ready', 'error', 'ready'])
const { t } = useI18n()
const { showToast } = useToast()
const editorEl = ref(null)
const editorContent = ref(null)
const editorInstance = shallowRef(null)
const supportsBubbleMenu = ref(false)
const selectionTick = ref(0)
const linkEditing = ref(false)
const linkUrl = ref('')
const linkInputEl = ref(null)
const slashMenu = shallowRef(null)
const slashMenuEl = ref(null)
const slashMenuStyle = shallowRef({})
const imageDialogOpen = ref(false)
const imageUrlDraft = ref('')
const imageAltDraft = ref('')
const imageFileInputEl = ref(null)
const imageUrlInputEl = ref(null)
let pendingImageInsertPos = null
let pendingImageDocumentVersion = null

function slashLabel(item) {
  const label = t(item.labelKey)
  return label === item.labelKey ? item.label : label
}

watchPostEffect(() => {
  const menu = slashMenuEl.value
  const coords = slashMenu.value?.coords
  if (!menu || !coords) return
  const margin = 4
  const { width, height } = menu.getBoundingClientRect()
  const below = coords.bottom + margin
  const above = coords.top - height - margin
  const top = below + height > window.innerHeight && above >= margin ? above : below
  slashMenuStyle.value = {
    left: `${Math.max(margin, Math.min(coords.left, window.innerWidth - width - margin))}px`,
    top: `${Math.max(margin, Math.min(top, window.innerHeight - height - margin))}px`,
  }
  const selected = menu.children[slashMenu.value.selectedIndex]
  if (selected && selected.offsetTop < menu.scrollTop) {
    menu.scrollTop = selected.offsetTop
  } else if (selected && selected.offsetTop + selected.offsetHeight > menu.scrollTop + menu.clientHeight) {
    menu.scrollTop = selected.offsetTop + selected.offsetHeight - menu.clientHeight
  }
})

let editor
let activeDocumentVersion
let destroyed = false

const bubbleScrollTarget = ref(typeof window !== 'undefined' ? window : undefined)
const bubbleMenuOptions = computed(() => ({
  placement: 'top',
  offset: 8,
  scrollTarget: bubbleScrollTarget.value,
  onHide: () => {
    linkEditing.value = false
    linkUrl.value = ''
  },
}))

function shouldShowBubbleMenu({ editor: currentEditor, state }) {
  if (destroyed || !props.active || !currentEditor?.isEditable) return false
  if (state.selection.empty || state.selection instanceof NodeSelection) return false
  if (currentEditor.isActive('codeBlock') || currentEditor.isActive('image')) return false
  const { from, to } = state.selection
  return state.doc.textBetween(from, to, '').length > 0
}

function isMarkActive(name) {
  void selectionTick.value
  return Boolean(editorInstance.value?.isActive(name))
}

function toggleLinkEditor() {
  if (!editor) return
  if (editor.isActive('link')) {
    editor.chain().focus().unsetLink().run()
    return
  }
  linkUrl.value = ''
  linkEditing.value = true
  nextTick(() => linkInputEl.value?.focus())
}

function applyLink() {
  const url = linkUrl.value.trim()
  linkEditing.value = false
  linkUrl.value = ''
  if (!editor) return
  if (url) {
    editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run()
  } else {
    editor.commands.focus()
  }
}

function cancelLink() {
  linkEditing.value = false
  linkUrl.value = ''
  editor?.commands.focus()
}

const bridge = createEditorChangeBridge({
  readMarkdown: () => tiptapJsonToMarkdown(editor.getJSON()),
  publishUpdate: markdown => emit('update', markdown),
  publishReady: markdown => emit('document-ready', markdown),
})

const TASK_IN_LIST_RE = /^\s*\[([ xX]?)\]\s$/

// Support standard Markdown `- [ ] ` / `- [x] `: after `- ` converts the line
// to a bullet list item, typing `[ ] ` converts that item into a task item.
const MarkdownTaskItem = TaskItem.extend({
  addInputRules() {
    return [
      new InputRule({
        find: TASK_IN_LIST_RE,
        handler: ({ state, range, match }) => {
          const { $from } = state.selection
          if ($from.depth < 3) return null
          const itemDepth = $from.depth - 1
          const listDepth = $from.depth - 2
          const parentItem = $from.node(itemDepth)
          const parentList = $from.node(listDepth)
          if (parentItem?.type.name !== 'listItem' || parentList?.type.name !== 'bulletList') return null
          const taskListType = state.schema.nodes.taskList
          if (!taskListType) return null

          const checked = match[1].toLowerCase() === 'x'
          const listPos = $from.before(listDepth)
          const tr = state.tr

          const itemIndex = $from.index(listDepth)
          const beforeItems = []
          const afterItems = []
          parentList.forEach((child, _offset, idx) => {
            if (idx < itemIndex) beforeItems.push(child)
            else if (idx > itemIndex) afterItems.push(child)
          })
          // Build the task item with `[ ] ` / `[x] ` stripped from its first paragraph.
          const paragraph = parentItem.firstChild
          const localFrom = range.from - $from.start($from.depth)
          const localTo = range.to - $from.start($from.depth)
          const cleanText = paragraph.textContent.slice(0, localFrom) + paragraph.textContent.slice(localTo)
          const cleanPara = paragraph.type.create(paragraph.attrs, cleanText ? state.schema.text(cleanText) : null)
          const itemChildren = [cleanPara]
          for (let i = 1; i < parentItem.childCount; i++) itemChildren.push(parentItem.child(i))
          const newTaskItem = this.type.create({ checked }, itemChildren)
          const newTaskList = taskListType.create(null, [newTaskItem])

          const parts = []
          if (beforeItems.length) parts.push(parentList.type.create(parentList.attrs, beforeItems))
          parts.push(newTaskList)
          if (afterItems.length) parts.push(parentList.type.create(parentList.attrs, afterItems))

          tr.replaceWith(listPos, listPos + parentList.nodeSize, Fragment.from(parts))
          const beforeSize = beforeItems.length ? parts[0].nodeSize : 0
          const cursorPos = listPos + beforeSize + 1 + 1 + 1 + localFrom
          tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(cursorPos, tr.doc.content.size))))
        },
      }),
      ...this.parent(),
    ]
  },
})

function openImageDialog(_editor, pos) {
  pendingImageInsertPos = typeof pos === 'number' ? pos : editor?.state.selection.from ?? null
  pendingImageDocumentVersion = props.documentVersion
  imageUrlDraft.value = ''
  imageAltDraft.value = ''
  imageDialogOpen.value = true
  nextTick(() => imageUrlInputEl.value?.focus())
}

function closeImageDialog({ refocus = false } = {}) {
  const restorePos = pendingImageInsertPos
  imageDialogOpen.value = false
  imageUrlDraft.value = ''
  imageAltDraft.value = ''
  pendingImageInsertPos = null
  pendingImageDocumentVersion = null
  if (refocus && editor && !destroyed && props.active) {
    nextTick(() => {
      if (restorePos != null) {
        editor.chain().focus().setTextSelection(Math.min(restorePos, editor.state.doc.content.size)).run()
      } else {
        editor.commands.focus()
      }
    })
  }
}

function triggerImagePicker() {
  imageFileInputEl.value?.click()
}

function onImageFilePicked(event) {
  const files = Array.from(event.target.files || [])
  event.target.value = ''
  if (!files.length) return
  const images = files.filter(isImageFile)
  const insertPos = pendingImageInsertPos
  const docVersion = pendingImageDocumentVersion ?? props.documentVersion
  closeImageDialog()
  if (!images.length) {
    showToast(t('media.imageFormat'), { variant: 'error' })
    return
  }
  insertImageFiles(images, insertPos, docVersion).catch(() => {
    showToast(t('editor.imageInsertFailed'), { variant: 'error' })
  })
}

function submitImageUrl() {
  const url = imageUrlDraft.value.trim()
  if (!url) return
  if (/^(?:javascript|vbscript):/i.test(url)) {
    showToast(t('editor.imageInvalidUrl'), { variant: 'error' })
    return
  }
  const alt = imageAltDraft.value.trim() || undefined
  const insertPos = pendingImageInsertPos
  closeImageDialog()
  if (!editor || destroyed || !props.active) return
  const image = { type: 'image', attrs: alt ? { src: url, alt } : { src: url } }
  if (insertPos == null) {
    editor.chain().focus().insertContent(image).run()
  } else {
    const target = Math.min(insertPos, editor.state.doc.content.size)
    editor.chain().focus().insertContentAt(target, image).run()
  }
}

function isImageFile(file) {
  return Boolean(file) && (
    file.type?.startsWith('image/') || /\.(png|jpe?g|gif|webp|avif)$/i.test(file.name || '')
  )
}

function extractImageFiles(dataTransfer) {
  const seen = new Set()
  const files = []
  const push = (file) => {
    if (!isImageFile(file)) return
    const key = `${file.name}:${file.size}:${file.type}:${file.lastModified}`
    if (seen.has(key)) return
    seen.add(key)
    files.push(file)
  }
  for (const file of Array.from(dataTransfer?.files || [])) push(file)
  for (const item of Array.from(dataTransfer?.items || [])) {
    if (item.kind === 'file' && item.type?.startsWith('image/')) {
      const file = item.getAsFile?.()
      if (file) push(file)
    }
  }
  return files
}

async function insertImageFiles(files, position, documentVersion) {
  for (const file of files) {
    const src = await stageAndUploadImage(file)
    if (!src || !imageInsertStillCurrent({
      documentVersion,
      currentDocumentVersion: props.documentVersion,
      activeDocumentVersion,
      destroyed,
      active: props.active,
    })) return

    const image = { type: 'image', attrs: { src } }
    if (position == null) {
      editor.commands.insertContent(image)
    } else {
      const target = Math.min(position, editor.state.doc.content.size)
      editor.commands.insertContentAt(target, image)
      position = editor.state.selection.to
    }
  }
}

function handleImageFiles(event, dataTransfer, getPosition = () => null) {
  const images = extractImageFiles(dataTransfer)
  if (!images.length) return false
  event.preventDefault()
  event.stopPropagation()
  if (props.active) {
    insertImageFiles(images, getPosition(), props.documentVersion).catch(() => {
      showToast(t('editor.imageInsertFailed'), { variant: 'error' })
    })
  }
  return true
}

function handleImagePaste(_view, event) {
  return handleImageFiles(event, event.clipboardData)
}

function handleImageDrop(view, event) {
  return handleImageFiles(event, event.dataTransfer, () =>
    view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos,
  )
}

const NAV_SCROLL_KEYS = new Set([
  'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown',
])

function handleKeyScroll(event) {
  if (!NAV_SCROLL_KEYS.has(event.key)) return
  const version = activeDocumentVersion
  requestAnimationFrame(() => {
    if (destroyed || !props.active || version !== activeDocumentVersion) return
    const selection = window.getSelection()
    const container = editorEl.value?.closest('.content-area')
    if (!container || !selection?.rangeCount || !editorEl.value.contains(selection.anchorNode)) return
    const rect = selection.getRangeAt(0).getBoundingClientRect()
    const bounds = container.getBoundingClientRect()
    const cursorY = rect.top - bounds.top
    if (rect.height && cursorY > bounds.height * 0.60) {
      container.scrollBy({ top: cursorY - bounds.height * 0.42, behavior: 'smooth' })
    }
  })
}

function publishDocumentReady() {
  const container = editorEl.value?.closest('.content-area')
  if (container) container.scrollTop = 0
  emit('document-ready', tiptapJsonToMarkdown(editor.getJSON()))
}

function replaceDocument() {
  if (!editor || destroyed) return
  bridge.reset()
  editor.commands.setContent(markdownToTiptapHtml(props.initialContent), { emitUpdate: false })
  // Reset undo history and selection when the shared editor switches notes.
  const { schema, doc, plugins } = editor.state
  editor.view.updateState(EditorState.create({ schema, doc, plugins }))
  activeDocumentVersion = props.documentVersion
  publishDocumentReady()
}

watch(() => props.documentVersion, replaceDocument)

onMounted(() => {
  try {
    editor = new Editor({
      element: editorContent.value.$el,
      content: markdownToTiptapHtml(props.initialContent),
      extensions: [
        StarterKit.configure({
          bold: false,
          italic: false,
          strike: false,
          codeBlock: false,
          link: { openOnClick: false, autolink: true, markdownLinks: true },
        }),
        CjkBold,
        CjkItalic,
        CjkStrike,
        CodeBlockPrism,
        SlashCommand.configure({
          translate: slashLabel,
          enabled: () => props.active,
          onInsertImage: openImageDialog,
        }),
        TaskList,
        MarkdownTaskItem.configure({ nested: true, HTMLAttributes: { 'data-type': 'taskItem' } }),
        TiptapImage.configure({ inline: true, imageLoadFailedTitle: () => t('media.imageLoadFailed') }),
        Table, TableRow, TableHeader, TableCell,
        Placeholder.configure({ placeholder: () => t('editorPlaceholder') }),
      ],
      editorProps: {
        attributes: { class: 'md-prose' },
        handleDOMEvents: { paste: handleImagePaste, drop: handleImageDrop },
      },
      onUpdate: () => bridge.changed(true),
      onSelectionUpdate: () => { selectionTick.value++ },
      onTransaction: () => { selectionTick.value++ },
    })
    bubbleScrollTarget.value = editorEl.value?.closest('.content-area') || window
    slashMenu.value = editor.storage.slashCommand.menu
    editorInstance.value = editor
    supportsBubbleMenu.value = typeof Range !== 'undefined' && typeof Range.prototype.getClientRects === 'function'
    activeDocumentVersion = props.documentVersion
    publishDocumentReady()
    emit('ready')
  } catch (error) {
    emit('error', error)
  }
})

onBeforeUnmount(() => {
  destroyed = true
  bridge.destroy()
  editor?.destroy()
  editorInstance.value = null
  revokeObjectUrls()
})
</script>

<style scoped>
.tiptap-editor {
  flex: 1;
  min-width: 0;
  min-height: 100%;
}
.slash-menu {
  position: fixed;
  z-index: 40;
  min-width: 190px;
  max-width: calc(100vw - 8px);
  max-height: 280px;
  overflow-y: auto;
  padding: 4px;
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-md);
}
.slash-item {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 6px 10px;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text);
  font-family: inherit;
  font-size: 13px;
  text-align: left;
  cursor: pointer;
}
.slash-item:hover {
  background: var(--border-light);
}
.slash-item.is-selected {
  background: var(--primary-bg);
  color: var(--primary-dark);
}
.tiptap-bubble-menu {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  background: var(--bg-card);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius);
  box-shadow: var(--shadow-md);
  padding: 4px;
  z-index: 30;
}
:global([data-theme="dark"]) .tiptap-bubble-menu {
  border-color: var(--border);
}
.bubble-btn {
  width: 32px;
  height: 32px;
  padding: 0;
  border: none;
  background: transparent;
  color: var(--primary);
  border-radius: var(--radius-sm);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background-color 0.12s, color 0.12s;
}
.bubble-btn:hover {
  background: var(--border-light);
  color: var(--primary-dark);
}
.bubble-btn.is-active {
  background: var(--primary-bg);
  color: var(--primary-dark);
}
.bubble-link-input {
  width: 210px;
  height: 32px;
  padding: 0 8px;
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  background: var(--bg);
  color: var(--text);
  font-size: 13px;
  outline: none;
}
.bubble-link-input:focus {
  border-color: var(--primary);
}

@media (max-width: 768px) {
  .bubble-btn {
    width: 38px;
    height: 38px;
  }
  .slash-item {
    min-height: 42px;
    padding: 9px 12px;
    font-size: 15px;
  }
}

.image-insert-overlay {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: rgba(15, 23, 42, 0.24);
  backdrop-filter: blur(2px);
}
.image-insert-dialog {
  width: 100%;
  max-width: 380px;
  padding: 18px 20px;
  background: var(--bg-card);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-modal);
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.image-insert-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 2px;
}
.image-insert-title {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  color: var(--waterfall-title);
}
.image-insert-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text-muted);
  cursor: pointer;
}
.image-insert-close:hover {
  color: var(--text);
  background: var(--border-light);
}
.image-upload-btn {
  width: 100%;
  min-height: 42px;
}
.hidden-image-input {
  display: none;
}
.image-insert-divider {
  height: 1px;
  background: var(--border-subtle);
  margin: 2px 0;
}
.image-insert-input {
  font-size: 14px;
}
.image-insert-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 4px;
}
.image-insert-actions .btn-primary:disabled {
  opacity: 0.45;
  cursor: default;
}
@media (max-width: 768px) {
  .image-insert-title { font-size: 17px; }
  .image-insert-input { font-size: 16px !important; }
  .image-upload-btn { min-height: 44px; font-size: 15px; }
}
</style>
