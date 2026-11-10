import 'fake-indexeddb/auto'
import { describe, expect, it, vi } from 'vitest'
import { useNoteEditor } from './useNoteEditor'
import { useNotePersistence } from './useNotePersistence'

describe('useNotePersistence', () => {
  it('keeps manual creates single-flight', async () => {
    let resolveCreate
    const api = {
      createNote: vi.fn(() => new Promise(resolve => { resolveCreate = resolve })),
    }
    const editor = useNoteEditor()
    editor.createDocument('')
    editor.onEditorReady('')
    editor.onEditorUpdate('body')
    const persistence = useNotePersistence({ api, editor, enqueue: vi.fn() })

    const first = persistence.saveNote()
    const second = persistence.saveNote()
    expect(api.createNote).toHaveBeenCalledTimes(1)

    resolveCreate({ data: { path: 'note.md', name: 'note', tags: [] } })
    await first
    await second
    expect(editor.editingNote.value.path).toBe('note.md')
  })

  it('preserves edits made while a save request is in flight', async () => {
    let resolveUpdate
    const api = {
      updateNote: vi.fn(() => new Promise(resolve => { resolveUpdate = resolve })),
    }
    const editor = useNoteEditor()
    editor.loadDocument({ path: 'a.md', name: 'a', tags: [], content: 'old', revision: 'r1' })
    editor.onEditorReady('old')
    editor.onEditorUpdate('saving')
    const persistence = useNotePersistence({ api, editor, enqueue: vi.fn() })

    const saving = persistence.saveNote()
    editor.onEditorUpdate('newer')
    resolveUpdate({ data: { path: 'a.md', name: 'a', tags: [], revision: 'r2' } })
    await saving

    expect(editor.editContent.value).toBe('newer')
    expect(editor.isDirty.value).toBe(true)
  })

  it('does not let a late response for A mutate the editor after navigating to B', async () => {
    let resolveUpdate
    const api = { updateNote: vi.fn(() => new Promise(resolve => { resolveUpdate = resolve })) }
    const editor = useNoteEditor()
    editor.loadDocument({ path: 'a.md', name: 'A', tags: [], content: 'a', revision: 'r1' })
    editor.onEditorReady('a')
    editor.onEditorUpdate('A saved payload')
    const persistence = useNotePersistence({ api, editor, enqueue: vi.fn() })

    const saving = persistence.saveNote()
    editor.loadDocument({ path: 'b.md', name: 'B', tags: [], content: 'B body', revision: 'r2' })
    resolveUpdate({ data: { path: 'a.md', name: 'A saved', tags: [], revision: 'r3' } })
    await saving

    expect(editor.editingNote.value).toMatchObject({ path: 'b.md', name: 'B', content: 'B body', revision: 'r2' })
    expect(editor.editName.value).toBe('B')
    expect(editor.isDirty.value).toBe(false)
  })

  it('serializes saves and flushes the latest edit after the in-flight save', async () => {
    let resolveFirst
    const api = {
      updateNote: vi.fn()
        .mockImplementationOnce(() => new Promise(resolve => { resolveFirst = resolve }))
        .mockResolvedValueOnce({ data: { path: 'a.md', name: 'a', tags: [], revision: 'r3' } }),
    }
    const editor = useNoteEditor()
    editor.loadDocument({ path: 'a.md', name: 'a', tags: [], content: 'old', revision: 'r1' })
    editor.onEditorReady('old')
    editor.onEditorUpdate('first')
    const persistence = useNotePersistence({ api, editor, enqueue: vi.fn() })

    const first = persistence.saveNote({ background: true })
    editor.onEditorUpdate('latest')
    const waiting = persistence.saveNote({ background: true })
    expect(api.updateNote).toHaveBeenCalledTimes(1)
    resolveFirst({ data: { path: 'a.md', name: 'a', tags: [], revision: 'r2' } })
    await Promise.all([first, waiting])

    expect(api.updateNote).toHaveBeenCalledTimes(2)
    expect(api.updateNote.mock.calls[1][1]).toMatchObject({ content: 'latest', baseRevision: 'r2' })
    expect(editor.isDirty.value).toBe(false)
    expect(editor.editingNote.value.content).toBe('latest')
    expect(editor.isDirty.value).toBe(false)
  })

  it('passes background options and waits for durable enqueue after a network failure', async () => {
    const api = { updateNote: vi.fn().mockRejectedValue(new Error('offline')) }
    const enqueue = vi.fn().mockResolvedValue(undefined)
    const editor = useNoteEditor()
    editor.loadDocument({ path: 'a.md', name: 'a', tags: [], content: 'old', revision: 'r1' })
    editor.onEditorReady('old')
    editor.onEditorUpdate('new')
    const persistence = useNotePersistence({ api, editor, enqueue, makeEntry: () => ({ key: 'a.md', entryId: 'e1' }) })

    await persistence.saveNote({ background: true })
    expect(api.updateNote).toHaveBeenCalledWith('a.md', expect.objectContaining({ content: 'new' }), { background: true })
    expect(enqueue).toHaveBeenCalledTimes(1)
    expect(persistence.isSafelyQueued()).toBe(true)
  })

  it('surfaces a failed durable enqueue instead of treating it as safely queued', async () => {
    const api = { updateNote: vi.fn().mockRejectedValue(new Error('offline')) }
    const editor = useNoteEditor()
    editor.loadDocument({ path: 'a.md', name: 'a', tags: [], content: 'old', revision: 'r1' })
    editor.onEditorReady('old')
    editor.onEditorUpdate('new')
    const persistence = useNotePersistence({ api, editor, enqueue: vi.fn().mockRejectedValue(new Error('IDB failed')) })

    await expect(persistence.saveNote({ background: true })).rejects.toThrow('IDB failed')
    expect(persistence.isSafelyQueued()).toBe(false)
  })

  it('queues a network failure without surfacing a server error', async () => {
    const enqueue = vi.fn().mockResolvedValue(undefined)
    const api = {
      updateNote: vi.fn().mockRejectedValue(new Error('offline')),
    }
    const editor = useNoteEditor()
    editor.loadDocument({ path: 'a.md', name: 'a', tags: [], content: 'old' })
    editor.onEditorReady('old')
    editor.onEditorUpdate('new')
    const persistence = useNotePersistence({
      api,
      editor,
      enqueue,
      makeEntry: () => ({ key: 'a.md' }),
    })

    await persistence.saveNote()
    expect(enqueue).toHaveBeenCalledWith({ key: 'a.md' })
    expect(persistence.saveError.value).toBeNull()
    expect(editor.isSaving.value).toBe(false)
  })

  it('does not rename timestamp notes while replaying an offline update', async () => {
    const api = {
      updateNote: vi.fn().mockResolvedValue({
        data: { path: '2026-07-29_120000.md', name: '2026-07-29_120000', tags: [] },
      }),
    }
    const editor = useNoteEditor()
    const persistence = useNotePersistence({ api, editor, enqueue: vi.fn() })

    await persistence.saveNote({
      replay: {
        path: '2026-07-29_120000.md',
        originalName: '2026-07-29_120000',
        name: '',
        content: 'offline edit',
        tags: [],
        folder: '',
        baseRevision: 'r1',
      },
    })

    expect(api.updateNote).toHaveBeenCalledWith(
      '2026-07-29_120000.md',
      { content: 'offline edit', tags: [], baseRevision: 'r1' },
    )
  })
})

