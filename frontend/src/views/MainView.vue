<template>
  <div class="main-layout">
    <SidebarPanel
      v-model:mobile-open="mobileSidebar"
      v-model:root-drop-over="rootDropOver"
      :theme-icon="themeIcon"
      :all-notes-active="!searchOpen && !currentFolder && !editingNote && !trashOpen"
      :storage-expanded="openSections.storage"
      :folders="folders"
      :current-folder="currentFolder"
      :uploading-files="uploadingFiles"
      :is-wails-app="isWailsApp"
      :wails-data-dir="wailsDataDir"
      :server-no-auth="serverNoAuth"
      :settings-active="showSettings"
      :is-local-build="isLocalBuild"
      :collapsed="sidebarCollapsed"
      :dragging="isDragging"
      @update:collapsed="toggleSidebarCollapsed"
      @toggle-theme="toggleTheme"
      @new-note="newNote"
      @open-search="openSearchPanel"
      @open-all="handleAllClick"
      @toggle-storage="toggleSection('storage')"
      @new-folder="promptNewFolder"
      @new-note-in="createNewNoteIn"
      @file-change="onFileInputChange"
      @drop-root="onDropOnRoot"
      @select-folder="selectFolder"
      @rename-folder="promptRenameFolder"
      @delete-folder="doDeleteFolder"
      @open-note="openNote"
      @drop-note="onDropNote"
      @drop-folder="onDropFolder"
      @expand-folder="loadFolderNode"
      @change-data-dir="changeDataDirectory"
      @logout="logoutAfterSave"
      @toggle-settings="toggleSettings"
      @open-trash="openTrash"
      :trash-active="trashOpen"
    />

    <!-- Main content -->
    <main class="main-content"
      @dragenter="onMainDragEnter"
      @dragleave="onMainDragLeave"
      @dragover="onMainDragOver"
      @drop="onMainDrop"
    >
      <MainHeader
        :show-settings="showSettings"
        :special-title="trashOpen ? t('trash.title') : ''"
        :editing="Boolean(editingNote)"
        :scrolled="contentScrolled"
        :search-open="searchOpen"
        :has-prev-page="hasPrevPage"
        :current-folder="currentFolder"
        :editor-mode="editorMode"
        :auto-save-enabled="autoSaveEnabled"
        :save-status="saveStatus"
        :is-saving="manualSaving"
        :can-delete="Boolean(editingNote?.path)"
        :save-button-title="saveBtnTitle"
        :sort-mode="sortMode"
        :selection-mode="selectionMode && !showSettings && !trashOpen && !editingNote"
        :selected-count="selectedCount"
        :all-selected="allSelected"
        @toggle-mobile-menu="mobileSidebar = !mobileSidebar"
        @close-settings="showSettings = false"
        @back="goBack"
        @pick-folder="pickEditFolder"
        @toggle-mode="toggleEditorMode"
        @save="manualSave"
        @delete="deleteCurrentNote"
        @close-search="searchOpen = false"
        @sort="setSort"
        @new-note="createNewNoteIn(currentFolder)"
        @enter-select="enterSelectionMode"
        @exit-select="exitSelectionMode"
        @select-all="selectAll(activeNotesList)"
        @clear-selection="clearSelection"
        @batch-move="batchMove()"
        @batch-add-tag="batchAddTag()"
        @batch-delete="batchDelete()"
      >
        <template #special-actions>
          <button v-if="trashOpen" class="btn btn-sm btn-outline btn-danger trash-empty-button" :disabled="trashState.busy || !trashState.count" @click="trashPanel?.empty()">
            <AppIcon name="delete_sweep" :size="16" />
            {{ t('trash.empty') }}
          </button>
        </template>
      </MainHeader>

      <WorkspaceBanners sync-bar :sync-changed-notice="syncChangedNotice" @dismiss-sync="dismissSyncNotice" />

      <div class="content-area" :class="{ 'is-editing': editingNote }" @scroll="contentScrolled = $event.target.scrollTop > 4">
        <!-- Preserve settings drafts and expanded sections between visits. -->
        <KeepAlive>
          <SettingsPanel v-if="showSettings" @close="showSettings = false" @open-shortcuts="shortcutsVisible = true" />
        </KeepAlive>

        <!-- Normal content: hidden when settings is open -->
        <div v-show="!showSettings" class="content-inner">
          <TrashPanel v-if="trashOpen" ref="trashPanel" :confirm="showConfirm" @state="trashState = $event" @restored="onTrashRestored" @changed="loadAll" />
          <div v-if="isInitializing" class="app-init-state" aria-busy="true"></div>

          <!-- Search results (right-side panel) -->
          <SearchNotesView
            v-if="!isInitializing && searchOpen"
            v-model:query="searchQuery"
            v-model:tag="searchTag"
            v-model:hovered-note-path="hoveredNotePath"
            :notes="searchResults"
            :available-tags="allTags"
            :selection-mode="selectionMode"
            :selected-paths="selectedPaths"
            @search="doSearch"
            @dragstart="onNoteDragStart"
            @open-preview="openPreview"
            @toggle-select="toggleSelect"
            @tag-click="onTagClick"
          />

        <!-- Editor -->
        <NoteEditorView
          v-if="!isInitializing && editorEverMounted"
          v-show="editingNote && !searchOpen"
          :mode="editorMode"
          :editor-key="editorKey"
          :initial-content="editingNote?.content || editContent"
          :content="editContent"
          :name="editName"
          :folder="editFolder"
          :tags="editTags"
          :tag-input="tagInput"
          @update="onEditorUpdate"
          @document-ready="onEditorReady"
          @composition="composing = $event"
          @update:mode="editorMode = $event"
          @update:content="editContent = $event; isDirty = true"
          @update:name="editName = $event"
          @update:tags="editTags = $event"
          @update:tag-input="tagInput = $event"
          @dirty="isDirty = true"
          @pick-folder="pickEditFolder"
          @add-tag="addTag"
        />

        <!-- Waterfall notes view -->
        <BrowseNotesView
          v-if="!isInitializing && !searchOpen && !editingNote && !trashOpen"
          v-model:hovered-note-path="hoveredNotePath"
          :notes="sortedDisplayNotes"
          :has-more="Boolean(nextNotesCursor)"
          :loading-more="loadingMoreNotes"
          :selection-mode="selectionMode"
          :selected-paths="selectedPaths"
          @load-more="loadMoreNotes"
          @dragstart="onNoteDragStart"
          @open-preview="openPreview"
          @toggle-select="toggleSelect"
          @tag-click="onTagClick"
        />
        </div>
      </div>

      <WorkspaceOverlays file-drop-only :is-file-drag-over="isFileDragOver" />
    </main>

    <WorkspaceBanners
      :show-draft-restored-banner="showDraftRestoredBanner"
      :media-notice="mediaNotice"
      :pending-image-count="pendingImageCount"
      :media-retrying="mediaRetrying"
      @dismiss-draft="showDraftRestoredBanner = false"
      @dismiss-media="mediaNotice = null"
      @retry-pending-images="retryPendingImages"
      @open-image-settings="openImageSettings"
    />

    <WorkspaceOverlays
      :folder-picker="folderPicker"
      :flat-folders-for-picker="flatFoldersForPicker"
      :prompt-visible="promptVisible"
      :prompt-title="promptTitle"
      :prompt-value="promptValue"
      :confirm-dialog="confirmDialog"
      :copy-dialog="copyDialog"
      :preview-visible="previewVisible"
      :preview-note="previewNote"
      :has-overlay-above-preview="hasBlockingDialog"
      :shortcuts-visible="shortcutsVisible"
      @update:selected="folderPicker.selected = $event"
      @update:new-folder-name="folderPicker.newFolderName = $event"
      @close-folder-picker="closeFolderPicker"
      @confirm="confirmFolderPicker"
      @start-create="startCreateFolderInPicker"
      @cancel-create="cancelNewFolderInPicker"
      @submit-create="submitNewFolderInPicker"
      @update:prompt-value="promptValue = $event"
      @submit-prompt="submitPrompt"
      @cancel-prompt="cancelPrompt"
      @accept-confirm="acceptConfirm"
      @cancel-confirm="cancelConfirm"
      @close-copy="copyDialog.visible = false"
      @copy-dialog-text="copyFromDialog"
      @close-preview="closePreview"
      @preview-edit="onPreviewEdit"
      @preview-copy="onPreviewCopy"
      @preview-duplicate="onPreviewDuplicate"
      @preview-download="onPreviewDownload"
      @preview-move="onPreviewMove"
      @preview-delete="onPreviewDelete"
      @preview-updated="onPreviewUpdated"
      @close-shortcuts="shortcutsVisible = false"
    />

  </div>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount, watch, provide } from 'vue'
