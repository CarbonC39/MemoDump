// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'

const api = vi.hoisted(() => ({
  trashList: vi.fn(),
  trashRead: vi.fn(),
  trashRestore: vi.fn(),
  trashDelete: vi.fn(),
  trashEmpty: vi.fn(),
  getNote: vi.fn(),
}))

vi.mock('../api', () => ({ default: api }))

import TrashPanel from './TrashPanel.vue'

const entry = {
  id: 'deleted/note.md',
  name: 'A deleted note',
  kind: 'note',
  preview: '# Preview text\n\nSome **formatted** content',
  tags: ['archive', 'work'],
}

function mountTrash(confirm = vi.fn().mockResolvedValue(true)) {
  const wrapper = mount(TrashPanel, { props: { confirm } })
  return { wrapper, confirm }
}

beforeEach(() => {
  vi.clearAllMocks()
  api.trashList.mockResolvedValue({ data: { items: [entry] } })
  api.trashRead.mockResolvedValue({ data: { content: '# Full note\n\nExpanded content' } })
  api.trashRestore.mockResolvedValue({ data: { id: entry.id } })
  api.trashDelete.mockResolvedValue({ data: {} })
  api.trashEmpty.mockResolvedValue({ data: {} })
  api.getNote.mockResolvedValue({ data: { content: 'Live note' } })
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 })
  Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 })
})

describe('TrashPanel', () => {
  it('renders trash previews and tags in a non-draggable NoteWaterfall', async () => {
    const { wrapper } = mountTrash()
    await flushPromises()

    const card = wrapper.find('.waterfall-card')
    expect(wrapper.findComponent({ name: 'NoteWaterfall' }).exists()).toBe(true)
    expect(card.find('.card-preview').text()).toContain('Preview text')
    expect(card.find('.card-preview').text()).toContain('Some formatted content')
    expect(card.findAll('.tag').map(tag => tag.text())).toEqual(['archive', 'work'])
    expect(card.attributes('draggable')).toBe('false')
    expect(api.getNote).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('opens the trash menu with restore and permanent delete actions only', async () => {
    const { wrapper } = mountTrash()
    await flushPromises()
    await wrapper.find('.card-menu-btn').trigger('click')

    const menuItems = wrapper.findAll('.context-menu-item')
    expect(menuItems).toHaveLength(2)
    expect(menuItems.map(item => item.text())).toEqual(expect.arrayContaining([
      expect.stringContaining('Restore'),
      expect.stringContaining('Delete permanently'),
    ]))
    expect(wrapper.text()).not.toContain('Edit')
    expect(wrapper.text()).not.toContain('Duplicate')
    wrapper.unmount()
  })

  it('restores the selected entry by id', async () => {
    const { wrapper } = mountTrash()
    await flushPromises()
    await wrapper.find('.card-menu-btn').trigger('click')
    await wrapper.findAll('.context-menu-item')[0].trigger('click')
    await flushPromises()

    expect(api.trashRestore).toHaveBeenCalledWith(entry.id)
    expect(api.getNote).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('keeps an entry when permanent deletion is canceled and deletes it when accepted', async () => {
    const { wrapper, confirm } = mountTrash(vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true))
    await flushPromises()

    await wrapper.find('.card-menu-btn').trigger('click')
    await wrapper.findAll('.context-menu-item')[1].trigger('click')
    await flushPromises()
    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ danger: true }))
    expect(api.trashDelete).not.toHaveBeenCalled()
    expect(wrapper.find('.waterfall-card').exists()).toBe(true)

    await wrapper.find('.card-menu-btn').trigger('click')
    await wrapper.findAll('.context-menu-item')[1].trigger('click')
    await flushPromises()
    expect(api.trashDelete).toHaveBeenCalledWith(entry.id)
    wrapper.unmount()
  })

  it('confirms and empties the trash through the exposed empty action', async () => {
    const { wrapper, confirm } = mountTrash()
    await flushPromises()
    const empty = wrapper.vm.empty
    await empty()
    await flushPromises()

    expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ danger: true }))
    expect(api.trashEmpty).toHaveBeenCalledOnce()
    wrapper.unmount()
  })

  it('loads expanded content through trashRead and never through the live note API', async () => {
    const { wrapper } = mountTrash()
    await flushPromises()
    const layout = wrapper.findComponent({ name: 'NoteWaterfall' }).vm.$.provides.layout
    await layout.toggleExpand(entry.id)
    await flushPromises()

    expect(api.trashRead).toHaveBeenCalledWith(entry.id)
    expect(api.getNote).not.toHaveBeenCalled()
    expect(wrapper.find('.card-preview').text()).toContain('Expanded content')
    wrapper.unmount()
  })
})
