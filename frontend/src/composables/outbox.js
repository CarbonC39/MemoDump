// frontend/src/composables/outbox.js
// IndexedDB-backed outbox for offline note writes. When a save can't reach the
// server (network down / server unreachable), the intended write is enqueued
// here and replayed once connectivity returns. One note == one coalesced entry
// keyed by its path (existing note) or a client id (new note).
import { ref } from 'vue'

const DB_NAME = 'memodump-outbox'
const STORE = 'outbox'
const DB_VERSION = 1

// Reactive count of pending entries — drives the 'offline' save-status.
export const outboxCount = ref(0)

// Whether any queued entry is marked conflicted. Derived from the persisted
// entries so the conflict state survives a page restart (unlike a transient
// per-editor flag).
export const outboxHasConflict = ref(false)

let _dbPromise = null
function openDB() {
  if (_dbPromise) return _dbPromise
  _dbPromise = new Promise((resolve, reject) => {
    const idb = globalThis.indexedDB
    if (!idb) { reject(new Error('indexeddb unavailable')); return }
    const req = idb.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'key' })
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
  return _dbPromise
}

function store(mode) {
  return openDB().then(db => db.transaction(STORE, mode).objectStore(STORE))
}

function newEntryId() {
  try { if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID() } catch (_) {}
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
}

function asPromise(request, after) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => {
      const done = () => resolve(request.result)
      if (after) { const p = after(); if (p && typeof p.then === 'function') p.then(done); else done() }
      else done()
    }
    request.onerror = () => reject(request.error)
  })
}

export async function outboxPut(entry) {
  const db = await openDB()
  let written
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    const s = tx.objectStore(STORE)
    const request = s.get(entry.key)
    request.onsuccess = () => {
      const existing = request.result
      let merged = { ...entry, entryId: newEntryId() }
      if (existing) {
        // Coalescing: consecutive offline edits to the same note keep the earliest
        // baseRevision and the latest payload. A delete supersedes earlier writes.
        merged = {
          ...merged,
          baseRevision: existing.baseRevision || entry.baseRevision,
          clientId: existing.clientId || entry.clientId,
          originalName: existing.originalName ?? entry.originalName,
          op: existing.op === 'delete' || entry.op === 'delete'
            ? 'delete'
            : (existing.op === 'create' ? 'create' : (entry.op || 'update')),
          conflict: Boolean(existing.conflict || entry.conflict),
        }
      }
      written = merged
      s.put(merged)
    }
    request.onerror = () => { try { tx.abort() } catch (_) {} }
    tx.oncomplete = resolve
    tx.onerror = () => reject(tx.error || request.error)
    tx.onabort = () => reject(tx.error || request.error || new Error('outbox transaction aborted'))
  })
  await refreshCount()
  return written
}

export async function outboxDelete(key, expectedEntryId = null) {
  const db = await openDB()
  let deleted = false
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    const s = tx.objectStore(STORE)
    if (expectedEntryId == null) {
      const request = s.delete(key)
      request.onsuccess = () => { deleted = true }
    } else {
      const request = s.get(key)
      request.onsuccess = () => {
        if (request.result && (request.result.entryId || '') === expectedEntryId) {
          s.delete(key)
          deleted = true
        }
      }
      request.onerror = () => { try { tx.abort() } catch (_) {} }
    }
    tx.oncomplete = resolve
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error || new Error('outbox transaction aborted'))
  })
  await refreshCount()
  return deleted
}

export async function outboxMarkConflict(key, expectedEntryId = '') {
  const db = await openDB()
  let marked = false
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    const s = tx.objectStore(STORE)
    const request = s.get(key)
    request.onsuccess = () => {
      const entry = request.result
      if (entry && (entry.entryId || '') === expectedEntryId) {
        s.put({ ...entry, conflict: true })
        marked = true
      }
    }
    request.onerror = () => { try { tx.abort() } catch (_) {} }
    tx.oncomplete = resolve
    tx.onerror = () => reject(tx.error || request.error)
    tx.onabort = () => reject(tx.error || request.error || new Error('outbox transaction aborted'))
  })
  await refreshCount()
  return marked
}