import { useRouter, useRoute, onBeforeRouteLeave } from 'vue-router'
import apiClient from '../api'
import NoteEditorView from '../components/NoteEditorView.vue'
import AppIcon from '../components/AppIcon.vue'
import MainHeader from '../components/MainHeader.vue'
import BrowseNotesView from '../components/BrowseNotesView.vue'
import SearchNotesView from '../components/SearchNotesView.vue'
import SidebarPanel from '../components/SidebarPanel.vue'
import WorkspaceBanners from '../components/WorkspaceBanners.vue'
import WorkspaceOverlays from '../components/WorkspaceOverlays.vue'
import SettingsPanel from '../components/SettingsPanel.vue'
import TrashPanel from '../components/TrashPanel.vue'
import { useI18n } from '../i18n'
import { useAppInit } from '../composables/useAppInit'
import { useCardLayout } from '../composables/useCardLayout'
import { useDialogs } from '../composables/useDialogs'
import { useAutosave } from '../composables/useAutosave'
import { autoSaveEnabled } from '../composables/useEditorSettings'
import { useFileImport } from '../composables/useFileImport'
import { useMultiSelect } from '../composables/useMultiSelect'
import { showToast } from '../composables/useToast'
import { trashUndoOptions } from '../composables/trashUndo'
import { withShortcut } from '../utils/shortcuts'
import { initImageSettings, refreshImageSettings } from '../composables/useImageSettings'
import {
  initMediaOutbox,
  startMediaFlushLoop,
  mediaNotice,
  pendingImageCount,
  retryAllPending,
} from '../composables/mediaOutbox'
import { outboxAll } from '../composables/outbox.js'
import { useTheme } from '../composables/useTheme.js'
import { useNoteEditor } from '../composables/useNoteEditor.js'
import { useNoteBrowser } from '../composables/useNoteBrowser.js'
import { useNoteSearch } from '../composables/useNoteSearch.js'
import { useNotePersistence } from '../composables/useNotePersistence.js'
import { useFolderActions } from '../composables/useFolderActions.js'
import { useAppSettings } from '../composables/useAppSettings.js'
import { useWorkspaceNavigation } from '../composables/useWorkspaceNavigation.js'
import { useSyncPolling } from '../composables/useSyncPolling.js'
import { refreshSyncSettings, setOnSyncChanged } from '../composables/useSyncSettings.js'
import { cloudSyncAvailable } from '../composables/runtime.js'
import { startSyncScheduler, stopSyncScheduler, setSchedulerOnAttempt } from '../sync/browserService.js'
import { preloadRichEditor } from '../components/richEditorLoader.js'

