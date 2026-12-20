import { computed, reactive, ref } from 'vue'

export function useWorkspaceNavigation({
  router,
  route,
  editor,
  browser,
  searchOpen,
  showSettings,
  specialView = ref(false),
  mobileSidebar,
  openSections,
  openDocument,
  deleteCurrent,
  loadAll,
  readOutbox,
  replayAll,
  showDraftRestoredBanner,
  t,
  getDefaultHome = () => 'new',
  refreshSearch = () => {},
  flushBeforeLeave = async () => false,
  confirmDiscard = message => globalThis.confirm(message),
  notify = message => globalThis.alert(message),
} = {}) {
  const {
    editingNote, editFolder, isDirty,
    createDocument, restoreDraft,
  } = editor
  const {
    currentFolder, displayNotes, allNotes, loadFolderPage,
  } = browser

  const prevView = reactive({ folder: '', search: false })
  const hasPrevPage = computed(() => prevView.search || Boolean(prevView.folder))

  function updateUrl() {
    const query = {}
    if (specialView.value) query.trash = '1'
    else if (editingNote.value?.path) query.note = editingNote.value.path
    else if (currentFolder.value) query.folder = currentFolder.value
    else if (searchOpen.value) query.search = '1'
    router.replace({ query })
  }

  async function confirmLeave() {
    if (!isDirty.value) return true
    if (await flushBeforeLeave()) return true
    return confirmDiscard(t('modals.unsavedChanges'))
  }

  function forceNewNote() {
    specialView.value = false
    showSettings.value = false
    prevView.folder = currentFolder.value
    prevView.search = searchOpen.value
    createDocument(currentFolder.value)
    searchOpen.value = false
    mobileSidebar.value = false
    updateUrl()
  }

  async function newNote() {
    if (!(await confirmLeave())) return
    forceNewNote()
  }

  async function createNewNoteIn(folderPath) {
    if (!(await confirmLeave())) return
    forceNewNote()
    editFolder.value = folderPath
    openSections.storage = true
  }

  async function openNote(note) {
    if (!(await confirmLeave())) return
    prevView.folder = currentFolder.value
    prevView.search = searchOpen.value
    try {
      await openDocument(note)
      specialView.value = false
      searchOpen.value = false
      mobileSidebar.value = false
      updateUrl()
    } catch (error) {
      console.error('Failed to open note', error)
    }
  }

  async function selectFolder(folderPath) {
    if (!(await confirmLeave())) return
    specialView.value = false
    showSettings.value = false
    editingNote.value = null
    isDirty.value = false
    searchOpen.value = false
    mobileSidebar.value = false
    try { await loadFolderPage(folderPath) } catch (_) {}
    updateUrl()
  }

  function showAllNotes() {
    specialView.value = false
    showSettings.value = false
    editingNote.value = null
    isDirty.value = false
    searchOpen.value = false
    currentFolder.value = ''
  }

  async function handleAllClick() {
    if (!(await confirmLeave())) return
    showAllNotes()
    mobileSidebar.value = false
    updateUrl()
    await loadAll()
  }

  async function openSearchPanel() {
    if (!(await confirmLeave())) return
    specialView.value = false
    showSettings.value = false
    searchOpen.value = true
    editingNote.value = null
    isDirty.value = false
    mobileSidebar.value = false
    updateUrl()
  }

  async function goBack() {
    if (!(await confirmLeave())) return
    editingNote.value = null
    isDirty.value = false
    if (prevView.search) {
      searchOpen.value = true
      currentFolder.value = ''
      updateUrl()
      await refreshSearch()
    } else if (prevView.folder) {
      await selectFolder(prevView.folder)
    } else {
      await handleAllClick()
    }
  }

  async function deleteCurrentNote() {
    try {
      await deleteCurrent()
      await loadAll()
      forceNewNote()
    } catch (_) {
      notify(t('errors.deleteFailed'))
    }
  }

  async function restoreFromUrl() {
    if (route.query.trash === '1') {
      specialView.value = true
      return
    }
    const { note, folder } = route.query
    if (note) {
      try {
        await openDocument({ path: note })
        searchOpen.value = false
        return
      } catch (_) {}
    }
    if (folder) {
      openSections.storage = true
      try {
        await loadFolderPage(folder)
      } catch (_) {
        displayNotes.value = allNotes.value
      }
      return
    }
    if (!note && getDefaultHome() === 'all') showAllNotes()
    else forceNewNote()
  }

  async function initialize({ onReady = () => {} } = {}) {
    const listLoad = loadAll()
    let restored = false
    try {
      const entries = await readOutbox()
      if (entries.length) {
        restoreDraft(entries[entries.length - 1])
        showDraftRestoredBanner.value = true
        restored = true
      }
    } catch (_) {}

    if (!restored) await restoreFromUrl()
    onReady()
    await listLoad
    if (typeof navigator === 'undefined' || navigator.onLine) replayAll()
  }

  return {
    prevView,
    hasPrevPage,
    updateUrl,
    confirmLeave,
    forceNewNote,
    newNote,
    createNewNoteIn,
    openNote,
    selectFolder,
    handleAllClick,
    openSearchPanel,
    goBack,
    deleteCurrentNote,
    restoreFromUrl,
    initialize,
  }
}
