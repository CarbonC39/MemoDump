import 'fake-indexeddb/auto'
import { describe, it, expect, beforeEach } from 'vitest'
import { buildEntry, buildDeleteEntry, outboxPut, outboxDelete, outboxMarkConflict, outboxAcknowledge, outboxAll, outboxClear } from './outbox'

beforeEach(async () => {
  await outboxClear()
})

describe('outbox revision contract (Phase 0)', () => {
  it('captures baseRevision in a queued update', () => {
    const entry = buildEntry({
      editingNote: { value: { path: 'a.md', revision: 'r1', name: 'a', clientId: null } },
      editContent: { value: 'body' },
      editName: { value: 'a' },
      editTags: { value: [] },
      editFolder: { value: '' },
    })
    expect(entry.baseRevision).toBe('r1')
    expect(entry.op).toBe('update')
  })

  it('captures baseRevision in a queued delete', () => {
    const entry = buildDeleteEntry({ editingNote: { value: { path: 'a.md', revision: 'r1', name: 'a' } } })
    expect(entry.baseRevision).toBe('r1')
    expect(entry.op).toBe('delete')
  })

  it('coalesces consecutive offline edits keeping the earliest baseRevision and latest content', async () => {
    await outboxPut({ key: 'a.md', path: 'a.md', baseRevision: 'r0', content: 'v1', op: 'update', ts: 1 })
    await outboxPut({ key: 'a.md', path: 'a.md', baseRevision: 'r0', content: 'v2', op: 'update', ts: 2 })
    const all = await outboxAll()
    expect(all).toHaveLength(1)
    expect(all[0].content).toBe('v2')
    expect(all[0].baseRevision).toBe('r0')
  })

  it('a delete supersedes earlier edits for the same key', async () => {
    await outboxPut({ key: 'a.md', path: 'a.md', baseRevision: 'r0', content: 'v1', op: 'update', ts: 1 })
    await outboxPut(buildDeleteEntry({ editingNote: { value: { path: 'a.md', revision: 'r0', name: 'a' } } }))
    const all = await outboxAll()
    expect(all).toHaveLength(1)
    expect(all[0].op).toBe('delete')
  })

  it('keeps the conflict flag through coalescing', async () => {
    await outboxPut({ key: 'a.md', path: 'a.md', baseRevision: 'r0', content: 'v1', op: 'update', conflict: true, ts: 1 })
    await outboxPut({ key: 'a.md', path: 'a.md', baseRevision: 'r0', content: 'v2', op: 'update', ts: 2 })
    const [entry] = await outboxAll()
    expect(entry.conflict).toBe(true)
  })

  it('assigns a new entryId when a pending payload is replaced', async () => {
    await outboxPut({ key: 'a.md', content: 'one', op: 'update', ts: 1 })
    const [first] = await outboxAll()
    await outboxPut({ key: 'a.md', content: 'two', op: 'update', ts: 2 })
    const [latest] = await outboxAll()
    expect(latest.entryId).toBeTruthy()
    expect(latest.entryId).not.toBe(first.entryId)
  })

  it('conditionally deletes only the outbox generation that was acknowledged', async () => {
    await outboxPut({ key: 'a.md', content: 'old', op: 'update', ts: 1 })
    const [old] = await outboxAll()
    await outboxPut({ key: 'a.md', content: 'new', op: 'update', ts: 2 })
    expect(await outboxDelete('a.md', old.entryId)).toBe(false)
    expect((await outboxAll())[0].content).toBe('new')
  })

  it('marks conflict only on the expected entry generation without replacing its payload', async () => {
    await outboxPut({ key: 'a.md', content: 'current', op: 'update', ts: 1 })
    const [entry] = await outboxAll()
    expect(await outboxMarkConflict('a.md', 'stale-id')).toBe(false)
    expect(await outboxMarkConflict('a.md', entry.entryId)).toBe(true)
    const [marked] = await outboxAll()
    expect(marked.content).toBe('current')
    expect(marked.conflict).toBe(true)
  })

  it('rebases a newer queued payload after the older payload succeeds', async () => {
    await outboxPut({ key: 'a.md', path: 'a.md', clientId: 'doc-a', content: 'older', name: 'a', tags: [], folder: '', baseRevision: 'r1', op: 'update', ts: 1 })
    const [older] = await outboxAll()
    await outboxPut({ key: 'a.md', path: 'a.md', clientId: 'doc-a', content: 'newer', name: 'a', tags: [], folder: '', baseRevision: 'r1', op: 'update', ts: 2 })
    const [newer] = await outboxAll()
    await outboxAcknowledge('a.md', older.entryId, { path: 'a.md', name: 'a', revision: 'r2' }, { record: { path: 'a.md', clientId: 'doc-a' }, content: 'older', name: 'a', tags: [], folder: '' })
    const [rebased] = await outboxAll()
    expect(rebased.content).toBe('newer')
    expect(rebased.baseRevision).toBe('r2')
    expect(rebased.entryId).not.toBe(newer.entryId)
  })

  it('does not rebase a newer entry when the acknowledged document identity differs', async () => {
    await outboxPut({ key: 'a.md', path: 'a.md', clientId: 'other-doc', content: 'other', name: 'a', tags: [], folder: '', baseRevision: 'r1', op: 'update', ts: 2 })
    const [entry] = await outboxAll()
    await outboxAcknowledge('a.md', 'older-entry-id', { path: 'a.md', name: 'a', revision: 'r2' }, { record: { path: 'different.md' }, content: 'older', name: 'a', tags: [], folder: '' })
    const [preserved] = await outboxAll()
    expect(preserved.baseRevision).toBe('r1')
    expect(preserved.conflict).toBe(true)
    expect(preserved.entryId).toBe(entry.entryId)
  })

  it('does not silently rebase independent writers merely because their paths match', async () => {
    await outboxPut({ key: 'a.md', path: 'a.md', clientId: 'tab-b', content: 'from b', baseRevision: 'r1', op: 'update', ts: 2 })
    await outboxAcknowledge('a.md', 'old-a', { path: 'a.md', revision: 'r2' }, {
      record: { path: 'a.md', clientId: 'tab-a' }, content: 'from a', name: '', tags: [], folder: '',
    })
    const [preserved] = await outboxAll()
    expect(preserved.content).toBe('from b')
    expect(preserved.baseRevision).toBe('r1')
    expect(preserved.conflict).toBe(true)
  })

  it('moves a newer queued create to the created path and rebases it as an update', async () => {
    const key = 'new::client-a'
    await outboxPut({ key, path: '', clientId: 'client-a', content: 'first', name: 'draft', tags: [], folder: '', op: 'create', ts: 1 })
    const [older] = await outboxAll()
    await outboxPut({ key, path: '', clientId: 'client-a', content: 'latest', name: 'draft', tags: [], folder: '', op: 'create', ts: 2 })
    await outboxAcknowledge(key, older.entryId, { path: 'draft.md', name: 'draft', revision: 'r1' }, {
      record: { clientId: 'client-a' }, content: 'first', name: 'draft', tags: [], folder: '',
    })
    const [rebased] = await outboxAll()
    expect(rebased).toMatchObject({ key: 'draft.md', path: 'draft.md', op: 'update', content: 'latest', baseRevision: 'r1' })
  })

  it('rejects when IndexedDB aborts the put transaction', async () => {
    await expect(outboxPut({ key: undefined, content: 'bad', op: 'update' })).rejects.toBeTruthy()
  })
})

describe('outbox conflict derivation (restart-safe)', () => {
  it('derives outboxHasConflict from persisted conflicted entries', async () => {
    const { outboxHasConflict } = await import('./outbox')
    expect(outboxHasConflict.value).toBe(false)
    await outboxPut({ key: 'a.md', path: 'a.md', baseRevision: 'r0', content: 'v1', op: 'update', conflict: true, ts: 1 })
    await new Promise(r => setTimeout(r, 0))
    expect(outboxHasConflict.value).toBe(true)
    await outboxDelete('a.md')
    await new Promise(r => setTimeout(r, 0))
    expect(outboxHasConflict.value).toBe(false)
  })
})
