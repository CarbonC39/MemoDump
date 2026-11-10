import { ref } from 'vue'
import { isTimestampName } from '../utils'
import { buildEntry, buildDeleteEntry, outboxPut, outboxAcknowledge } from './outbox.js'

function parentOf(path) {
  const parts = (path || '').split('/')
  return parts.length > 1 ? parts.slice(0, -1).join('/') : ''
}

function sameValues(snapshot, editor) {
  return snapshot.content === editor.editContent.value &&
    snapshot.name === editor.editName.value &&
    snapshot.folder === editor.editFolder.value &&
    JSON.stringify(snapshot.tags) === JSON.stringify(editor.editTags.value || [])
}

function snapshotOf(document, editor) {
  return {
    document,
    record: document ? { ...document } : {},
    content: editor.editContent.value,
    name: editor.editName.value,
    tags: [...(editor.editTags.value || [])],
    folder: editor.editFolder.value,
  }
}

export function useNotePersistence({
  api,
  editor,
  enqueue = outboxPut,
  remove = null,
  acknowledge = null,
  makeEntry = buildEntry,
  makeDeleteEntry = buildDeleteEntry,
  onSaved = () => {},
} = {}) {
  if (!api) throw new Error('useNotePersistence requires an API implementation')

  const {
    editingNote, editName, editTags, editFolder, editContent,
    isDirty, isSaving, loadDocument,
  } = editor
  const saveError = ref(null)
  const conflict = ref(false)
  const manualSaving = ref(false)
  const queuedSnapshot = ref(null)
  let foregroundRequests = 0
  let activeSave = null

  function isSafelyQueued() {
    const queued = queuedSnapshot.value
    return Boolean(queued && queued.document === editingNote.value && sameValues(queued, editor))
  }

  async function openDocument(note) {
    conflict.value = false
    const response = await api.getNote(note.path)
    loadDocument(response.data)
    return response.data
  }

  async function queueSnapshot(snapshot) {
    const refs = {
      editingNote: { value: snapshot.record },
      editContent: { value: snapshot.content },
      editName: { value: snapshot.name },
      editTags: { value: snapshot.tags },
      editFolder: { value: snapshot.folder },
    }
    const entry = makeEntry(refs)
    // The caller awaits the IDB transaction commit. Failure is intentionally
    // propagated: without this boundary we cannot claim the write is durable.
    const writtenEntry = await enqueue(entry)
    queuedSnapshot.value = { ...snapshot, entryId: writtenEntry?.entryId || entry.entryId || null }
    return entry
  }

  async function runSave({ background = false, replay = null } = {}) {
    const fromReplay = Boolean(replay)
    const document = fromReplay
      ? (editingNote.value && ((replay.clientId && editingNote.value.clientId === replay.clientId) || (replay.path && editingNote.value.path === replay.path)) ? editingNote.value : null)
      : editingNote.value
    const snapshot = fromReplay
      ? { document, record: { path: replay.path, clientId: replay.clientId }, content: replay.content, name: replay.name, tags: [...(replay.tags || [])], folder: replay.folder || '' }
      : snapshotOf(document, editor)
    const content = snapshot.content
    const tags = snapshot.tags
    const name = snapshot.name
    const folder = snapshot.folder
    const path = fromReplay ? replay.path : document?.path
    const savedEntryId = fromReplay
      ? (replay.entryId || '')
      : (queuedSnapshot.value?.document === document ? queuedSnapshot.value.entryId : null)

    if (!fromReplay) isSaving.value = true
    try {
      let resultNode
      if (path) {
        const originalTitle = fromReplay
          ? (isTimestampName(replay.originalName) ? '' : (replay.originalName ?? name))
          : (isTimestampName(document.name) ? '' : (document.name || ''))
        const baseRevision = fromReplay ? (replay.baseRevision || '') : (document?.revision || '')
        if (fromReplay && !baseRevision) {
          throw { response: { status: 409, data: { error: { code: 'local_revision_conflict' } } } }
        }
        const payload = { content, tags }
        if (baseRevision) payload.baseRevision = baseRevision
        if (name !== originalTitle) payload.rename = name
        if (folder !== parentOf(path)) payload.destination = folder
        const response = background
          ? await api.updateNote(path, payload, { background: true })
          : await api.updateNote(path, payload)
        resultNode = response.data
      } else {
        const payload = { content, name: name || '', folder, tags }
        const response = background
          ? await api.createNote(payload, { background: true })
          : await api.createNote(payload)
        resultNode = response.data
      }

      const isCurrent = Boolean(document && editingNote.value === document)
      const stillCurrent = isCurrent && sameValues(snapshot, editor)
      if (stillCurrent) {
        document.path = resultNode.path
        document.name = resultNode.name
        document.tags = [...tags]
        document.content = content
        if (resultNode.revision) document.revision = resultNode.revision
        if (editName.value === name) editName.value = isTimestampName(resultNode.name) ? '' : (resultNode.name || '')
        if (editFolder.value === folder) editFolder.value = parentOf(resultNode.path)
        isDirty.value = false
        queuedSnapshot.value = null
        saveError.value = null
        conflict.value = false
        try { onSaved(resultNode, { background, current: true }) } catch (_) {}
      } else if (isCurrent) {
        // The server accepted this captured snapshot, but newer edits remain.
        document.path = resultNode.path
        document.name = resultNode.name
        if (resultNode.revision) document.revision = resultNode.revision
        isDirty.value = true
        try { onSaved(resultNode, { background, current: true }) } catch (_) {}
      }

      const key = path || (snapshot.record?.clientId ? `new::${snapshot.record.clientId}` : '')
      if (key) {
        try {
          if (acknowledge) await acknowledge(key, savedEntryId, resultNode, snapshot)
          else if (remove) {
            if (savedEntryId) await remove(key, savedEntryId)
            else await remove(key)
          } else await outboxAcknowledge(key, savedEntryId, resultNode, snapshot)
        } catch (cleanupError) {
          // The server write already succeeded. Keep any pending entry for
          // conservative replay; never turn cleanup failure into a second write.
          if (editingNote.value === document) saveError.value = cleanupError?.message || cleanupError
        }
      }
      return { node: resultNode, succeeded: true }
    } catch (error) {
      if (fromReplay) throw error
      if (error?.response?.status === 409) {
        if (editingNote.value === document) conflict.value = true
        if (background) {
          if (editingNote.value === document) saveError.value = error?.response?.data?.error || error.message
          return { node: undefined, succeeded: false }
        }
        if (editingNote.value === document) saveError.value = null
        return { node: undefined, succeeded: false }
      }
      if (!error?.response || error?.response?.status === 401) {
        await queueSnapshot(snapshot)
        if (background) {
          if (editingNote.value === document) saveError.value = null
          return { node: undefined, succeeded: false }
        }
        return { node: undefined, succeeded: false }
      }
      if (editingNote.value === document) saveError.value = error?.response?.data?.error || error.message
      return { node: undefined, succeeded: false }
    } finally {
      if (!fromReplay) isSaving.value = false
    }
  }

  async function saveNote(options = {}) {
    if (!options.replay && !editingNote.value) return undefined
    const requestedDocument = editingNote.value
    const background = Boolean(options.background)
    if (!background) foregroundRequests++
    manualSaving.value = foregroundRequests > 0
    try {
      const previous = activeSave
      const task = (async () => {
        if (previous) {
          try { await previous } catch (_) { /* a later explicit flush may retry */ }
          if (!options.replay && editingNote.value !== requestedDocument) return { node: undefined, succeeded: false }
          if (options.replay) return await runSave(options)
          if (!isDirty.value || !editingNote.value || isSafelyQueued()) return { node: undefined, succeeded: false }
        }
        // One invocation issues at most one request. A later debounce/flush
        // invocation can wait here and save the newest dirty snapshot.
        return await runSave(options)
      })()
      activeSave = task
      try {
        const result = await task
        return result?.node
      } finally {
        if (activeSave === task) activeSave = null
      }
    } finally {
      if (!background) foregroundRequests--
      manualSaving.value = foregroundRequests > 0
    }
  }

  async function deleteCurrent() {
    if (!editingNote.value?.path) return
    const path = editingNote.value.path
    const baseRevision = editingNote.value?.revision || ''
    try {
      await api.deleteNote(path, baseRevision)
      isDirty.value = false
      conflict.value = false
    } catch (error) {
      if (error?.response) throw error
      // Delete is an explicit user action, so its offline replay is authorized.
      await enqueue(makeDeleteEntry({ editingNote }))
    }
  }

  return {
    saveError,
    conflict,
    manualSaving,
    queuedSnapshot,
    isSafelyQueued,
    openDocument,
    saveNote,
    deleteCurrent,
  }
}