const router = useRouter()
const route = useRoute()
const { t } = useI18n()
const { themeIcon, setTheme } = useTheme()

const { isWailsApp, isLocalBuild, wailsDataDir, serverNoAuth, mobileSidebar, sidebarCollapsed, toggleSidebarCollapsed, openSections, toggleSection, initWails, changeDataDir, doLogout } = useAppInit()

const showSettings = ref(false)
const contentScrolled = ref(false)
const trashOpen = ref(false)
const trashPanel = ref(null)
const trashState = ref({ count: 0, busy: true })
const mediaRetrying = ref(false)
const isInitializing = ref(true)

async function retryPendingImages() {
  if (mediaRetrying.value) return
  mediaRetrying.value = true
  try {
    await retryAllPending()
  } finally {
    mediaRetrying.value = false
  }
}

async function openImageSettings() {
  if (editingNote.value?.path && !(await confirmLeave())) return
  mobileSidebar.value = false
  showSettings.value = true
  await refreshImageSettings()
  // Refresh cloud-sync recovery details whenever the panel opens, so a stale or
  // temporarily-failed recovery fetch is retried on every open (R5.4).
  refreshSyncSettings()
}

async function toggleSettings() {
  if (showSettings.value) {
    showSettings.value = false
    return
  }
  await openImageSettings()
}
const { getDefaultHome } = useAppSettings()
const layout = useCardLayout()
provide('layout', layout)

