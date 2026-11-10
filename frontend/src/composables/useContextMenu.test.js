import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

const { deleteNote } = vi.hoisted(() => ({ deleteNote: vi.fn() }))
vi.mock('../api', () => ({ default: { deleteNote } }))
vi.mock('../i18n', () => ({ useI18n: () => ({ t: key => key }) }))

import { useContextMenu } from './useContextMenu'

describe('useContextMenu', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    deleteNote.mockResolvedValue(undefined)
  })

  it('deletes a note without confirmation and refreshes the list', async () => {
    const loadAll = vi.fn().mockResolvedValue(undefined)
    const showConfirm = vi.fn()
    const editingNote = ref(null)
    const menu = useContextMenu({
      openNote: vi.fn(),
      isDirty: ref(false),
      loadAll,
      editingNote,
      _forceNewNote: vi.fn(),
      showConfirm,
      showFolderPicker: vi.fn(),
      copyDialog: {},
    })
    menu.contextMenu.note = { path: 'folder/note.md' }

    await menu.menuDeleteNote()

    expect(deleteNote).toHaveBeenCalledWith('folder/note.md')
    expect(loadAll).toHaveBeenCalledOnce()
    expect(showConfirm).not.toHaveBeenCalled()
  })
})
