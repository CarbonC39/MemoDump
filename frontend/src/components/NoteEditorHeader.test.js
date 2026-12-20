// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import NoteEditorHeader from './NoteEditorHeader.vue'
import AppIcon from './AppIcon.vue'

function mountHeader(props = {}) {
  return mount(NoteEditorHeader, {
    props: {
      editorMode: 'wysiwyg',
      autoSaveEnabled: true,
      saveStatus: 'synced',
      ...props,
    },
  })
}

describe('NoteEditorHeader', () => {
  it('renders a fixed-size calm icon indicator when auto-save is enabled and healthy', async () => {
    const wrapper = mountHeader({
      autoSaveEnabled: true,
      canDelete: true,
      saveStatus: 'synced',
      saveButtonTitle: 'All changes saved',
    })

    const statusBtn = wrapper.find('.save-status-icon')
    expect(statusBtn.exists()).toBe(true)
    expect(statusBtn.text()).toBe('')
    expect(statusBtn.classes()).toContain('is-synced')
    expect(statusBtn.findComponent(AppIcon).props('name')).toBe('check')
    expect(statusBtn.attributes('title')).toBe('All changes saved')
    expect(statusBtn.attributes('aria-label')).toBe('Saved')
    expect(wrapper.find('.save-btn').exists()).toBe(false)
    expect(wrapper.find('.save-status-problem').exists()).toBe(false)

    await statusBtn.trigger('click')
    expect(wrapper.emitted('save')).toHaveLength(1)

    await wrapper.setProps({ saveStatus: 'dirty' })
    expect(wrapper.find('.save-status-icon').classes()).toContain('is-dirty')
    expect(wrapper.find('.save-status-icon').findComponent(AppIcon).props('name')).toBe('save')
    expect(wrapper.find('.save-status-icon').attributes('aria-label')).toBe('Unsaved')
    expect(wrapper.find('.save-status-icon').text()).toBe('')

    await wrapper.setProps({ saveStatus: 'saving' })
    expect(wrapper.find('.save-status-icon').classes()).toContain('is-saving')
    expect(wrapper.find('.save-status-icon').classes()).not.toContain('is-dirty')
    expect(wrapper.find('.save-status-icon').findComponent(AppIcon).props('name')).toBe('save')
    expect(wrapper.find('.save-status-icon').attributes('aria-label')).toBe('Saving…')

    await wrapper.setProps({ canDelete: false, saveStatus: 'synced' })
    expect(wrapper.find('.save-status-icon').exists()).toBe(false)
    expect(wrapper.find('.save-btn').exists()).toBe(false)

    await wrapper.setProps({ saveStatus: 'dirty' })
    expect(wrapper.find('.save-status-icon').exists()).toBe(true)
    expect(wrapper.find('.save-status-icon').classes()).toContain('is-dirty')

    wrapper.unmount()
  })

  it('renders a calm problem pill for offline, conflict, and error states', async () => {
    const wrapper = mountHeader({
      autoSaveEnabled: true,
      saveStatus: 'offline',
      saveButtonTitle: 'Offline',
    })

    const pill = wrapper.find('.save-status-problem')
    expect(pill.exists()).toBe(true)
    expect(pill.classes()).toContain('is-offline')
    expect(pill.findComponent(AppIcon).props('name')).toBe('cloud_off')
    expect(pill.text()).toContain('Offline')

    await pill.trigger('click')
    expect(wrapper.emitted('save')).toHaveLength(1)

    await wrapper.setProps({ saveStatus: 'conflict' })
    expect(wrapper.find('.save-status-problem').classes()).toContain('is-danger')
    expect(wrapper.find('.save-status-problem').findComponent(AppIcon).props('name')).toBe('error_outline')
    expect(wrapper.find('.save-status-problem').text()).toContain('Conflict')

    await wrapper.setProps({ saveStatus: 'error' })
    expect(wrapper.find('.save-status-problem').classes()).toContain('is-danger')
    expect(wrapper.find('.save-status-problem').text()).toContain('Save failed')

    wrapper.unmount()
  })

  it('renders a fixed-size icon Save button when auto-save is disabled', async () => {
    const wrapper = mountHeader({
      autoSaveEnabled: false,
      saveStatus: 'dirty',
      saveButtonTitle: 'Unsaved changes',
    })

    const button = wrapper.find('.save-btn')
    expect(button.exists()).toBe(true)
    expect(button.text()).toBe('')
    expect(button.findComponent(AppIcon).props('name')).toBe('save')
    expect(button.classes()).toContain('save-btn-dirty')
    expect(button.attributes('title')).toBe('Unsaved changes')
    expect(button.attributes('aria-label')).toBe('Save')

    await button.trigger('click')
    expect(wrapper.emitted('save')).toHaveLength(1)

    await wrapper.setProps({ saveStatus: 'synced', saveButtonTitle: 'All changes saved' })
    expect(button.classes()).toContain('save-btn-clean')
    expect(button.classes()).not.toContain('save-btn-dirty')
    expect(button.attributes('title')).toBe('All changes saved')

    await wrapper.setProps({ isSaving: true })
    expect(button.classes()).toContain('save-btn-saving')
    expect(button.attributes('aria-label')).toBe('Saving…')

    wrapper.unmount()
  })

  it('exposes flat icon actions for mode switch and optional delete', async () => {
    const wrapper = mountHeader({ canDelete: true })
    const buttons = wrapper.findAll('.header-actions > button')
    // status + toggle-mode + delete
    expect(buttons).toHaveLength(3)

    await buttons[1].trigger('click')
    expect(wrapper.emitted('toggle-mode')).toHaveLength(1)

    await buttons[2].trigger('click')
    expect(wrapper.emitted('delete')).toHaveLength(1)

    await wrapper.setProps({ canDelete: false })
    expect(wrapper.findAll('.header-actions > button')).toHaveLength(1)

    await wrapper.setProps({ saveStatus: 'dirty' })
    expect(wrapper.findAll('.header-actions > button')).toHaveLength(2)

    wrapper.unmount()
  })
})
