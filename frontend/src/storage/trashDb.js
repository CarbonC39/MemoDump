import { openDB } from './localVaultDb'

const DEFAULTS = { autoEmptyEnabled: false, retentionDays: 30 }
const under = (path, folder) => path === folder || path.startsWith(`${folder}/`)
const parent = path => path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : ''
const name = path => path.split('/').at(-1)
const failure = (status, code) => ({ response: { status, data: { error: { code, message: code } } } })
const req = request => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result)
  request.onerror = () => reject(request.error)
})

async function transaction(fn) {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(['notes', 'folders', 'syncIndex', 'trash', 'preferences'], 'readwrite')
    const stores = Object.fromEntries(['notes', 'folders', 'syncIndex', 'trash', 'preferences'].map(key => [key, tx.objectStore(key)]))
    let result
    tx.oncomplete = () => resolve(result)
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error || new Error('trash transaction aborted'))
    Promise.resolve().then(() => fn(stores)).then(value => { result = value }).catch(error => {
      try { tx.abort() } catch (_) {}
      reject(error)
    })
  })
}

function validatePath(path) {
  if (!path || path.startsWith('/') || path.includes('\\') || path.split('/').some(p => !p || p === '.' || p === '..' || p === '.memodump' || p === '.images' || p === '.trash')) {
    throw failure(400, 'invalid_note_path')
  }
}

function summary(entry) {
  const note = entry.kind === 'note' ? entry.notes[0] : null
  return {
    id: entry.id, kind: entry.kind, originalPath: entry.originalPath,
    name: name(entry.originalPath).replace(/\.md$/, ''), deletedAt: entry.deletedAt,
    noteCount: entry.notes.length,
    ...(note ? { preview: Array.from(note.content || '').slice(0, 1000).join(''), tags: note.tags || [] } : {}),
  }
}

export function trashNote(path, baseRevision) {
  validatePath(path)
  return transaction(async ({ notes, trash }) => {
    const note = await req(notes.get(path))
    if (!note) throw failure(404, 'note_not_found')
    if (baseRevision && note.revision !== baseRevision) throw failure(409, 'local_revision_conflict')
    const entry = { id: crypto.randomUUID(), kind: 'note', originalPath: path, deletedAt: Date.now(), notes: [note], folders: [] }
    trash.put(entry)
    notes.delete(path)
    return { status: 'ok', trashId: entry.id }
  })
}

export function trashFolder(path) {
  validatePath(path)
  return transaction(async ({ notes, folders, trash }) => {
    const content = (await req(notes.getAll())).filter(n => under(n.path, path))
    const dirs = (await req(folders.getAll())).filter(f => under(f.path, path))
    if (!content.length && !dirs.length) throw failure(404, 'folder_not_found')
    const entry = { id: crypto.randomUUID(), kind: 'folder', originalPath: path, deletedAt: Date.now(), notes: content, folders: dirs }
    trash.put(entry)
    content.forEach(n => notes.delete(n.path))
    dirs.forEach(f => folders.delete(f.path))
    return { status: 'ok', trashId: entry.id }
  })
}

export function listTrash() {
  return transaction(async ({ trash }) => ({ items: (await req(trash.getAll())).sort((a, b) => b.deletedAt - a.deletedAt).map(summary) }))
}

export function readTrash(id) {
  return transaction(async ({ trash }) => {
    const entry = await req(trash.get(id))
    if (!entry) throw failure(404, 'trash_not_found')
    return { ...summary(entry), ...(entry.kind === 'note' ? { content: entry.notes[0].content, markdown: entry.notes[0].markdown } : {}) }
  })
}

export function restoreTrash(id) {
  return transaction(async ({ notes, folders, syncIndex, trash }) => {
    const entry = await req(trash.get(id))
    if (!entry) throw failure(404, 'trash_not_found')
    validatePath(entry.originalPath)
    const currentNotes = await req(notes.getAll())
    const currentFolders = await req(folders.getAll())
    const occupied = new Set([...currentNotes, ...currentFolders].map(x => x.path))
    const suffix = entry.kind === 'note' ? '.md' : ''
    const stem = suffix ? entry.originalPath.slice(0, -3) : entry.originalPath
    let target = entry.originalPath
    let index = 2
    while (occupied.has(target) || [...occupied].some(p => under(p, target))) target = `${stem} (restored ${index++})${suffix}`
    const rewrite = path => target + path.slice(entry.originalPath.length)
    const ancestors = path => {
      const pieces = path.split('/')
      for (let i = 1; i <= pieces.length; i++) {
        const dir = pieces.slice(0, i).join('/')
        if (currentNotes.some(n => n.path === dir)) throw failure(409, 'note_name_conflict')
        folders.put({ path: dir })
      }
    }
    if (entry.kind === 'folder') ancestors(target)
    else if (parent(target)) ancestors(parent(target))
    for (const folder of entry.folders) ancestors(rewrite(folder.path))
    const indexEntries = await req(syncIndex.getAll())
    for (const note of entry.notes) {
      const restored = { ...note, path: rewrite(note.path), modTime: Date.now() }
      delete restored.syncId
      // An explicit restore is a new live note, separate from its old tombstone.
      for (const record of indexEntries) if (record.path === restored.path) syncIndex.delete(record.syncId)
      notes.put(restored)
    }
    trash.delete(id)
    return { path: target, kind: entry.kind }
  })
}

export function deleteTrash(id) {
  return transaction(async ({ trash }) => { trash.delete(id); return { status: 'ok' } })
}
export function emptyTrash() {
  return transaction(async ({ trash }) => { trash.clear(); return { status: 'ok' } })
}
export function getTrashSettings() {
  return transaction(async ({ preferences }) => ({ ...DEFAULTS, ...(await req(preferences.get('trash')))?.value }))
}
export function saveTrashSettings(settings) {
  const retentionDays = Number(settings.retentionDays)
  if (typeof settings.autoEmptyEnabled !== 'boolean' || !Number.isInteger(retentionDays) || retentionDays < 1 || retentionDays > 365) throw failure(400, 'invalid_trash_settings')
  return transaction(({ preferences }) => {
    const value = { autoEmptyEnabled: settings.autoEmptyEnabled, retentionDays }
    preferences.put({ key: 'trash', value })
    return value
  })
}
export function cleanupTrash() {
  return transaction(async ({ preferences, trash }) => {
    const settings = (await req(preferences.get('trash')))?.value || DEFAULTS
    let removed = 0
    if (settings.autoEmptyEnabled) {
      const cutoff = Date.now() - settings.retentionDays * 86400000
      for (const entry of await req(trash.getAll())) if (entry.deletedAt <= cutoff) {
        trash.delete(entry.id)
        removed++
      }
    }
    return { removed }
  })
}
