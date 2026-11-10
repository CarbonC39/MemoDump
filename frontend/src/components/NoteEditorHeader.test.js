// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import NoteEditorHeader from './NoteEditorHeader.vue'

function mountHeader(props = {}) {
  return mount(NoteEditorHeader, {
    props: {
      editorMode: 'wysiwyg',
      saveButtonClass: '',
      ...props,
    },
  })
}

describe('NoteEditorHeader save button', () => {
  it('keeps the original save label and has no added status slot or icon', () => {
    const wrapper = mountHeader({ saveButtonClass: 'save-btn-clean', saveButtonTitle: 'Save note' })
    const button = wrapper.find('.save-btn')

    expect(button.text()).toContain('Save')
    expect(button.classes()).toContain('save-btn-clean')
    expect(button.attributes('title')).toBe('Save note')
    expect(button.find('.save-btn-icon').exists()).toBe(false)
    expect(wrapper.find('.save-indicator').exists()).toBe(false)
    wrapper.unmount()
  })

  it('updates the button class and title from props and remains manually clickable', async () => {
    const wrapper = mountHeader({ saveButtonClass: 'save-btn-dirty', saveButtonTitle: 'Unsaved changes' })
    const button = wrapper.find('.save-btn')

    expect(button.classes()).toContain('save-btn-dirty')
    expect(button.attributes('title')).toBe('Unsaved changes')
    await button.trigger('click')
    expect(wrapper.emitted('save')).toHaveLength(1)

    await wrapper.setProps({ saveButtonClass: 'save-btn-clean', saveButtonTitle: 'All changes saved' })
    expect(button.classes()).toContain('save-btn-clean')
    expect(button.classes()).not.toContain('save-btn-dirty')
    expect(button.attributes('title')).toBe('All changes saved')
    wrapper.unmount()
  })
})
