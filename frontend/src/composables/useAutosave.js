import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount } from 'vue'
import { outboxCount, outboxAll, outboxDelete, outboxMarkConflict, outboxHasConflict } from './outbox.js'

const PING_INTERVAL_MS = 30000

// Save after editing stops. There is no periodic save or crash-recovery draft writer.
//
// A replayed update/delete that hits a stale revision (409 local_revision
// conflict) keeps its queue entry, stops retrying it automatically, and flags a
// visible conflict instead of overwriting the note.
export function useAutosave({
  editingNote, isDirty, saveNote, reload, ping,
  editContent = ref(''), editName = ref(''), editTags = ref([]), editFolder = ref(''),
  enabled = ref(true), composing = ref(false), active = ref(true),
  isSafelyQueued = () => false,
  isSaving = ref(false), saveError = ref(null), api = null, conflict = null,
}) {
  const showDraftRestoredBanner = ref(false)
  const online = ref(typeof navigator === 'undefined' ? true : navigator.onLine)
  const saveStatus = computed(() => {
    if (conflict?.value || outboxHasConflict.value) return 'conflict'
    if (outboxCount.value > 0 || !online.value) return 'offline'
    if (saveError.value) return 'error'
    if (isSaving.value) return 'saving'
    if (isDirty.value && hasNoteContent()) return 'dirty'
    return 'synced'
  })

  let replaying = false
  let saveTimer = null

  function cancelPendingSave() {
    if (saveTimer !== null) clearTimeout(saveTimer)
    saveTimer = null
  }

  function hasNoteContent() {
    return Boolean(editingNote.value && (
      editingNote.value.path || editContent.value.trim() || editName.value.trim() || editTags.value?.length
    ))
  }

  function canAutosave() {
    return enabled.value && active.value && hasNoteContent() &&
      isDirty.value && !composing.value && !conflict?.value
  }

  // A change to any editable field restarts the delay, including changes while
  // isDirty was already true. Saving never reloads or remounts the editor.
  const stopWatch = watch(
    () => [editingNote.value, editingNote.value?.path, editContent.value, editName.value,
      JSON.stringify(editTags.value), editFolder.value, isDirty.value,
      enabled.value, composing.value, active.value, conflict?.value],
    () => {
      cancelPendingSave()
      if (!canAutosave()) return
      saveTimer = setTimeout(() => {
        saveTimer = null
        if (canAutosave()) void saveNote({ background: true }).catch(() => {})
      }, 2000)
    },
  )

  // Navigation waits for the same save path as the timer. A durably queued
  // write may be left behind; a failed queue write still needs confirmation.
  async function flushBeforeLeave() {
    await nextTick()
    cancelPendingSave()
    const instance = editingNote.value
    if (instance && !hasNoteContent()) return true
    if (!enabled.value || !instance) return !isDirty.value
    if (composing.value) return false
    while (isDirty.value && !conflict?.value && editingNote.value === instance) {
      const before = JSON.stringify([editContent.value, editName.value, editTags.value, editFolder.value])
      try { await saveNote({ background: true }) } catch (_) {}
      if (!isDirty.value || isSafelyQueued()) break
      // A failed unchanged snapshot cannot improve by retrying immediately.
      // New edits made during the request do need one final navigation flush.
      if (before === JSON.stringify([editContent.value, editName.value, editTags.value, editFolder.value])) break
      if (composing.value) return false
    }
    if (editingNote.value !== instance) return false
    return !isDirty.value || isSafelyQueued()
  }

  function delay(ms) { return new Promise(r => setTimeout(r, ms)) }

  async function markReplayConflict(entry) {
    const marked = await outboxMarkConflict(entry.key, entry.entryId || '')
    const current = editingNote.value
    if (marked && conflict && current && (
      (entry.path && current.path === entry.path) ||
      (entry.clientId && current.clientId === entry.clientId)
    )) conflict.value = true
  }

  async function replayAll() {
    if (replaying) return
    if (typeof navigator !== 'undefined' && !navigator.onLine) return

    let entries
    try { entries = await outboxAll() } catch (_) { return }
    if (!entries.length) return

    replaying = true
    try {
      for (const entry of entries) {
        if (entry.conflict) continue
        // An update/delete that cannot prove its baseline (a legacy entry
        // predating revisions) must never auto-apply: it would let old content
        // overwrite the current server state. Keep it and surface a conflict.
        if ((entry.op === 'update' || entry.op === 'delete') && !entry.baseRevision) {
          try { await markReplayConflict(entry) } catch (_) {}
          continue
        }
        try {
          if (entry.op === 'delete') {
            if (api?.deleteNote) await api.deleteNote(entry.path, entry.baseRevision, { background: true })
            else break
          } else {
            await saveNote({ replay: entry, background: true })
          }
        } catch (e) {
          if (e?.response?.status === 401) return
          if (e?.response?.status === 409) {
            // Keep the queue data, stop auto-retrying this entry, and surface a
            // visible conflict. Never delete or overwrite the offline change.
            try { await markReplayConflict(entry) } catch (_) {}
            continue
          }
          break
        }
        try { await outboxDelete(entry.key, entry.entryId || '') } catch (_) {}
        await delay(50)
      }
      try { await reload() } catch (_) {}
      saveError.value = null
    } finally {
      replaying = false
    }
  }

  // Browser close warning — pure client-side, no network request
  function handleBeforeUnload(e) {
    if (isDirty.value && hasNoteContent()) { e.preventDefault(); e.returnValue = '' }
  }

  // Online/offline tracking for saveStatus display
  function onOnline() { online.value = true }
  function onOffline() { online.value = false }

  let pingTimer = null

  onMounted(() => {
    window.addEventListener('beforeunload', handleBeforeUnload)
    window.addEventListener('online', onOnline)
    window.addEventListener('offline', onOffline)
    pingTimer = setInterval(async () => {
      if (outboxCount.value > 0 && navigator.onLine) {
        try { await ping(); replayAll() } catch (_) {}
      }
    }, PING_INTERVAL_MS)
  })

  onBeforeUnmount(() => {
    cancelPendingSave()
    stopWatch()
    window.removeEventListener('beforeunload', handleBeforeUnload)
    window.removeEventListener('online', onOnline)
    window.removeEventListener('offline', onOffline)
    if (pingTimer) clearInterval(pingTimer)
  })

  return { showDraftRestoredBanner, saveStatus, saveError, replayAll, flushBeforeLeave, cancelPendingSave }
}
