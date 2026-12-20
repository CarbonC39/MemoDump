// @vitest-environment jsdom
import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import TiptapEditor from './TiptapEditor.vue'
import { stageAndUploadImage } from '../composables/mediaOutbox'

vi.mock('../composables/mediaOutbox', () => ({
  stageAndUploadImage: vi.fn(),
  resolvePending: src => src.startsWith('pending-image:') ? 'blob:preview' : src,
  revokeObjectUrls: vi.fn(),
}))

let wrapper
let container

function open(initialContent) {
  container = document.createElement('div')
  container.className = 'content-area'
  document.body.append(container)
  wrapper = mount(TiptapEditor, {
    attachTo: container,
    props: { documentVersion: 1, initialContent },
  })
  const dom = wrapper.get('.tiptap').element
  return { dom, editor: dom.editor }
}

afterEach(() => {
  wrapper?.unmount()
  container?.remove()
  vi.clearAllMocks()
})

describe('TiptapEditor', () => {
  it('publishes the baseline and serializes a user edit', async () => {
    const { editor } = open('# Hello')
    expect(wrapper.emitted('ready')).toHaveLength(1)
    expect(wrapper.emitted('document-ready')).toEqual([['# Hello']])
    expect(wrapper.emitted('update')).toBeUndefined()
    editor.commands.setTextSelection(6)
    editor.commands.insertContent(' 世界')
    await Promise.resolve()
    expect(wrapper.emitted('update')).toEqual([['# Hello 世界']])
  })

  it('decorates code and updates the serialized language from the select', async () => {
    open('```js\nconst message = "hello"\n```')
    await vi.waitFor(() => expect(wrapper.find('.code-block-wrapper .code-lang-select').exists()).toBe(true))
    const select = wrapper.get('.code-lang-select')
    expect(select.element.value).toBe('javascript')
    expect(wrapper.get('pre code .token.keyword').text()).toBe('const')
    await select.setValue('')
    expect(wrapper.find('pre code .token').exists()).toBe(false)
    expect(wrapper.emitted('update')).toEqual([['```\nconst message = "hello"\n```']])
  })

  it('replaces a note without a dirty event and resets scrolling and undo history', async () => {
    const { editor } = open('Before')
    editor.commands.insertContent('!')
    await Promise.resolve()
    container.scrollTop = 100
    await wrapper.setProps({ documentVersion: 2, initialContent: '**After**' })
    expect(wrapper.get('.tiptap strong').text()).toBe('After')
    expect(wrapper.emitted('document-ready')).toEqual([['Before'], ['**After**']])
    expect(wrapper.emitted('update')).toHaveLength(1)
    expect(container.scrollTop).toBe(0)
    expect(editor.commands.undo()).toBe(false)
  })

  it('splits a checked item into an unchecked item on Enter and exits an empty item', async () => {
    const { editor, dom } = open('- [x] finished')
    editor.commands.setTextSelection(11)
    const enter = () => dom.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Enter', code: 'Enter', bubbles: true, cancelable: true,
    }))
    enter()
    await Promise.resolve()
    expect(wrapper.findAll('li[data-checked]').map(li => li.attributes('data-checked')))
      .toEqual(['true', 'false'])
    expect(wrapper.emitted('update')).toEqual([['- [x] finished\n- [ ]']])
    enter()
    expect(wrapper.findAll('li')).toHaveLength(1)
    expect(dom.lastElementChild.tagName).toBe('P')
  })

  it.each(['paste', 'drop'])('stages an image on %s and keeps preview URLs out of Markdown', async type => {
    const { editor, dom } = open('Memo')
    const src = 'pending-image://upload'
    stageAndUploadImage.mockResolvedValue(src)
    const event = new Event(type, { bubbles: true, cancelable: true })
    Object.defineProperty(event, type === 'paste' ? 'clipboardData' : 'dataTransfer', {
      value: { files: [new File(['image'], 'memo.png', { type: 'image/png' })] },
    })
    if (type === 'drop') vi.spyOn(editor.view, 'posAtCoords').mockReturnValue({ pos: 5 })
    const outer = vi.fn()
    container.addEventListener(type, outer)
    dom.dispatchEvent(event)
    await vi.waitFor(() => expect(wrapper.emitted('update')).toHaveLength(1))
    expect(event.defaultPrevented).toBe(true)
    expect(outer).not.toHaveBeenCalled()
    const img = wrapper.get('img[src]')
    expect(img.attributes('src')).toBe('blob:preview')
    expect(wrapper.emitted('update')[0][0]).toContain(`![](${src})`)
    expect(wrapper.emitted('update')[0][0]).not.toContain('blob:')
    await img.trigger('error')
    expect(img.classes()).toContain('image-load-failed')
    expect(img.attributes('title')).toBeTruthy()
  })

  it('shares .md-prose on .tiptap', () => {
    open('Hello world')
    expect(wrapper.get('.tiptap').classes()).toContain('md-prose')
  })

  it('renders task list items with data-type="taskItem", data-checked, checkbox label and content paragraph', () => {
    open('- [ ] todo\n- [x] done')
    const items = wrapper.findAll('ul[data-type="taskList"] > li')
    expect(items).toHaveLength(2)
    expect(items[0].attributes('data-type')).toBe('taskItem')
    expect(items[0].attributes('data-checked')).toBe('false')
    expect(items[0].element.querySelector(':scope > label > input[type="checkbox"]')).not.toBeNull()
    expect(items[0].element.querySelector(':scope > div > p')?.textContent).toBe('todo')

    expect(items[1].attributes('data-type')).toBe('taskItem')
    expect(items[1].attributes('data-checked')).toBe('true')
    expect(items[1].element.querySelector(':scope > label > input[type="checkbox"]')?.checked).toBe(true)
    expect(items[1].element.querySelector(':scope > div > p')?.textContent).toBe('done')
  })

  it.each([
    ['strike', '中文~~删除~~', 's', '删除'],
    ['bold', '中文**加粗**', 'strong', '加粗'],
    ['italic', '中文*斜体*', 'em', '斜体'],
  ])('converts CJK %s input rule without preceding space and preserves preceding text', async (_name, input, tag, markedText) => {
    const { editor, dom } = open('')
    let pos = 1
    for (const ch of input) {
      editor.view.someProp('handleTextInput', fn => fn(editor.view, pos, pos, ch)) ||
        editor.commands.insertContentAt(pos, ch)
      pos = editor.state.selection.to
    }
    await Promise.resolve()
    const el = dom.querySelector(tag)
    expect(el).not.toBeNull()
    expect(el.textContent).toBe(markedText)
    expect(dom.querySelector('p').textContent).toBe(`中文${markedText}`)
    expect(wrapper.emitted('update').at(-1)).toEqual([input])
  })

  it('registers BubbleMenu scroll tracking on the .content-area container', async () => {
    const origGetClientRects = Range.prototype.getClientRects
    Range.prototype.getClientRects = () => []
    try {
      const { editor } = open('Selected text')
      const addListenerSpy = vi.spyOn(container, 'addEventListener')
      await Promise.resolve()
      await Promise.resolve()
      expect(addListenerSpy).toHaveBeenCalledWith('scroll', expect.any(Function))
      expect(editor.isDestroyed).toBe(false)
    } finally {
      if (origGetClientRects) Range.prototype.getClientRects = origGetClientRects
      else delete Range.prototype.getClientRects
    }
  })

  it('stages pasted images from clipboardData.items when files is empty', async () => {
    const { dom } = open('Memo')
    const src = 'pending-image://from-items'
    stageAndUploadImage.mockResolvedValue(src)
    const file = new File(['image'], 'shot.png', { type: 'image/png' })
    const event = new Event('paste', { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'clipboardData', {
      value: {
        files: [],
        items: [{ kind: 'file', type: 'image/png', getAsFile: () => file }],
      },
    })
    dom.dispatchEvent(event)
    await vi.waitFor(() => expect(wrapper.emitted('update')).toHaveLength(1))
    expect(wrapper.emitted('update')[0][0]).toContain(`![](${src})`)
  })

  it('converts Markdown image syntax after CJK text and with spaced titles', async () => {
    const { editor, dom } = open('')
    const input = '中文![图](https://example.com/a.png "标题 描述")'
    let pos = 1
    for (const ch of input) {
      editor.view.someProp('handleTextInput', fn => fn(editor.view, pos, pos, ch)) ||
        editor.commands.insertContentAt(pos, ch)
      pos = editor.state.selection.to
    }
    await Promise.resolve()
    const img = dom.querySelector('img[src="https://example.com/a.png"]')
    expect(img).not.toBeNull()
    expect(img.getAttribute('alt')).toBe('图')
    expect(img.getAttribute('title')).toBe('标题 描述')
    expect(wrapper.emitted('update').at(-1)).toEqual([input])
  })

  it('converts Markdown links on input', async () => {
    const { editor, dom } = open('')
    const input = '访问[官网](https://example.com)'
    let pos = 1
    for (const ch of input) {
      editor.view.someProp('handleTextInput', fn => fn(editor.view, pos, pos, ch)) ||
        editor.commands.insertContentAt(pos, ch)
      pos = editor.state.selection.to
    }
    await Promise.resolve()
    const link = dom.querySelector('a[href="https://example.com"]')
    expect(link).not.toBeNull()
    expect(link.textContent).toBe('官网')
  })

  it('converts standard Markdown - [ ] and - [x] into task list items', async () => {
    for (const [marker, checked] of [['[ ] ', 'false'], ['[x] ', 'true']]) {
      const { editor, dom } = open('')
      let pos = 1
      for (const ch of `- ${marker}`) {
        editor.view.someProp('handleTextInput', fn => fn(editor.view, pos, pos, ch)) ||
          editor.commands.insertContentAt(pos, ch)
        pos = editor.state.selection.to
      }
      await Promise.resolve()
      const taskItem = dom.querySelector('ul[data-type="taskList"] > li[data-type="taskItem"]')
      expect(taskItem).not.toBeNull()
      expect(taskItem.getAttribute('data-checked')).toBe(checked)
      wrapper.unmount()
      container.remove()
    }
  })

  it('opens the image insert dialog from slash command and inserts an image URL', async () => {
    const { editor, dom } = open('')
    editor.view.dom.focus()
    editor.commands.insertContent('/image')
    const menu = editor.storage.slashCommand.menu
    expect(menu.open).toBe(true)
    const imageCmd = menu.items.find(item => item.id === 'image')
    expect(imageCmd).toBeTruthy()
    menu.selectItem(imageCmd)
    await Promise.resolve()
    await Promise.resolve()

    const urlInput = document.body.querySelector('.image-insert-input[type="url"]')
    expect(urlInput).not.toBeNull()
    urlInput.value = 'https://example.com/picked.png'
    urlInput.dispatchEvent(new Event('input'))
    const altInput = document.body.querySelector('.image-insert-input[type="text"]')
    altInput.value = 'Picked'
    altInput.dispatchEvent(new Event('input'))
    await Promise.resolve()
    document.body.querySelector('.image-insert-actions .btn-primary').click()
    await Promise.resolve()

    const img = dom.querySelector('img[src="https://example.com/picked.png"]')
    expect(img).not.toBeNull()
    expect(img.getAttribute('alt')).toBe('Picked')
  })
})
