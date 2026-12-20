import { readFileSync } from 'node:fs'
import { compile } from '@vue/compiler-dom'
import { parse } from '@vue/compiler-sfc'
import { describe, expect, it } from 'vitest'
import * as Vue from 'vue'
import { createRenderer, defineComponent, h, nextTick, ref, watch } from 'vue'

const componentSource = readFileSync(new URL('./NoteEditorView.vue', import.meta.url), 'utf8')
const { descriptor } = parse(componentSource)
const render = new Function('Vue', compile(descriptor.template.content, {
  mode: 'function',
}).code)(Vue)

const LazyRichEditorStub = defineComponent({
  name: 'LazyRichEditorStub',
  emits: ['fallback-raw'],
  render() {
    return h('div', {
      class: 'rich-editor',
      onClick: () => this.$emit('fallback-raw'),
    })
  },
})

const NoteEditorView = defineComponent({
  props: {
    mode: { type: String, required: true },
    editorKey: { type: Number, required: true },
    initialContent: { type: String, default: '' },
    content: { type: String, default: '' },
    name: { type: String, default: '' },
    folder: { type: String, default: '' },
    tags: { type: Array, default: () => [] },
    tagInput: { type: String, default: '' },
  },
  emits: [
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
  ],
  components: { LazyRichEditor: LazyRichEditorStub },
  setup(props, { emit }) {
    const richEditorMounted = ref(props.mode === 'wysiwyg')
    const rawEditor = ref(null)
    const titleInputRef = ref(null)
    const titleFocused = ref(false)
    const titleCollapsedMobile = Vue.computed(() => !props.name.trim() && !titleFocused.value)
    watch(() => props.mode, mode => {
      if (mode === 'wysiwyg') richEditorMounted.value = true
    })
    return {
      richEditorMounted,
      rawEditor,
      titleInputRef,
      titleFocused,
      titleCollapsedMobile,
      openTitleEditor: () => { titleFocused.value = true },
      handleRawInput: () => {},
      updateName: event => {
        emit('update:name', event.target.value)
        emit('dirty')
      },
      removeTag: index => {
        emit('update:tags', props.tags.filter((_, itemIndex) => itemIndex !== index))
        emit('dirty')
      },
      onTagInput: event => {
        const value = event.target.value
        emit('update:tag-input', value)
        if (/[,，]/.test(value)) emit('add-tag')
      },
      t: key => key,
    }
  },
  render,
})

function createHostNode(type, text = '') {
  return {
    type,
    text,
    children: [],
    parent: null,
    props: {},
    style: {},
  }
}

const renderer = createRenderer({
  patchProp(element, key, _previousValue, nextValue) {
    if (key === 'style' && nextValue && typeof nextValue === 'object') {
      Object.assign(element.style, nextValue)
      return
    }
    element.props[key] = nextValue
  },
  insert(child, parent, anchor) {
    child.parent = parent
    const index = anchor ? parent.children.indexOf(anchor) : -1
    if (index === -1) parent.children.push(child)
    else parent.children.splice(index, 0, child)
  },
  remove(child) {
    const index = child.parent?.children.indexOf(child) ?? -1
    if (index !== -1) child.parent.children.splice(index, 1)
    child.parent = null
  },
  createElement(type) {
    return createHostNode(type)
  },
  createText(text) {
    return createHostNode('text', text)
  },
  createComment(text) {
    return createHostNode('comment', text)
  },
  setText(node, text) {
    node.text = text
  },
  setElementText(node, text) {
    node.text = text
    node.children = []
  },
  parentNode(node) {
    return node.parent
  },
  nextSibling(node) {
    const siblings = node.parent?.children ?? []
    return siblings[siblings.indexOf(node) + 1] ?? null
  },
})

function findByClass(node, className) {
  if (node.props?.class?.split(' ').includes(className)) return node
  for (const child of node.children ?? []) {
    const match = findByClass(child, className)
    if (match) return match
  }
  return null
}

function mountEditor(initialMode = 'wysiwyg', extraProps = {}) {
  const mode = ref(initialMode)
  const compositions = []
  const events = { name: [], tags: [], tagInput: [], dirty: 0, pickFolder: 0, addTag: 0 }
  const root = createHostNode('root')
  const app = renderer.createApp(defineComponent({
    setup() {
      return () => h(NoteEditorView, {
        mode: mode.value,
        editorKey: 1,
        initialContent: 'hello',
        content: 'hello',
        ...extraProps,
        'onUpdate:mode': value => { mode.value = value },
        onComposition: value => compositions.push(value),
        'onUpdate:name': value => events.name.push(value),
        'onUpdate:tags': value => events.tags.push(value),
        'onUpdate:tagInput': value => events.tagInput.push(value),
        onDirty: () => { events.dirty++ },
        onPickFolder: () => { events.pickFolder++ },
        onAddTag: () => { events.addTag++ },
      })
    },
  }))
  app.mount(root)
  return { mode, root, compositions, events }
}

