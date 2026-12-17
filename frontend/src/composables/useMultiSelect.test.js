import { expect, it, vi } from 'vitest'
import { useMultiSelect } from './useMultiSelect'

function setup() {
  const api = {
    moveNote: vi.fn(),
    getNote: vi.fn(),
    updateNote: vi.fn(),
    deleteNote: vi.fn(async path => ({ data: { trashId: `trash-${path}` } })),
    trashRestore: vi.fn(),
  }
  const loadAll = vi.fn()
  const showToast = vi.fn()
  const showFolderPicker = vi.fn(async () => '')
  const showPrompt = vi.fn(async () => ' work ')
  const selection = useMultiSelect({ api, loadAll, showToast, showFolderPicker, showPrompt })
  selection.enterSelectionMode()
  selection.selectAll([{ path: 'a' }, { path: 'b' }, { path: 'a' }])
  return { api, selection, loadAll, showToast }
}

it('tracks unique selections and clears them on exit', () => {
  const { selection } = setup()
  expect(selection.selectedCount.value).toBe(2)
  selection.toggleSelect('a')
  expect(selection.isSelected('a')).toBe(false)
  selection.clearSelection()
  expect(selection.selectionMode.value).toBe(true)
  selection.exitSelectionMode()
  expect(selection.selectionMode.value).toBe(false)
  expect(selection.selectedCount.value).toBe(0)
})

it('moves to the root folder and refreshes', async () => {
  const { api, selection, loadAll, showToast } = setup()
  await selection.batchMove()
  expect(api.moveNote.mock.calls).toEqual([['a', ''], ['b', '']])
  expect(loadAll).toHaveBeenCalledOnce()
  expect(selection.selectionMode.value).toBe(false)
  expect(showToast).toHaveBeenCalledWith('toast.moved')
})

it('adds tags once and forwards the fetched revision and content', async () => {
  const { api, selection } = setup()
  api.getNote.mockResolvedValueOnce({ data: { content: 'A', tags: ['work'], revision: '1' } })
    .mockResolvedValueOnce({ data: { content: 'B', tags: ['other'], revision: '2' } })
  await selection.batchAddTag()
  expect(api.updateNote.mock.calls).toEqual([['b', {
    content: 'B', tags: ['other', 'work'], baseRevision: '2',
  }]])
})

it('restores exactly the entries returned by deletion and refreshes again', async () => {
  const { api, selection, loadAll, showToast } = setup()
  await selection.batchDelete()
  expect(selection.selectionMode.value).toBe(false)
  expect(loadAll).toHaveBeenCalledOnce()
  const [message, options] = showToast.mock.calls[0]
  expect(message).toBe('toast.movedToTrash')
  expect(options.actionLabel).toBe('toast.undo')
  await options.onAction()
  expect(api.trashRestore.mock.calls).toEqual([['trash-a'], ['trash-b']])
  expect(loadAll).toHaveBeenCalledTimes(2)
})

it('keeps failed paths selected and offers undo for successful deletions', async () => {
  const { api, selection, loadAll, showToast } = setup()
  api.deleteNote.mockRejectedValueOnce(new Error('offline'))
  await selection.batchDelete()
  expect([...selection.selectedPaths.value]).toEqual(['a'])
  expect(selection.selectionMode.value).toBe(true)
  expect(loadAll).toHaveBeenCalledOnce()
  expect(showToast).toHaveBeenLastCalledWith('errors.deleteFailed', { variant: 'error' })
  await showToast.mock.calls[0][1].onAction()
  expect(api.trashRestore.mock.calls).toEqual([['trash-b']])
})