const noteBrowser = useNoteBrowser({ api: apiClient })
const {
  searchOpen, searchResults, searchQuery, searchTag, doSearch,
} = useNoteSearch({ api: apiClient })

const {
  allNotes, folders, currentFolder,
  nextNotesCursor, loadingMoreNotes, sortMode,
  sortedDisplayNotes, flatFoldersForPicker,
  setSort, loadFolderNode, loadMoreNotes,
  refreshAfterSave, refreshRootFolders, loadFolderTreeForPicker,
} = noteBrowser

const allTags = computed(() => {
  const counts = new Map()
  for (const note of allNotes.value) {
    for (const tag of note.tags || []) {
      counts.set(tag, (counts.get(tag) || 0) + 1)
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([tag]) => tag)
})

async function loadAll(...args) {
  try {
    return await noteBrowser.loadAll(...args)
  } finally {
    layout.invalidateCardCache()
  }
}


const {
  confirmDialog, showConfirm, acceptConfirm, cancelConfirm,
  promptVisible, promptTitle, promptValue, showPrompt, submitPrompt, cancelPrompt,
  copyDialog, copyFromDialog,
  folderPicker, showFolderPicker: showFolderPickerDialog, closeFolderPicker, confirmFolderPicker,
  startCreateFolderInPicker, cancelNewFolderInPicker, submitNewFolderInPicker,
} = useDialogs({ folders })

async function showFolderPicker(...args) {
  try { await loadFolderTreeForPicker() } catch (_) {}
  return showFolderPickerDialog(...args)
}

const noteEditor = useNoteEditor()
const {
  editingNote, editName, editTags, editFolder, editContent, tagInput,
  editorKey, isDirty, isSaving, editorMode,
  onEditorUpdate, onEditorReady, addTag, toggleEditorMode,
} = noteEditor
const editorEverMounted = ref(false)
watch(editingNote, (note) => {
  if (note) editorEverMounted.value = true
}, { immediate: true })

let updateUrlHandler = () => {}

const {
  saveError, conflict, openDocument, saveNote, deleteCurrent,
  manualSaving, isSafelyQueued,
} = useNotePersistence({
  api: apiClient,
  editor: noteEditor,
  onSaved: (savedNote, { background = false, current = true } = {}) => {
    layout.invalidateCardCache(savedNote.path)
    if (current) updateUrlHandler(savedNote)
    if (!background) void refreshAfterSave(savedNote)
  },
})

const composing = ref(false)
const { showDraftRestoredBanner, saveStatus, replayAll, flushBeforeLeave, cancelPendingSave } = useAutosave({
  editingNote, isDirty, saveNote, editContent, editName, editTags, editFolder,
  composing, enabled: autoSaveEnabled, active: computed(() => !showSettings.value), isSafelyQueued,
  reload: loadAll, ping: () => apiClient.ping({ background: true }), saveError,
  api: apiClient, conflict, isSaving,
})

const {
  hasPrevPage, updateUrl, confirmLeave, forceNewNote: _forceNewNote,
  newNote, createNewNoteIn, openNote, selectFolder,
  handleAllClick, openSearchPanel, goBack, deleteCurrentNote,
  initialize,
} = useWorkspaceNavigation({
  router, route,
  editor: noteEditor,
  browser: noteBrowser,
  searchOpen, showSettings, mobileSidebar, openSections,
  specialView: trashOpen,
  openDocument, deleteCurrent, loadAll,
  readOutbox: outboxAll,
  replayAll, showDraftRestoredBanner, confirmDiscard: message => showConfirm({ message, title: t('modals.confirm'), okLabel: t('modals.confirm') }), t, flushBeforeLeave,
  getDefaultHome, refreshSearch: () => doSearch({ immediate: true }),
})
updateUrlHandler = updateUrl

async function openTrash() {
  if (!(await confirmLeave())) return
  noteEditor.clearDocument()
  searchOpen.value = false
  showSettings.value = false
  mobileSidebar.value = false
  trashOpen.value = true
  updateUrl()
}

async function onTrashRestored(entry) {
  await loadAll()
  if (entry.kind === 'note') await openNote({ path: entry.path })
  else await selectFolder(entry.path)
}

// R5.4: lightweight automatic-sync poller. A connected replica's backend can
// change local Markdown without a frontend request, so while the document is
// visible we poll the redacted status every 30s, refresh the list when an
// automatic attempt completes, adopt a clean open note's new revision, close a
// remotely-deleted note, and never replace a dirty buffer.
const syncChangedNotice = ref('')
const syncPolling = useSyncPolling({
  api: apiClient,
  editor: {
    ...noteEditor,
    // An offline (unsaved outbox) or conflicting buffer is protected too: the
    // poller must never replace or close a clean-looking editor that still has
    // queued or conflicting changes. saveStatus incorporates both states.
    isOffline: computed(() => saveStatus.value === 'offline'),
    isConflict: computed(() => saveStatus.value === 'conflict'),
  },
  available: cloudSyncAvailable(),
  onAutoSync: loadAll,
  onNotice: () => {
    syncChangedNotice.value = t('sync.syncedVersionChanged')
  },
  onNoteClosed: () => {
    syncChangedNotice.value = t('sync.noteDeletedBySync')
  },
  onRecoveryChanged: () => {
    refreshSyncSettings()
  },
})
function dismissSyncNotice() {
  syncChangedNotice.value = ''
}

// A successful manual Run-now (or a recovery restore) refreshes the list and
// the open note through the same safe logic the auto-sync poller uses, so a
// manual pull or restore is never stale — even when the cycle reports
// Synced=false after pulling some notes.
setOnSyncChanged(() => {
  loadAll()
  syncPolling.refreshOpenNote()
})

const {
  promptNewFolder,
  promptRenameFolder,
  deleteFolder: doDeleteFolder,
} = useFolderActions({
  api: apiClient,
  currentFolder,
  loadAll,
  loadFolderNode,
  refreshRootFolders,
  showPrompt,
  showConfirm,
  t,
  updateUrl,
  beforeDelete: async folder => {
    const path = editingNote.value?.path || ''
    return path === folder || path.startsWith(folder + '/') ? confirmLeave() : true
  },
  onDeleted: folder => {
    const path = editingNote.value?.path || ''
    if (path === folder || path.startsWith(folder + '/')) _forceNewNote()
  },
})

const {
  selectionMode, selectedPaths, selectedCount, enterSelectionMode, exitSelectionMode,
  toggleSelect, selectAll, clearSelection, batchMove, batchAddTag, batchDelete,
} = useMultiSelect({ api: apiClient, loadAll, showFolderPicker, showPrompt, t })

const activeNotesList = computed(() => (searchOpen.value ? searchResults.value : sortedDisplayNotes.value))
const allSelected = computed(() => activeNotesList.value.length > 0 && selectedCount.value === activeNotesList.value.length)

const shortcutsVisible = ref(false)
const previewNote = ref(null)
const previewVisible = computed(() => Boolean(previewNote.value))
const hasBlockingDialog = computed(() => (
  shortcutsVisible.value
  || promptVisible.value
  || confirmDialog.visible
  || folderPicker.visible
  || copyDialog.visible
))

function openPreview(note) {
  previewNote.value = note
}

function closePreview() {
  previewNote.value = null
}

function onPreviewEdit(note) {
  closePreview()
  if (note) void openNote(note)
}

async function copyTextWithFallback(content) {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(content)
      showToast(t('toast.copied'))
      return
    } catch (_) {}
  }

  const ta = document.createElement('textarea')
  ta.value = content
  ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;padding:0;border:none;outline:none;font-size:16px;opacity:0.01;'
  document.body.appendChild(ta)
  ta.focus({ preventScroll: true })
  ta.setSelectionRange(0, content.length)
  const ok = document.execCommand('copy')
  document.body.removeChild(ta)
  if (ok) {
    showToast(t('toast.copied'))
    return
  }

  copyDialog.content = content
  copyDialog.visible = true
}

