import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'

const { deleteNote, trashRestore } = vi.hoisted(() => ({ deleteNote: vi.fn(), trashRestore: vi.fn() }))
vi.mock('../api', () => ({ default: { deleteNote, trashRestore } }))
vi.mock('../i18n', () => ({ useI18n: () => ({ t: key => key }) }))

import { useContextMenu } from './useContextMenu'

describe('useContextMenu', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    deleteNote.mockResolvedValue({ data: { trashId: 'trashed-note' } })
  })

  it('deletes a note without confirmation and refreshes the list', async () => {
    const loadAll = vi.fn().mockResolvedValue(undefined)
    const showConfirm = vi.fn()
    const showToast = vi.fn()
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
      showToast,
    })
    menu.contextMenu.note = { path: 'folder/note.md' }

    await menu.menuDeleteNote()

    expect(deleteNote).toHaveBeenCalledWith('folder/note.md')
    expect(loadAll).toHaveBeenCalledOnce()
    expect(showConfirm).not.toHaveBeenCalled()
    const [message, options] = showToast.mock.calls[0]
    expect(message).toBe('toast.movedToTrash')
    expect(options.actionLabel).toBe('toast.undo')
    await options.onAction()
    expect(trashRestore).toHaveBeenCalledWith('trashed-note')
    expect(loadAll).toHaveBeenCalledTimes(2)
  })
})
