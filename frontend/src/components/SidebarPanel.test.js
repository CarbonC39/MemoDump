// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import SidebarPanel from './SidebarPanel.vue'
import AppIcon from './AppIcon.vue'

function mountSidebar(isLocalBuild, props = {}) {
  return mount(SidebarPanel, {
    props: {
      themeIcon: 'dark_mode',
      isLocalBuild,
      serverNoAuth: true,
      ...props,
    },
  })
}

beforeEach(() => {
  localStorage.clear()
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 })
})

describe('SidebarPanel local-storage indicator', () => {
  it('places an icon-only browser-storage hint in the footer row', () => {
    const wrapper = mountSidebar(true)
    const indicator = wrapper.find('.local-storage-indicator')

    expect(indicator.exists()).toBe(true)
    expect(indicator.findComponent(AppIcon).props('name')).toBe('storage')
    expect(indicator.find('svg.app-icon').exists()).toBe(true)
    expect(wrapper.find('.footer-icons').text()).not.toContain('Saved in this browser')
    expect(indicator.find('button').attributes('aria-label')).toContain('stored in this browser')
  })

  it('does not show the browser-storage hint in server mode', () => {
    expect(mountSidebar(false).find('.local-storage-indicator').exists()).toBe(false)
  })
})

describe('SidebarPanel desktop collapse', () => {
  it('emits update:collapsed when the collapse toggle is clicked', async () => {
    const wrapper = mountSidebar(false, { collapsed: false })
    const toggle = wrapper.find('.sidebar-collapse-toggle')

    expect(toggle.exists()).toBe(true)
    expect(toggle.attributes('title')).toContain('Collapse')
    await toggle.trigger('click')
    expect(wrapper.emitted('update:collapsed')).toEqual([[true]])
  })

  it('reflects the collapsed prop and switches the toggle affordance', () => {
    const wrapper = mountSidebar(false, { collapsed: true })
    expect(wrapper.find('.sidebar').classes()).toContain('collapsed')
    expect(wrapper.find('.sidebar-collapse-toggle').findComponent(AppIcon).props('name')).toBe('menu')
    expect(wrapper.find('.sidebar-collapse-toggle').attributes('title')).toContain('Expand')
  })

  it('only shows the root drop zone while a card or folder is being dragged', async () => {
    const wrapper = mountSidebar(false, { storageExpanded: true, dragging: false })
    const dropZone = wrapper.find('.root-drop-zone')

    expect(dropZone.element.style.display).toBe('none')
    await wrapper.setProps({ dragging: true })
    expect(dropZone.element.style.display).not.toBe('none')
  })

  it('expands the rail before opening the folder tree from the collapsed storage item', async () => {
    const wrapper = mountSidebar(false, { collapsed: true, storageExpanded: false })
    await wrapper.find('.storage-nav-item').trigger('click')

    expect(wrapper.emitted('update:collapsed')).toEqual([[false]])
    expect(wrapper.emitted('toggle-storage')).toHaveLength(1)
  })

  it('keeps an already-open folder section open when expanded from the rail', async () => {
    const wrapper = mountSidebar(false, { collapsed: true, storageExpanded: true })
    await wrapper.find('.storage-nav-item').trigger('click')

    expect(wrapper.emitted('update:collapsed')).toEqual([[false]])
    expect(wrapper.emitted('toggle-storage')).toBeUndefined()
  })
})