async function onPreviewCopy(note, preloadedContent) {
  if (!note) return
  try {
    const content = typeof preloadedContent === 'string'
      ? preloadedContent
      : (await apiClient.getNote(note.path)).data.content || ''
    await copyTextWithFallback(content)
  } catch (e) {
    showToast(t('errors.copyFailed'), { variant: 'error' })
  }
}

async function onPreviewDownload(note, preloadedContent) {
  if (!note) return
  try {
    const content = typeof preloadedContent === 'string'
      ? preloadedContent
      : (await apiClient.getNote(note.path)).data.content || ''
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = (note.name || 'note') + '.md'
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  } catch (e) {
    showToast(t('errors.downloadFailed'), { variant: 'error' })
  }
}

async function onPreviewDuplicate(note) {
  closePreview()
  if (!note) return
  try {
    await apiClient.duplicateNote(note.path)
    await loadAll()
    showToast(t('toast.duplicated'))
  } catch {
    showToast(t('toast.duplicateFailed'), { variant: 'error' })
  }
}

async function onPreviewMove(note) {
  closePreview()
  if (!note) return
  const noteParts = note.path.split('/')
  const curFolder = noteParts.length > 1 ? noteParts.slice(0, -1).join('/') : ''
  const dest = await showFolderPicker(curFolder, { mode: 'move', currentFolder: curFolder })
  if (dest === null) return
  try {
    await apiClient.moveNote(note.path, dest)
    await loadAll()
    if (editingNote.value && editingNote.value.path === note.path) {
      const newPath = dest ? dest + '/' + note.path.split('/').pop() : note.path.split('/').pop()
      openNote({ path: newPath })
    }
    showToast(t('toast.moved'))
  } catch (e) {
    showToast(t('errors.moveFailed'), { variant: 'error' })
  }
}

