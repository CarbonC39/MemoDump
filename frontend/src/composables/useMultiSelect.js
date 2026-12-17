import { computed, ref } from 'vue'
import { showToast as defaultShowToast } from './useToast'
import { trashUndoOptions } from './trashUndo'

export function useMultiSelect({
  api, loadAll, showFolderPicker, showPrompt, showToast = defaultShowToast, t = key => key,
} = {}) {
  const selectionMode = ref(false)
  const selectedPaths = ref(new Set())
  const selectedCount = computed(() => selectedPaths.value.size)
  let busy = false

  function enterSelectionMode() { selectionMode.value = true }
  function clearSelection() { selectedPaths.value.clear() }
  function exitSelectionMode() {
    selectionMode.value = false
    clearSelection()
  }
  function isSelected(path) { return selectedPaths.value.has(path) }
  function toggleSelect(path) {
    if (isSelected(path)) selectedPaths.value.delete(path)
    else selectedPaths.value.add(path)
  }
  function selectAll(notes) {
    selectedPaths.value = new Set(notes.map(note => note.path))
  }

  async function runBatch(prepare, successKey, errorKey, undo = false) {
    if (busy || !selectedCount.value) return
    busy = true
    const paths = [...selectedPaths.value]
    const ids = []
    let succeeded = 0
    let failed = false
    try {
      const operation = await prepare()
      if (!operation) return
      for (const path of paths) {
        try {
          const result = await operation(path)
          const id = result?.data?.trashId
          if (undo && id) ids.push(id)
          selectedPaths.value.delete(path)
          succeeded++
        } catch {
          failed = true
        }
      }
      if (!failed) exitSelectionMode()
      if (succeeded) {
        if (undo) showToast(t(successKey), trashUndoOptions({ api, ids, loadAll, showToast, t }))
        await loadAll()
        if (!undo && !failed) showToast(t(successKey))
      }
    } catch {
      failed = true
    } finally {
      busy = false
      if (failed) showToast(t(errorKey), { variant: 'error' })
    }
  }

  function batchMove(destFolder) {
    return runBatch(async () => {
      const dest = destFolder === undefined ? await showFolderPicker('', { mode: 'move' }) : destFolder
      if (dest == null) return
      return path => api.moveNote(path, dest)
    }, 'toast.moved', 'errors.moveFailed')
  }

  function batchAddTag(tag) {
    return runBatch(async () => {
      const value = tag === undefined ? await showPrompt(t('toast.addTag')) : tag
      const newTag = value?.trim()
      if (!newTag) return
      return async path => {
        const { data: { content, tags = [], revision } } = await api.getNote(path)
        if (!(tags || []).includes(newTag)) {
          await api.updateNote(path, { content, tags: [...(tags || []), newTag], baseRevision: revision })
        }
      }
    }, 'toast.tagAdded', 'toast.addTagFailed')
  }

  function batchDelete() {
    return runBatch(() => path => api.deleteNote(path), 'toast.movedToTrash', 'errors.deleteFailed', true)
  }

  return {
    selectionMode, selectedPaths, selectedCount, enterSelectionMode, exitSelectionMode,
    toggleSelect, isSelected, selectAll, clearSelection, batchMove, batchAddTag, batchDelete,
  }
}
