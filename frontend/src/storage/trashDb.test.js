import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import api from '../localApi'
import { _close, openDB } from './localVaultDb'

beforeEach(async () => {
  await _close()
  await new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase('memodump')
    request.onsuccess = resolve
    request.onerror = () => reject(request.error)
  })
})

describe('local trash', () => {
  it('deletes reversibly and preserves the complete Markdown and front matter', async () => {
    const form = new FormData()
    form.append('file', new File(['---\nauthor: Alice\ntags: [keep]\n---\nbody'], 'a.md', { type: 'text/markdown' }))
    const note = (await api.uploadNote(form)).data
    await api.deleteNote(note.path, note.revision)
    await expect(api.getNote(note.path)).rejects.toMatchObject({ response: { status: 404 } })
    const { items } = (await api.trashList()).data
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({ kind: 'note', originalPath: 'a.md' })
    expect(items[0]).toMatchObject({ preview: 'body', tags: ['keep'] })
    expect((await api.trashRead(items[0].id)).data.markdown).toContain('author: Alice')
    const restored = (await api.trashRestore(items[0].id)).data
    expect((await api.getNote(restored.path)).data.content).toBe('body')
    expect((await api.trashList()).data.items).toHaveLength(0)
  })

  it('truncates trash previews at 1000 Unicode characters', async () => {
    const body = '🙂界'.repeat(501)
    const note = (await api.createNote({ name: 'unicode', content: body, tags: ['sample'] })).data
    await api.deleteNote(note.path, note.revision)
    const [entry] = (await api.trashList()).data.items
    expect(entry.preview).toBe(Array.from(body).slice(0, 1000).join(''))
    expect(Array.from(entry.preview)).toHaveLength(1000)
    expect(entry.tags).toEqual(['sample'])
  })

  it('does not move a stale revision into trash', async () => {
    const note = (await api.createNote({ name: 'a', content: 'first' })).data
    await api.updateNote(note.path, { content: 'newer', baseRevision: note.revision })
    await expect(api.deleteNote(note.path, note.revision)).rejects.toMatchObject({ response: { status: 409 } })
    expect((await api.trashList()).data.items).toHaveLength(0)
    expect((await api.getNote(note.path)).data.content).toBe('newer')
  })

  it('restores to a separate name instead of overwriting another note', async () => {
    const original = (await api.createNote({ name: 'same', content: 'deleted' })).data
    await api.deleteNote(original.path, original.revision)
    await api.createNote({ name: 'same', content: 'keep me' })
    const [entry] = (await api.trashList()).data.items
    const restored = (await api.trashRestore(entry.id)).data
    expect(restored.path).not.toBe(original.path)
    expect((await api.getNote(original.path)).data.content).toBe('keep me')
    expect((await api.getNote(restored.path)).data.content).toBe('deleted')
  })

  it('restores a deleted folder including empty nested folders', async () => {
    await api.createFolder('work/empty')
    await api.createNote({ name: 'a', folder: 'work', content: 'inside' })
    await api.deleteFolder('work')
    expect((await api.listFolders()).data).toHaveLength(0)
    const [entry] = (await api.trashList()).data.items
    expect(entry).toMatchObject({ kind: 'folder', noteCount: 1 })
    expect(entry).not.toHaveProperty('preview')
    expect(entry).not.toHaveProperty('tags')
    await api.trashRestore(entry.id)
    expect((await api.getNote('work/a.md')).data.content).toBe('inside')
    expect((await api.listFolders()).data[0].children[0].path).toBe('work/empty')
  })

  it('defaults automatic cleanup off and removes only expired items when enabled', async () => {
    const first = (await api.createNote({ name: 'old', content: 'old' })).data
    const second = (await api.createNote({ name: 'recent', content: 'recent' })).data
    await api.deleteNote(first.path, first.revision)
    const [old] = (await api.trashList()).data.items
    const db = await openDB()
    await new Promise((resolve, reject) => {
      const tx = db.transaction('trash', 'readwrite')
      const store = tx.objectStore('trash')
      const read = store.get(old.id)
      read.onsuccess = () => store.put({ ...read.result, deletedAt: Date.now() - 60 * 86400000 })
      tx.oncomplete = resolve
      tx.onerror = () => reject(tx.error)
    })
    await api.deleteNote(second.path, second.revision)
    expect((await api.trashSettingsGet()).data.autoEmptyEnabled).toBe(false)
    expect((await api.trashCleanup()).data.removed).toBe(0)
    await api.trashSettingsSave({ autoEmptyEnabled: true, retentionDays: 30 })
    expect((await api.trashCleanup()).data.removed).toBe(1)
    expect((await api.trashList()).data.items[0].originalPath).toBe('recent.md')
  })

  it('keeps permanent removal scoped to the selected trash entry', async () => {
    const note = (await api.createNote({ name: 'a', content: 'body' })).data
    await api.deleteNote(note.path, note.revision)
    const [entry] = (await api.trashList()).data.items
    await api.trashDelete(entry.id)
    expect((await api.trashList()).data.items).toHaveLength(0)
    await expect(api.trashRead(entry.id)).rejects.toMatchObject({ response: { status: 404 } })
  })
})