async function onPreviewDelete(note) {
  closePreview()
  if (!note) return
  try {
    const result = await apiClient.deleteNote(note.path)
    const id = result?.data?.trashId
    showToast(t('toast.movedToTrash'), trashUndoOptions({
      api: apiClient, ids: id ? [id] : [], loadAll, showToast, t,
    }))
    await loadAll()
    if (editingNote.value && editingNote.value.path === note.path) _forceNewNote()
  } catch (e) {
    showToast(t('errors.deleteFailed'), { variant: 'error' })
  }
}

function onPreviewUpdated(note) {
  layout.invalidateCardCache(note?.path)
  void loadAll()
}

function onTagClick(tag) {
  searchTag.value = tag
  searchQuery.value = ''
  void openSearchPanel()
  void doSearch({ immediate: true })
}

watch(currentFolder, () => exitSelectionMode())
watch(editingNote, (note) => {
  if (note) {
    exitSelectionMode()
    closePreview()
  }
})
watch(showSettings, (open) => { if (open) exitSelectionMode() })
watch(trashOpen, (open) => { if (open) exitSelectionMode() })
watch([editingNote, showSettings, searchOpen, trashOpen], () => { contentScrolled.value = false })

const saveBtnTitle = computed(() => {
  let label
  switch (saveStatus.value) {
    case 'offline': label = t('status.offlineTitle'); break
    case 'saving':
    case 'dirty': label = t('status.dirtyTitle'); break
    case 'conflict': label = t('status.conflictTitle'); break
    case 'error': label = saveError.value || t('status.errorTitle'); break
    default: label = t('status.syncedTitle'); break
  }
  return withShortcut(label, 'Mod+S')
})