// A successful write removes the exact payload it saved. If a newer queued
// payload won the race, keep it and advance its CAS baseline to the result.
export async function outboxAcknowledge(key, savedEntryId, resultNode, savedSnapshot) {
  const db = await openDB()
  let acknowledged = false
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    const s = tx.objectStore(STORE)
    const request = s.get(key)
    request.onsuccess = () => {
      const current = request.result
      if (!current) return
      const samePayload = !savedSnapshot || (
        current.content === savedSnapshot.content && current.name === savedSnapshot.name &&
        current.folder === savedSnapshot.folder && JSON.stringify(current.tags || []) === JSON.stringify(savedSnapshot.tags || [])
      )
      const hasExpectedEntryId = savedEntryId !== null && savedEntryId !== undefined
      if ((hasExpectedEntryId && (current.entryId || '') === savedEntryId) || (samePayload && !hasExpectedEntryId)) {
        s.delete(key)
        acknowledged = true
      } else if (hasExpectedEntryId && current.op !== 'delete' && resultNode?.revision) {
        const savedRecord = savedSnapshot?.record || {}
        // A matching path alone cannot prove this newer payload descended
        // from our write: another tab can edit the same file independently.
        const sameDocument = Boolean(savedRecord.clientId && current.clientId === savedRecord.clientId &&
          (!savedRecord.path || current.path === savedRecord.path))
        if (!sameDocument) {
          s.put({ ...current, conflict: true })
          return
        }
        const nextKey = resultNode.path || key
        const next = {
          ...current,
          key: nextKey,
          path: resultNode.path || current.path,
          originalName: resultNode.name || current.originalName,
          op: resultNode.path ? 'update' : current.op,
          baseRevision: resultNode.revision,
          entryId: newEntryId(),
        }
        if (nextKey === key) s.put(next)
        else {
          const collision = s.get(nextKey)
          collision.onsuccess = () => {
            if (collision.result) {
              s.put({ ...current, conflict: true })
              return
            }
            s.delete(key)
            s.put(next)
          }
          collision.onerror = () => { try { tx.abort() } catch (_) {} }
        }
      }
    }
    request.onerror = () => { try { tx.abort() } catch (_) {} }
    tx.oncomplete = resolve
    tx.onerror = () => reject(tx.error || request.error)
    tx.onabort = () => reject(tx.error || request.error || new Error('outbox transaction aborted'))
  })
  await refreshCount()
  return acknowledged
}

export async function outboxAll() {
  const s = await store('readonly')
  const all = await asPromise(s.getAll())
  return all.slice().sort((a, b) => a.ts - b.ts)
}

export async function outboxClear() {
  const db = await openDB()
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite')
    tx.objectStore(STORE).clear()
    tx.oncomplete = resolve
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error || new Error('outbox transaction aborted'))
  })
  await refreshCount()
}

async function refreshCount() {
  try {
    const s = await store('readonly')
    outboxCount.value = await asPromise(s.count())
  } catch (_) { /* best-effort */ }
  await refreshConflict()
}

async function refreshConflict() {
  try {
    const all = await outboxAll()
    outboxHasConflict.value = all.some(e => e.conflict)
  } catch (_) { /* keep the last known state */ }
}

// Build a coalesced outbox entry from the live editor refs. baseRevision is
// the local CAS baseline the offline edit diverges from; replay sends it so an
// offline change never bypasses optimistic concurrency.
export function buildEntry({ editingNote, editContent, editName, editTags, editFolder }) {
  const n = editingNote.value || {}
  const clientId = n.clientId || null
  return {
    key: n.path || ('new::' + clientId),
    entryId: newEntryId(),
    clientId,
    path: n.path || '',
    originalName: n.name || '',
    content: editContent.value,
    name: editName.value,
    tags: [...(editTags.value || [])],
    folder: editFolder.value,
    op: n.path ? 'update' : 'create',
    baseRevision: n.revision || '',
    ts: Date.now(),
  }
}

// Build an outbox entry for an offline delete, carrying the CAS baseline so a
// stale delete (the note changed since it was read) is rejected on replay.
export function buildDeleteEntry({ editingNote }) {
  const n = editingNote.value || {}
  return {
    key: n.path,
    entryId: newEntryId(),
    clientId: n.clientId || null,
    path: n.path || '',
    originalName: n.name || '',
    content: n.content || '',
    name: n.name || '',
    tags: [...(n.tags || [])],
    folder: '',
    op: 'delete',
    baseRevision: n.revision || '',
    ts: Date.now(),
  }
}

refreshCount().catch(() => {})
