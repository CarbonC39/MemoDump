import { onBeforeUnmount, onMounted, ref } from 'vue'
import apiClient from '../api'
import { useI18n } from '../i18n'
import { showToast } from './useToast'

// Card drag/drop (move notes/folders) + .md/.txt file import via drag/drop or
// the file picker. Folder moves update the current-folder ref + URL so the
// view follows a moved folder; imports open the last imported note.
export function useFileImport({ editFolder, currentFolder, loadAll, openNote, editingNote, updateUrl }) {
  const { t } = useI18n()
  const hoveredNotePath = ref(null)

  // ===== DRAG AND DROP =====
  const rootDropOver = ref(false)
  const isDragging = ref(false)

  // Drag sources live in both the main waterfall and the recursive sidebar.
  // Listen during capture so FolderNode's stop modifiers cannot hide the drag
  // lifecycle from us. External file drags do not dispatch dragstart in this
  // document, so this state represents MemoDump's own card/folder drags.
  function onDragStart() {
    isDragging.value = true
  }

  function onDragEnd() {
    isDragging.value = false
    rootDropOver.value = false
    fileDragCounter = 0
    isFileDragOver.value = false
  }

  // If the editor handles an image drop and calls stopPropagation(), main's
  // @drop listener never runs. Clear the import overlay in capture phase on
  // any document drop so the overlay can never get stuck on screen.
  function onDocumentDropCapture() {
    fileDragCounter = 0
    isFileDragOver.value = false
  }

  onMounted(() => {
    document.addEventListener('dragstart', onDragStart, true)
    document.addEventListener('dragend', onDragEnd, true)
    document.addEventListener('drop', onDocumentDropCapture, true)
  })

  onBeforeUnmount(() => {
    document.removeEventListener('dragstart', onDragStart, true)
    document.removeEventListener('dragend', onDragEnd, true)
    document.removeEventListener('drop', onDocumentDropCapture, true)
  })

  function onNoteDragStart(e, note) {
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('memodump-type', 'note')
    e.dataTransfer.setData('memodump-path', note.path)
  }

  async function onDropNote({ notePath, destFolder }) {
    try {
      await apiClient.moveNote(notePath, destFolder)
      await loadAll()
      if (editingNote.value && editingNote.value.path === notePath) {
        const filename = notePath.split('/').pop()
        const newPath = destFolder ? destFolder + '/' + filename : filename
        openNote({ path: newPath })
      }
    } catch (e) {
      if (e.response?.status === 409) showToast(t('errors.nameExists'), { variant: 'error' })
      else showToast(t('errors.moveFailed'), { variant: 'error' })
    }
  }

  async function onDropFolder({ folderPath, destFolder }) {
    try {
      await apiClient.moveFolder(folderPath, destFolder)
      if (currentFolder.value === folderPath || currentFolder.value.startsWith(folderPath + '/')) {
        const folderName = folderPath.split('/').pop()
        currentFolder.value = destFolder ? destFolder + '/' + folderName : folderName
      }
      await loadAll()
      updateUrl()
    } catch (e) {
      if (e.response?.status === 409) showToast(t('errors.folderExists'), { variant: 'error' })
      else if (e.response?.status === 400) showToast(e.response.data?.error || t('errors.moveFailed'), { variant: 'error' })
      else showToast(t('errors.moveFailed'), { variant: 'error' })
    }
  }

  async function onDropOnRoot(e) {
    rootDropOver.value = false
    const type = e.dataTransfer.getData('memodump-type')
    const path = e.dataTransfer.getData('memodump-path')
    if (!path) return
    if (type === 'note') {
      await onDropNote({ notePath: path, destFolder: '' })
    } else if (type === 'folder') {
      await onDropFolder({ folderPath: path, destFolder: '' })
    }
  }

  // ===== FILE UPLOAD =====
  const uploadingFiles = ref(false)
  const isFileDragOver = ref(false)
  let fileDragCounter = 0

  function onFileInputChange(e) {
    const files = Array.from(e.target.files || [])
    e.target.value = ''
    if (files.length) uploadFiles(files)
  }

  function isImageOnlyDrag(e) {
    const items = Array.from(e.dataTransfer?.items || [])
    if (!items.length) return false
    const fileItems = items.filter(item => item.kind === 'file')
    return fileItems.length > 0 && fileItems.every(item => item.type.startsWith('image/'))
  }

  function onMainDragEnter(e) {
    if (!e.dataTransfer?.types?.includes('Files')) return
    // When dragging images over the rich editor, let the editor handle them
    // without flashing the ".md / .txt import" overlay.
    if (editingNote.value && isImageOnlyDrag(e)) return
    fileDragCounter++
    isFileDragOver.value = true
    e.preventDefault()
  }

  function onMainDragLeave(e) {
    if (!e.dataTransfer?.types?.includes('Files')) return
    fileDragCounter--
    if (fileDragCounter <= 0) {
      fileDragCounter = 0
      isFileDragOver.value = false
    }
  }

  function onMainDragOver(e) {
    if (!e.dataTransfer?.types?.includes('Files')) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
  }

  function onMainDrop(e) {
    if (!e.dataTransfer?.types?.includes('Files')) return
    e.preventDefault()
    fileDragCounter = 0
    isFileDragOver.value = false
    const files = Array.from(e.dataTransfer.files)
    if (files.length) uploadFiles(files)
  }

  async function uploadFiles(files) {
    const allowed = files.filter(f => /\.(md|txt)$/i.test(f.name))
    if (!allowed.length) {
      showToast(t('errors.fileTypeUnsupported'), { variant: 'error' })
      return
    }
    uploadingFiles.value = true
    let lastOpened = null
    for (const file of allowed) {
      const fd = new FormData()
      fd.append('file', file)
      try {
        const res = await apiClient.uploadNote(fd, editFolder.value || currentFolder.value || '')
        lastOpened = res.data
      } catch (e) {
        const msg = e.response?.data?.error || e.message
        showToast(t('errors.importFailed').replace('{name}', file.name).replace('{msg}', msg), { variant: 'error' })
      }
    }
    uploadingFiles.value = false
    await loadAll()
    if (lastOpened) openNote(lastOpened)
  }

  return {
    rootDropOver, isDragging, hoveredNotePath, onNoteDragStart, onDropNote, onDropFolder, onDropOnRoot,
    uploadingFiles, isFileDragOver, onFileInputChange,
    onMainDragEnter, onMainDragLeave, onMainDragOver, onMainDrop, uploadFiles,
  }
}