function manualSave() {
  cancelPendingSave()
  return saveNote().catch(error => {
    saveError.value = error?.message || String(error)
  })
}

let leavingApproved = false
async function logoutAfterSave() {
  if (!(await confirmLeave())) return
  leavingApproved = true
  try { await doLogout() } finally { leavingApproved = false }
}

async function changeDataDirectory() {
  if (await confirmLeave()) await changeDataDir()
}

onBeforeRouteLeave(() => leavingApproved || confirmLeave())

function toggleTheme() {
  // If currently dark (DOM has data-theme="dark"), switch to light.
  // If currently light, switch to dark. Simple binary toggle.
  const isDark = document.documentElement.getAttribute('data-theme') === 'dark'
  setTheme(isDark ? 'light' : 'dark')
}

function isEditableTarget(el) {
  return Boolean(el?.closest?.('input, textarea, select, [contenteditable="true"], .ProseMirror'))
}

function handleGlobalKeydown(e) {
  if (e.key === 'Escape') {
    if (e.defaultPrevented) return
    if (shortcutsVisible.value) {
      e.preventDefault()
      shortcutsVisible.value = false
      return
    }
    if (copyDialog.visible) {
      e.preventDefault()
      copyDialog.visible = false
      return
    }
    if (confirmDialog.visible) {
      e.preventDefault()
      cancelConfirm()
      return
    }
    if (promptVisible.value) {
      e.preventDefault()
      cancelPrompt()
      return
    }
    if (folderPicker.visible) {
      e.preventDefault()
      closeFolderPicker()
      return
    }
    if (previewVisible.value) {
      e.preventDefault()
      closePreview()
      return
    }
    if (showSettings.value) {
      e.preventDefault()
      showSettings.value = false
      return
    }
    if (searchOpen.value) {
      e.preventDefault()
      searchOpen.value = false
      return
    }
    if (selectionMode.value) {
      e.preventDefault()
      exitSelectionMode()
    }
    return
  }

  if (hasBlockingDialog.value) return

  const mod = e.ctrlKey || e.metaKey
  const key = e.key.toLowerCase()

  if (mod && !e.altKey && !e.shiftKey && key === 's') {
    if (editingNote.value && !previewVisible.value) {
      e.preventDefault()
      void manualSave()
    }
    return
  }
  if (mod && e.shiftKey && !e.altKey && key === 'm') {
    if (editingNote.value && !previewVisible.value) {
      e.preventDefault()
      void toggleEditorMode()
    }
    return
  }
  if (mod && !e.altKey && !e.shiftKey && key === 'k') {
    if (!previewVisible.value) {
      e.preventDefault()
      void openSearchPanel()
    }
    return
  }
  if (((mod && !e.altKey && !e.shiftKey) || (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey)) && key === 'n') {
    if (!previewVisible.value) {
      e.preventDefault()
      void newNote()
    }
    return
  }
  if (!mod && !e.altKey && !e.shiftKey && key === 'e' && !isEditableTarget(e.target)) {
    if (previewVisible.value && previewNote.value) {
      e.preventDefault()
      onPreviewEdit(previewNote.value)
    }
    return
  }
  if (e.key === '?' && !mod && !e.altKey && !isEditableTarget(e.target) && !previewVisible.value) {
    e.preventDefault()
    shortcutsVisible.value = !shortcutsVisible.value
  }
}