describe('SidebarPanel width resizing', () => {
  it('provides an accessible separator and resizes with pointer capture', async () => {
    const wrapper = mountSidebar(false)
    const separator = wrapper.find('[role="separator"]')

    expect(separator.exists()).toBe(true)
    expect(separator.attributes('aria-orientation')).toBe('vertical')
    expect(separator.attributes('aria-valuenow')).toBe('240')
    const capture = vi.fn()
    const release = vi.fn()
    separator.element.setPointerCapture = capture
    separator.element.hasPointerCapture = () => true
    separator.element.releasePointerCapture = release

    await separator.trigger('pointerdown', { button: 0, pointerId: 7, clientX: 240 })
    expect(capture).toHaveBeenCalledWith(7)
    await separator.trigger('pointermove', { pointerId: 7, clientX: 330 })
    expect(separator.attributes('aria-valuenow')).toBe('330')
    expect(localStorage.getItem('memodump_sidebar_width')).toBe('330')
    expect(wrapper.find('.sidebar').classes()).toContain('resizing')

    await separator.trigger('pointercancel', { pointerId: 7 })
    expect(wrapper.find('.sidebar').classes()).not.toContain('resizing')
    expect(release).toHaveBeenCalledWith(7)
    await separator.trigger('pointermove', { pointerId: 7, clientX: 400 })
    expect(separator.attributes('aria-valuenow')).toBe('330')

    await separator.trigger('pointerdown', { button: 0, pointerId: 8, clientX: 330 })
    wrapper.unmount()
    expect(release).toHaveBeenCalledWith(8)
  })

  it('supports keyboard resizing, Home, End, and double-click reset', async () => {
    const wrapper = mountSidebar(false)
    const separator = wrapper.find('[role="separator"]')

    await separator.trigger('keydown', { key: 'ArrowRight' })
    expect(separator.attributes('aria-valuenow')).toBe('250')
    await separator.trigger('keydown', { key: 'Home' })
    expect(separator.attributes('aria-valuenow')).toBe('140')
    await separator.trigger('keydown', { key: 'End' })
    expect(separator.attributes('aria-valuenow')).toBe('420')
    await separator.trigger('dblclick')
    expect(separator.attributes('aria-valuenow')).toBe('240')
    wrapper.unmount()
  })

  it('expands a collapsed rail with ArrowRight and retains its saved width', async () => {
    localStorage.setItem('memodump_sidebar_width', '320')
    const wrapper = mountSidebar(false, { collapsed: true })
    const separator = wrapper.find('[role="separator"]')

    expect(separator.exists()).toBe(true)
    expect(separator.attributes('aria-valuenow')).toBe('52')
    await separator.trigger('keydown', { key: 'ArrowRight' })

    expect(wrapper.emitted('update:collapsed')).toEqual([[false]])
    await wrapper.setProps({ collapsed: false })
    expect(separator.attributes('aria-valuenow')).toBe('320')
    expect(localStorage.getItem('memodump_sidebar_width')).toBe('320')
    wrapper.unmount()
  })

  it('starts dragging at the collapsed rail, ignores sub-minimum movement, then expands and continues', async () => {
    localStorage.setItem('memodump_sidebar_width', '300')
    const wrapper = mountSidebar(false, { collapsed: true })
    const separator = wrapper.find('[role="separator"]')
    const capture = vi.fn()
    const release = vi.fn()
    separator.element.setPointerCapture = capture
    separator.element.hasPointerCapture = () => true
    separator.element.releasePointerCapture = release

    expect(separator.attributes('aria-valuenow')).toBe('52')
    await separator.trigger('pointerdown', { button: 0, pointerId: 9, clientX: 52 })
    await separator.trigger('pointermove', { pointerId: 9, clientX: 100 })
    expect(wrapper.emitted('update:collapsed')).toBeUndefined()
    expect(separator.attributes('aria-valuenow')).toBe('52')
    expect(localStorage.getItem('memodump_sidebar_width')).toBe('300')

    await separator.trigger('pointermove', { pointerId: 9, clientX: 160 })
    expect(wrapper.emitted('update:collapsed')).toEqual([[false]])
    await wrapper.setProps({ collapsed: false })
    expect(separator.attributes('aria-valuenow')).toBe('160')
    expect(localStorage.getItem('memodump_sidebar_width')).toBe('160')

    await separator.trigger('pointermove', { pointerId: 9, clientX: 210 })
    expect(separator.attributes('aria-valuenow')).toBe('210')
    expect(localStorage.getItem('memodump_sidebar_width')).toBe('210')
    await separator.trigger('pointerup', { pointerId: 9 })
    expect(wrapper.find('.sidebar').classes()).not.toContain('resizing')
    expect(release).toHaveBeenCalledWith(9)
    await separator.trigger('pointermove', { pointerId: 9, clientX: 250 })
    expect(separator.attributes('aria-valuenow')).toBe('210')
    wrapper.unmount()
  })

  it('collapses when a drag crosses the minimum and preserves the last valid width', async () => {
    const wrapper = mountSidebar(false)
    const separator = wrapper.find('[role="separator"]')
    separator.element.setPointerCapture = vi.fn()
    separator.element.hasPointerCapture = () => false

    await separator.trigger('pointerdown', { button: 0, pointerId: 3, clientX: 240 })
    await separator.trigger('pointermove', { pointerId: 3, clientX: 160 })
    expect(separator.attributes('aria-valuenow')).toBe('160')

    await separator.trigger('pointermove', { pointerId: 3, clientX: 139 })
    expect(wrapper.emitted('update:collapsed')).toEqual([[true]])
    expect(localStorage.getItem('memodump_sidebar_width')).toBe('160')

    await separator.trigger('pointermove', { pointerId: 3, clientX: 300 })
    expect(separator.attributes('aria-valuenow')).toBe('160')
    wrapper.unmount()
  })

  it('collapses with ArrowLeft at the minimum and keeps Home at 140px', async () => {
    localStorage.setItem('memodump_sidebar_width', '140')
    const wrapper = mountSidebar(false)
    const separator = wrapper.find('[role="separator"]')

    expect(separator.attributes('aria-valuenow')).toBe('140')
    await separator.trigger('keydown', { key: 'ArrowLeft' })
    expect(wrapper.emitted('update:collapsed')).toEqual([[true]])
    await separator.trigger('keydown', { key: 'Home' })
    expect(separator.attributes('aria-valuenow')).toBe('140')
    wrapper.unmount()
  })

  it('places Trash between All Notes and Storage in the navigation list', () => {
    const wrapper = mountSidebar(false)
    const items = wrapper.find('.sidebar-nav').findAll('.nav-item, .storage-nav-item')
    const labels = items.map(item => item.text().trim())
    const allNotes = labels.findIndex(label => label.includes('All Notes'))
    const trash = labels.findIndex(label => label.includes('Trash'))
    const storage = labels.findIndex(label => label.includes('Storage'))

    expect(allNotes).toBeGreaterThanOrEqual(0)
    expect(trash).toBe(allNotes + 1)
    expect(storage).toBe(trash + 1)
    expect(wrapper.find('.footer-icons').text()).not.toContain('Trash')
    wrapper.unmount()
  })

  it('keeps the collapsed rail and disables resizing on mobile', async () => {
    const collapsed = mountSidebar(false, { collapsed: true })
    expect(collapsed.find('[role="separator"]').exists()).toBe(true)
    expect(collapsed.find('[role="separator"]').attributes('aria-valuenow')).toBe('52')
    expect(collapsed.find('.sidebar').classes()).toContain('collapsed')
    collapsed.unmount()

    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 768 })
    const mobile = mountSidebar(false)
    const separator = mobile.find('[role="separator"]')
    await separator.trigger('pointerdown', { button: 0, pointerId: 1, clientX: 240 })
    await separator.trigger('pointermove', { pointerId: 1, clientX: 350 })
    await separator.trigger('keydown', { key: 'ArrowRight' })
    expect(separator.attributes('aria-valuenow')).toBe('240')
    expect(localStorage.getItem('memodump_sidebar_width')).toBeNull()
    mobile.unmount()
  })

  it('exposes a mobile overflow menu for storage actions', async () => {
    const wrapper = mountSidebar(false, { storageExpanded: true })
    const moreBtn = wrapper.find('.storage-more-btn')
    expect(moreBtn.exists()).toBe(true)

    await moreBtn.trigger('click')
    const menuItems = document.body.querySelectorAll('.sidebar-action-item')
    expect(menuItems.length).toBe(3)

    menuItems[0].click()
    await wrapper.vm.$nextTick()
    expect(wrapper.emitted('new-folder')).toEqual([['']])
    wrapper.unmount()
  })
})
