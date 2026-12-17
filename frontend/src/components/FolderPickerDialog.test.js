// @vitest-environment happy-dom
import { beforeEach, describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import FolderPickerDialog from './FolderPickerDialog.vue'
import { useI18n } from '../i18n'

const folders = [
  { path: 'work', name: 'work', depth: 0 },
  { path: 'work/project', name: 'project', depth: 1 },
  { path: 'archive', name: 'archive', depth: 0 },
]

describe('FolderPickerDialog', () => {
  beforeEach(() => useI18n().setLocale('en'))

  it('highlights the selected folder without a destination banner or rainbow tones', () => {
    const wrapper = mount(FolderPickerDialog, {
      props: { visible: true, selected: 'work/project', folders },
    })

    expect(wrapper.find('.folder-picker-destination').exists()).toBe(false)
    expect(wrapper.find('.folder-tone-0').exists()).toBe(false)
    expect(wrapper.find('.folder-tone-1').exists()).toBe(false)
    expect(wrapper.find('.folder-picker-item.active').text()).toContain('project')
    expect(wrapper.find('.folder-picker-item.active .selected-check').exists()).toBe(true)
    expect(wrapper.find('.btn-new-folder').text()).toContain('project')
  })

  it('supports inline folder creation and confirm/close actions', async () => {
    const wrapper = mount(FolderPickerDialog, {
      props: { visible: true, selected: 'work', currentFolder: '', folders },
    })

    await wrapper.find('.btn-new-folder').trigger('click')
    expect(wrapper.emitted('start-create')).toHaveLength(1)

    await wrapper.setProps({ newFolderActive: true, newFolderName: 'ideas' })
    const input = wrapper.find('.folder-picker-new-input')
    await input.setValue('notes')
    expect(wrapper.emitted('update:new-folder-name')).toContainEqual(['notes'])

    await input.trigger('keydown.enter')
    expect(wrapper.emitted('submit-create')).toHaveLength(1)

    await input.trigger('keydown.esc')
    expect(wrapper.emitted('cancel-create')).toHaveLength(1)

    await wrapper.find('.prompt-actions .btn-primary').trigger('click')
    expect(wrapper.emitted('confirm')).toHaveLength(1)

    await wrapper.find('.picker-close').trigger('click')
    expect(wrapper.emitted('close')).toHaveLength(1)
  })

  it('disables a no-op move but allows selecting the current folder', () => {
    const move = mount(FolderPickerDialog, {
      props: { visible: true, selected: 'work', currentFolder: 'work', mode: 'move', folders },
    })
    expect(move.find('.prompt-actions .btn-primary').attributes('disabled')).toBeDefined()

    const select = mount(FolderPickerDialog, {
      props: { visible: true, selected: 'work', currentFolder: 'work', mode: 'select', folders },
    })
    expect(select.find('.prompt-actions .btn-primary').attributes('disabled')).toBeUndefined()
    expect(select.text()).toContain('Select This Folder')
  })

  it('uses accessible buttons for folder selection', async () => {
    const wrapper = mount(FolderPickerDialog, {
      props: { visible: true, selected: '', folders },
    })
    const project = wrapper.findAll('.folder-picker-item').find(item => item.text().includes('project'))
    await project.trigger('click')
    expect(wrapper.emitted('update:selected')).toContainEqual(['work/project'])
  })
})