let cancelEditorPreload

onMounted(async () => {
  const preload = () => preloadRichEditor().catch(() => {})
  if (typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(preload)
    cancelEditorPreload = () => window.cancelIdleCallback(id)
  } else {
    const id = window.setTimeout(preload, 800)
    cancelEditorPreload = () => window.clearTimeout(id)
  }
  window.addEventListener('keydown', handleGlobalKeydown)
  // Hard bootstrap order: image settings and media-outbox hydration must
  // complete before the editor mounts, so the object URL mapping exists
  // before any note markdown is rendered.
  await initImageSettings()
  await initMediaOutbox()
  startMediaFlushLoop()
  await initialize({
    onReady: () => { isInitializing.value = false },
  })
  syncPolling.start()
  // R6.6: the Pure frontend/PWA build owns a page-lifetime sync scheduler.
  // Automatic attempts refresh the visible list and the open note directly
  // (a dirty/saving/offline/conflicting buffer is never replaced or closed).
  if (isLocalBuild) {
    setSchedulerOnAttempt(() => {
      loadAll()
      syncPolling.refreshOpenNote()
    })
    startSyncScheduler()
  }
})

onBeforeUnmount(() => {
  cancelEditorPreload?.()
  window.removeEventListener('keydown', handleGlobalKeydown)
  syncPolling.stop()
  if (isLocalBuild) stopSyncScheduler()
})

// ===== FOLDER PICKER FOR META PANEL =====
async function pickEditFolder() {
  const dest = await showFolderPicker(editFolder.value, { mode: 'select' })
  if (dest !== null && dest !== editFolder.value) {
    editFolder.value = dest
    isDirty.value = true
  }
}

const dnd = useFileImport({ editFolder, currentFolder, loadAll, openNote, editingNote, updateUrl })
const {
  rootDropOver, isDragging, hoveredNotePath, onNoteDragStart, onDropNote, onDropFolder, onDropOnRoot,
  uploadingFiles, isFileDragOver, onFileInputChange,
  onMainDragEnter, onMainDragLeave, onMainDragOver, onMainDrop,
} = dnd
provide('dnd', dnd)
</script>

<style scoped>
.trash-empty-button { color: var(--danger); border-color: var(--danger); }
.trash-empty-button:hover { color: var(--danger); border-color: var(--danger); background: var(--danger-light); }

.main-layout {
  display: flex;
  height: 100%;
  width: 100%;
}

/* ======= MAIN CONTENT ======= */
.main-content {
  position: relative;
  flex: 1;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  min-width: 0;
}
.main-content :deep(.main-header.editing-floating + .sync-changed-notice) {
  margin-top: var(--header-height);
}
@media (max-width: 768px) {
  .main-content :deep(.main-header.editing-floating + .sync-changed-notice) {
    margin-top: 0;
  }
}
/* ======= CONTENT AREA ======= */
.content-area {
  flex: 1;
  overflow-y: auto;
  scrollbar-gutter: stable;
  background: var(--bg);
}
.content-area.is-editing {
  background: var(--bg-card);
  display: flex;
  flex-direction: column;
}

/* Editing mode: only change height so raw textarea fills viewport.
   Do NOT change the waterfall/search layout — those remain block. */
.content-area.is-editing .content-inner {
  height: 100%;
}
.app-init-state {
  min-height: 100%;
  background: var(--bg);
}

@media (min-width: 769px) and (max-width: 1100px) {
  /* 2-col handled by JS columnCount, CSS just ensures gap stays */
}

</style>
