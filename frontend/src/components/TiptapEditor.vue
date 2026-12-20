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
  </div>
</template>

<script setup>
import { ref, shallowRef, computed, watch, watchPostEffect, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { Editor, EditorContent } from '@tiptap/vue-3'
import { BubbleMenu } from '@tiptap/vue-3/menus'
import { EditorState, NodeSelection } from '@tiptap/pm/state'
import { StarterKit } from '@tiptap/starter-kit'
import { Table, TableRow, TableHeader, TableCell } from '@tiptap/extension-table'
import { Placeholder } from '@tiptap/extension-placeholder'
import { TaskList } from '@tiptap/extension-task-list'
import { TaskItem } from '@tiptap/extension-task-item'
import { useI18n } from '../i18n'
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

function handleImageFiles(event, files, getPosition = () => null) {
  const images = Array.from(files || []).filter(file =>
    file.type.startsWith('image/') || /\.(png|jpe?g|gif|webp|avif)$/i.test(file.name),
  )
  if (!images.length) return false
  event.preventDefault()
  event.stopPropagation()
  if (props.active) insertImageFiles(images, getPosition(), props.documentVersion).catch(() => {})
  return true
}

function handleImagePaste(_view, event) {
  return handleImageFiles(event, event.clipboardData?.files)
}

function handleImageDrop(view, event) {
  return handleImageFiles(event, event.dataTransfer?.files, () =>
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
          link: { openOnClick: false, autolink: true },
        }),
        CjkBold,
        CjkItalic,
        CjkStrike,
        CodeBlockPrism,
        SlashCommand.configure({ translate: slashLabel, enabled: () => props.active }),
        TaskList,
        TaskItem.configure({ nested: true, HTMLAttributes: { 'data-type': 'taskItem' } }),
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
</style>