describe('local revision contract (Phase 0)', () => {
  it('sends the loaded revision as baseRevision and adopts the returned one', async () => {
    const api = {
      updateNote: vi.fn().mockResolvedValue({ data: { path: 'a.md', name: 'a', tags: [], revision: 'r2' } }),
    }
    const editor = useNoteEditor()
    editor.loadDocument({ path: 'a.md', name: 'a', tags: [], content: 'old', revision: 'r1' })
    editor.onEditorReady('old')
    editor.onEditorUpdate('new')
    const persistence = useNotePersistence({ api, editor, enqueue: vi.fn() })
    await persistence.saveNote()
    expect(api.updateNote).toHaveBeenCalledWith('a.md', expect.objectContaining({ baseRevision: 'r1' }))
    expect(editor.editingNote.value.revision).toBe('r2')
  })

  it('flags a visible conflict on 409 and preserves the editor buffer', async () => {
    const api = {
      updateNote: vi.fn().mockRejectedValue({
        response: { status: 409, data: { error: { code: 'local_revision_conflict' } } },
      }),
    }
    const enqueue = vi.fn()
    const editor = useNoteEditor()
    editor.loadDocument({ path: 'a.md', name: 'a', tags: [], content: 'old', revision: 'r1' })
    editor.onEditorReady('old')
    editor.onEditorUpdate('mine')
    const persistence = useNotePersistence({ api, editor, enqueue })
    await persistence.saveNote()
    expect(persistence.conflict.value).toBe(true)
    expect(editor.editContent.value).toBe('mine')
    expect(enqueue).not.toHaveBeenCalled()
  })

  it('replays an offline update with its captured baseRevision', async () => {
    const api = {
      updateNote: vi.fn().mockResolvedValue({ data: { path: 'a.md', name: 'a', tags: [] } }),
    }
    const editor = useNoteEditor()
    const persistence = useNotePersistence({ api, editor, enqueue: vi.fn() })
    await persistence.saveNote({
      replay: {
        path: 'a.md', content: 'offline', tags: [], name: 'a', folder: '',
        baseRevision: 'r1', originalName: 'a',
      },
    })
    expect(api.updateNote).toHaveBeenCalledWith('a.md', expect.objectContaining({ baseRevision: 'r1' }))
  })

  it('queues an offline delete carrying its baseRevision', async () => {
    const api = { deleteNote: vi.fn().mockRejectedValue(new Error('offline')) }
    const enqueue = vi.fn().mockResolvedValue(undefined)
    const editor = useNoteEditor()
    editor.loadDocument({ path: 'a.md', name: 'a', tags: [], content: 'x', revision: 'r1' })
    const persistence = useNotePersistence({ api, editor, enqueue })
    await persistence.deleteCurrent()
    expect(enqueue).toHaveBeenCalledWith(expect.objectContaining({ op: 'delete', path: 'a.md', baseRevision: 'r1' }))
  })

  it('removes a queued entry after a successful live save', async () => {
    const api = {
      updateNote: vi.fn().mockResolvedValue({ data: { path: 'a.md', name: 'a', tags: [], revision: 'r2' } }),
    }
    const remove = vi.fn().mockResolvedValue(undefined)
    const editor = useNoteEditor()
    editor.loadDocument({ path: 'a.md', name: 'a', tags: [], content: 'old', revision: 'r1' })
    editor.onEditorReady('old')
    editor.onEditorUpdate('new')
    const persistence = useNotePersistence({ api, editor, enqueue: vi.fn(), remove })
    await persistence.saveNote()
    expect(remove).toHaveBeenCalledWith('a.md')
  })
})

