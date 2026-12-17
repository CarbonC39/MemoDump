// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import NotePreviewModal from './NotePreviewModal.vue'

function makeApi(overrides = {}) {
  return {
    getNote: vi.fn().mockResolvedValue({
      data: {
        content: '# Heading\n\n- [ ] Task one\n- [x] Task two\n\n```js\nconsole.log(1)\n```',
        tags: ['work'],
        revision: 'rev-1',
        modifiedAt: Date.now() - 120_000,
      },
    }),
    updateNote: vi.fn().mockResolvedValue({ data: { revision: 'rev-2' } }),
    ...overrides,
  }
}

const summaryNote = {
  path: 'projects/todo.md',
  name: 'Todo List',
  hasCustomName: true,
  tags: ['work'],
  modTime: Date.now() - 120_000,
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('NotePreviewModal', () => {
  it('loads and renders the full note markdown in .md-prose', async () => {
    const api = makeApi()
    const wrapper = mount(NotePreviewModal, {
      props: { visible: true, note: summaryNote, api },
    })
    await flushPromises()

    expect(api.getNote).toHaveBeenCalledWith('projects/todo.md')
    expect(wrapper.find('.preview-topbar .preview-title').text()).toBe('Todo List')
    expect(wrapper.find('.preview-meta').exists()).toBe(false)
    expect(wrapper.find('.preview-hint').exists()).toBe(false)
    expect(wrapper.find('.md-prose h1').text()).toBe('Heading')
    expect(wrapper.findAll('.md-prose input[type="checkbox"]')).toHaveLength(2)
    expect(wrapper.find('.md-prose .code-block-wrap > pre').exists()).toBe(true)
    expect(wrapper.find('.md-prose .code-block-wrap > .code-copy-btn').exists()).toBe(true)
    expect(wrapper.find('.md-prose pre .code-copy-btn').exists()).toBe(false)
    expect(wrapper.find('.preview-backdrop').attributes('aria-label')).toBe('Todo List')
    wrapper.unmount()
  })

  it('renders 7 flattened toolbar actions without a three-dot menu and passes loaded content on copy/download', async () => {
    const api = makeApi()
    const wrapper = mount(NotePreviewModal, {
      props: { visible: true, note: summaryNote, api },
    })
    await flushPromises()

    expect(wrapper.find('[data-icon="more_vert"]').exists()).toBe(false)
    expect(wrapper.find('[aria-haspopup="menu"]').exists()).toBe(false)

    const buttons = wrapper.findAll('.preview-actions .preview-action-btn')
    expect(buttons).toHaveLength(7)
    expect(wrapper.findAll('.preview-actions .preview-action-divider')).toHaveLength(2)
    expect(buttons[5].classes()).toContain('preview-action-btn--danger')

    const expectedContent = '# Heading\n\n- [ ] Task one\n- [x] Task two\n\n```js\nconsole.log(1)\n```'

    await buttons[0].trigger('click')
    expect(wrapper.emitted('edit')[0][0].path).toBe('projects/todo.md')

    await buttons[1].trigger('click')
    expect(wrapper.emitted('copy')).toHaveLength(1)
    expect(wrapper.emitted('copy')[0][0].path).toBe('projects/todo.md')
    expect(wrapper.emitted('copy')[0][1]).toBe(expectedContent)

    await buttons[2].trigger('click')
    expect(wrapper.emitted('duplicate')[0][0].path).toBe('projects/todo.md')

    await buttons[3].trigger('click')
    expect(wrapper.emitted('download')).toHaveLength(1)
    expect(wrapper.emitted('download')[0][0].path).toBe('projects/todo.md')
    expect(wrapper.emitted('download')[0][1]).toBe(expectedContent)

    await buttons[4].trigger('click')
    expect(wrapper.emitted('move')[0][0].path).toBe('projects/todo.md')

    await buttons[5].trigger('click')
    expect(wrapper.emitted('delete')[0][0].path).toBe('projects/todo.md')

    await buttons[6].trigger('click')
    expect(wrapper.emitted('close')).toHaveLength(1)

    wrapper.unmount()
  })

  it('wraps code blocks outside scrollable <pre>, copies code, and avoids duplicate wrappers on re-render', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })
    const api = makeApi()
    const wrapper = mount(NotePreviewModal, {
      props: { visible: true, note: summaryNote, api },
    })
    await flushPromises()

    const copyBtn = wrapper.find('.md-prose .code-block-wrap > .code-copy-btn')
    await copyBtn.trigger('click')
    expect(writeText).toHaveBeenCalledWith('console.log(1)\n')

    // Trigger markdown re-render via checkbox toggle and verify wrapper/button remain single
    await wrapper.find('.md-prose input[data-task-index="0"]').trigger('click')
    await flushPromises()
    expect(wrapper.findAll('.md-prose .code-block-wrap')).toHaveLength(1)
    expect(wrapper.findAll('.md-prose .code-copy-btn')).toHaveLength(1)

    wrapper.unmount()
  })

  it('clears selection and emits edit on double-click inside .md-prose', async () => {
    const api = makeApi()
    const removeAllRanges = vi.fn()
    vi.spyOn(window, 'getSelection').mockReturnValue({ removeAllRanges })

    const wrapper = mount(NotePreviewModal, {
      props: { visible: true, note: summaryNote, api },
    })
    await flushPromises()

    await wrapper.find('.md-prose').trigger('dblclick')
    expect(removeAllRanges).toHaveBeenCalledOnce()
    expect(wrapper.emitted('edit')).toHaveLength(1)
    expect(wrapper.emitted('edit')[0][0].path).toBe('projects/todo.md')
    wrapper.unmount()
  })

  it('toggles task checkbox, saves via updateNote, and emits note-updated', async () => {
    const api = makeApi()
    const wrapper = mount(NotePreviewModal, {
      props: { visible: true, note: summaryNote, api },
    })
    await flushPromises()

    const firstCheckbox = wrapper.find('.md-prose input[data-task-index="0"]')
    await firstCheckbox.trigger('click')
    await flushPromises()

    expect(api.updateNote).toHaveBeenCalledWith('projects/todo.md', {
      content: '# Heading\n\n- [x] Task one\n- [x] Task two\n\n```js\nconsole.log(1)\n```',
      tags: ['work'],
      baseRevision: 'rev-1',
    })
    expect(wrapper.emitted('note-updated')).toHaveLength(1)
    expect(wrapper.emitted('note-updated')[0][0]).toEqual({
      path: 'projects/todo.md',
      content: '# Heading\n\n- [x] Task one\n- [x] Task two\n\n```js\nconsole.log(1)\n```',
      tags: ['work'],
    })
    wrapper.unmount()
  })

  it('reverts checkbox state when updateNote fails', async () => {
    const api = makeApi({
      updateNote: vi.fn().mockRejectedValue(new Error('network error')),
    })
    const wrapper = mount(NotePreviewModal, {
      props: { visible: true, note: summaryNote, api },
    })
    await flushPromises()

    const firstCheckbox = wrapper.find('.md-prose input[data-task-index="0"]')
    expect(firstCheckbox.element.checked).toBe(false)
    await firstCheckbox.trigger('click')
    await flushPromises()

    expect(firstCheckbox.element.checked).toBe(false)
    expect(wrapper.emitted('note-updated')).toBeUndefined()
    wrapper.unmount()
  })

  it('closes on Escape key and backdrop click, unless an overlay is above', async () => {
    const api = makeApi()
    const wrapper = mount(NotePreviewModal, {
      props: { visible: true, note: summaryNote, api },
    })
    await flushPromises()

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(wrapper.emitted('close')).toHaveLength(1)

    await wrapper.setProps({ hasOverlayAbove: true })
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    expect(wrapper.emitted('close')).toHaveLength(1)

    await wrapper.find('.preview-backdrop').trigger('click')
    expect(wrapper.emitted('close')).toHaveLength(2)
    wrapper.unmount()
  })

  it('uses compact topbar and untitled body when note has no custom name', async () => {
    const api = makeApi()
    const untitledNote = { ...summaryNote, hasCustomName: false }
    const wrapper = mount(NotePreviewModal, {
      props: { visible: true, note: untitledNote, api },
    })
    await flushPromises()

    expect(wrapper.find('.preview-title').exists()).toBe(false)
    expect(wrapper.find('.preview-topbar').classes()).toContain('preview-topbar--compact')
    expect(wrapper.find('.preview-body').classes()).toContain('preview-body--untitled')
    wrapper.unmount()
  })

  it('defers rendering modal until getNote resolves, with 180ms loading fallback', async () => {
    vi.useFakeTimers()
    let resolveNote
    const api = makeApi({
      getNote: vi.fn().mockReturnValue(new Promise((resolve) => { resolveNote = resolve })),
    })
    const wrapper = mount(NotePreviewModal, {
      props: { visible: true, note: summaryNote, api },
    })

    expect(wrapper.find('.preview-backdrop').exists()).toBe(false)

    await vi.advanceTimersByTimeAsync(179)
    expect(wrapper.find('.preview-backdrop').exists()).toBe(false)

    await vi.advanceTimersByTimeAsync(1)
    expect(wrapper.find('.preview-backdrop').exists()).toBe(true)
    expect(wrapper.find('.preview-loading').exists()).toBe(true)

    resolveNote({ data: { content: 'Loaded late', tags: [], revision: 'rev-2' } })
    await flushPromises()

    expect(wrapper.find('.preview-loading').exists()).toBe(false)
    expect(wrapper.find('.md-prose').text()).toContain('Loaded late')

    wrapper.unmount()
    vi.useRealTimers()
  })
})