describe('NoteEditorView', () => {
  it('shows the raw editor after switching from the mounted rich editor', async () => {
    const { mode, root } = mountEditor()
    const richEditor = findByClass(root, 'rich-editor')
    const rawEditor = findByClass(root, 'raw-editor')

    expect(richEditor).not.toBeNull()
    expect(rawEditor).not.toBeNull()
    expect(richEditor.style.display).not.toBe('none')
    expect(rawEditor.style.display).toBe('none')

    mode.value = 'raw'
    await nextTick()

    expect(findByClass(root, 'rich-editor')).toBe(richEditor)
    expect(richEditor.style.display).toBe('none')
    expect(rawEditor.style.display).not.toBe('none')
  })

  it('mounts the rich editor lazily and reuses it on later mode switches', async () => {
    const { mode, root } = mountEditor('raw')
    const rawEditor = findByClass(root, 'raw-editor')

    expect(findByClass(root, 'rich-editor')).toBeNull()
    expect(rawEditor.style.display).not.toBe('none')

    mode.value = 'wysiwyg'
    await nextTick()
    const richEditor = findByClass(root, 'rich-editor')
    expect(richEditor).not.toBeNull()
    expect(rawEditor.style.display).toBe('none')

    mode.value = 'raw'
    await nextTick()
    expect(findByClass(root, 'rich-editor')).toBe(richEditor)
    expect(rawEditor.style.display).not.toBe('none')
  })

  it('opens the raw editor when the rich editor requests a fallback', async () => {
    const { mode, root } = mountEditor()
    const richEditor = findByClass(root, 'rich-editor')

    richEditor.props.onClick()
    await nextTick()

    expect(mode.value).toBe('raw')
    expect(findByClass(root, 'raw-editor').style.display).not.toBe('none')
  })

  it('emits composition state from the editor wrapper for either editor mode', async () => {
    for (const initialMode of ['raw', 'wysiwyg']) {
      const { root, compositions } = mountEditor(initialMode)
      const editorWrap = findByClass(root, 'editor-wrap')

      editorWrap.props.onCompositionstart()
      editorWrap.props.onCompositionend()

      expect(compositions).toEqual([true, false])
    }
  })

  it('renders paper meta controls and commits tags on enter, blur, and comma', async () => {
    const { root, events } = mountEditor('wysiwyg', {
      name: 'My Note',
      folder: 'Work',
      tags: ['alpha', 'beta'],
      tagInput: 'gamma',
    })

    const titleInput = findByClass(root, 'editor-title-input')
    const folderBtn = findByClass(root, 'note-folder-btn')
    const tagInput = findByClass(root, 'tag-inline-input')
    const removeBtn = findByClass(root, 'remove')

    expect(titleInput.props.value).toBe('My Note')
    expect(titleInput.props.placeholder).toBe('editor.titlePlaceholder')
    expect(titleInput.props['aria-label']).toBe('editor.untitled')
    expect(folderBtn).not.toBeNull()
    expect(tagInput.props.value).toBe('gamma')

    titleInput.props.onInput({ target: { value: 'Renamed' } })
    expect(events.name).toEqual(['Renamed'])
    expect(events.dirty).toBe(1)

    folderBtn.props.onClick()
    expect(events.pickFolder).toBe(1)

    removeBtn.props.onClick()
    expect(events.tags).toEqual([['beta']])
    expect(events.dirty).toBe(2)

    tagInput.props.onKeydown({ key: 'Enter', preventDefault() {} })
    tagInput.props.onBlur()
    tagInput.props.onInput({ target: { value: 'delta,' } })
    tagInput.props.onInput({ target: { value: 'epsilon，' } })
    expect(events.addTag).toBe(4)
  })

  it('collapses empty title input until add-title trigger is clicked', async () => {
    const { root } = mountEditor('wysiwyg', {
      name: '',
      folder: '',
      tags: [],
      tagInput: '',
    })

    const titleInput = findByClass(root, 'editor-title-input')
    const addTitleBtn = findByClass(root, 'add-title-btn')

    expect(titleInput.props.class).toContain('is-empty-collapsed')
    expect(addTitleBtn).not.toBeNull()

    addTitleBtn.props.onClick()
    await nextTick()

    expect(findByClass(root, 'editor-title-input').props.class).not.toContain('is-empty-collapsed')
    expect(findByClass(root, 'add-title-btn')).toBeNull()
  })
})