describe('review-fix behaviors', () => {
  it('treats a replay without a baseline as a conflict and never calls update', async () => {
    const api = { updateNote: vi.fn() }
    const editor = useNoteEditor()
    const persistence = useNotePersistence({ api, editor, enqueue: vi.fn() })
    await expect(persistence.saveNote({
      replay: { path: 'a.md', content: 'x', tags: [], name: 'a', folder: '', baseRevision: '', originalName: 'a' },
    })).rejects.toMatchObject({ response: { status: 409 } })
    expect(api.updateNote).not.toHaveBeenCalled()
  })

  it('sends destination in one update instead of a separate move', async () => {
    const api = {
      updateNote: vi.fn().mockResolvedValue({ data: { path: 'proj/a.md', name: 'a', tags: [], revision: 'r2' } }),
    }
    const editor = useNoteEditor()
    editor.loadDocument({ path: 'a.md', name: 'a', tags: [], content: 'old', revision: 'r1' })
    editor.onEditorReady('old')
    editor.onEditorUpdate('new')
    editor.editFolder.value = 'proj'
    const persistence = useNotePersistence({ api, editor, enqueue: vi.fn() })
    await persistence.saveNote()
    expect(api.updateNote).toHaveBeenCalledWith('a.md', expect.objectContaining({ destination: 'proj' }))
  })

  it('removes the outbox entry keyed by the source path after a rename', async () => {
    const api = {
      updateNote: vi.fn().mockResolvedValue({ data: { path: 'b.md', name: 'b', tags: [], revision: 'r2' } }),
    }
    const remove = vi.fn().mockResolvedValue(undefined)
    const editor = useNoteEditor()
    editor.loadDocument({ path: 'a.md', name: 'a', tags: [], content: 'old', revision: 'r1' })
    editor.onEditorReady('old')
    editor.onEditorUpdate('new')
    editor.editName.value = 'b'
    const persistence = useNotePersistence({ api, editor, enqueue: vi.fn(), remove })
    await persistence.saveNote()
    expect(remove).toHaveBeenCalledWith('a.md')
  })
})
