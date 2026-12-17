// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h, nextTick, ref } from 'vue'

vi.mock('./outbox.js', async () => {
  const { ref } = await import('vue')
  return {
    outboxCount: ref(0), outboxHasConflict: ref(false),
    outboxAll: vi.fn(async () => []), outboxDelete: vi.fn(), outboxMarkConflict: vi.fn(async () => true),
  }
})

import { useAutosave } from './useAutosave'
import { outboxAll, outboxDelete, outboxMarkConflict } from './outbox.js'

let app
function setup({ path = 'a.md', enabled = true } = {}) {
  const state = {
    editingNote: ref({ path }), isDirty: ref(false),
    editContent: ref('original'), editName: ref('a'), editTags: ref([]), editFolder: ref(''),
    enabled: ref(enabled), composing: ref(false), active: ref(true), conflict: ref(false),
    saveNote: vi.fn(async () => { state.isDirty.value = false }),
    reload: vi.fn(), ping: vi.fn(), isSafelyQueued: vi.fn(() => false),
  }
  let autosave
  app = createApp(defineComponent({
    setup() { autosave = useAutosave(state); return () => h('div') },
  }))
  app.mount(document.createElement('div'))
  async function edit(content) {
    state.editContent.value = content
    state.isDirty.value = true
    await nextTick()
  }
  return { state, autosave, edit }
}

beforeEach(() => {
  vi.useFakeTimers()
  outboxAll.mockResolvedValue([])
  outboxMarkConflict.mockResolvedValue(true)
})
afterEach(() => { app?.unmount(); vi.useRealTimers(); vi.clearAllMocks() })

describe('quiet autosave', () => {
  it('saves an existing note only after two seconds without edits', async () => {
    const { state, edit } = setup()
    await edit('changed')
    await vi.advanceTimersByTimeAsync(1999)
    expect(state.saveNote).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(state.saveNote).toHaveBeenCalledExactlyOnceWith({ background: true })
  })

  it('never performs periodic saves while input continues', async () => {
    const { state, edit } = setup()
    for (let i = 0; i < 8; i++) {
      await edit(`edit ${i}`)
      await vi.advanceTimersByTimeAsync(1500)
    }
    expect(state.saveNote).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(500)
    expect(state.saveNote).toHaveBeenCalledOnce()
  })

  it('autosaves a non-empty new note after two seconds', async () => {
    const { state, edit } = setup({ path: '' })
    await edit('new')
    await vi.advanceTimersByTimeAsync(1999)
    expect(state.saveNote).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(state.saveNote).toHaveBeenCalledExactlyOnceWith({ background: true })
  })

  it('allows leaving a blank new note without saving', async () => {
    const { state, autosave, edit } = setup({ path: '' })
    state.editName.value = ' '
    await edit('  ')
    await vi.advanceTimersByTimeAsync(2000)
    expect(await autosave.flushBeforeLeave()).toBe(true)
    expect(state.saveNote).not.toHaveBeenCalled()
  })

  it('starts autosaving after the first manual create succeeds', async () => {
    const { state, edit } = setup({ path: '' })
    await edit('newer edit while first save is pending')
    state.editingNote.value.path = 'created.md'
    await nextTick()
    await vi.advanceTimersByTimeAsync(2000)
    expect(state.saveNote).toHaveBeenCalledOnce()
  })

  it('cancels the timer when disabled and leaves manual saving to its caller', async () => {
    const { state, autosave, edit } = setup()
    await edit('changed')
    state.enabled.value = false
    await nextTick()
    await vi.advanceTimersByTimeAsync(5000)
    expect(await autosave.flushBeforeLeave()).toBe(false)
    expect(state.saveNote).not.toHaveBeenCalled()
  })

  it('waits until composition ends before starting the delay', async () => {
    const { state, autosave, edit } = setup()
    state.composing.value = true
    await edit('正在输入')
    await vi.advanceTimersByTimeAsync(5000)
    expect(await autosave.flushBeforeLeave()).toBe(false)
    expect(state.saveNote).not.toHaveBeenCalled()
    state.composing.value = false
    await nextTick()
    await vi.advanceTimersByTimeAsync(2000)
    expect(state.saveNote).toHaveBeenCalledOnce()
  })

  it.each(['editName', 'editFolder', 'editTags'])('includes metadata changes: %s', async field => {
    const { state, edit } = setup()
    await edit('changed')
    await vi.advanceTimersByTimeAsync(1500)
    state[field].value = field === 'editTags' ? ['tag'] : 'new'
    await nextTick()
    await vi.advanceTimersByTimeAsync(1500)
    expect(state.saveNote).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(500)
    expect(state.saveNote).toHaveBeenCalledOnce()
  })

  it.each(['', 'a.md'])('flushes immediately before navigation for path %j', async path => {
    const { state, autosave, edit } = setup({ path })
    await edit('changed')
    expect(await autosave.flushBeforeLeave()).toBe(true)
    expect(state.saveNote).toHaveBeenCalledOnce()
    await vi.advanceTimersByTimeAsync(5000)
    expect(state.saveNote).toHaveBeenCalledOnce()
  })

  it('waits for a navigation save to finish', async () => {
    const { state, autosave, edit } = setup()
    let finish
    state.saveNote.mockImplementation(() => new Promise(resolve => { finish = () => {
      state.isDirty.value = false
      resolve()
    } }))
    await edit('changed')
    let left = false
    const leaving = autosave.flushBeforeLeave().then(result => { left = result })
    await nextTick()
    expect(left).toBe(false)
    finish()
    await leaving
    expect(left).toBe(true)
  })

  it('only allows offline departure after the latest snapshot is durably queued', async () => {
    const { state, autosave, edit } = setup()
    state.saveNote.mockResolvedValue(undefined)
    await edit('offline')
    expect(await autosave.flushBeforeLeave()).toBe(false)
    state.isSafelyQueued.mockReturnValue(true)
    expect(await autosave.flushBeforeLeave()).toBe(true)
    expect(state.isDirty.value).toBe(true)
  })

  it('flushes newer input made during an in-flight navigation save', async () => {
    const { state, autosave, edit } = setup()
    state.saveNote.mockImplementationOnce(async () => {
      state.editContent.value = 'newer during save'
    }).mockImplementationOnce(async () => { state.isDirty.value = false })
    await edit('first')
    expect(await autosave.flushBeforeLeave()).toBe(true)
    expect(state.saveNote).toHaveBeenCalledTimes(2)
  })

  it('does not loop automatic retries or replace a conflicting buffer', async () => {
    const { state, edit } = setup()
    state.saveNote.mockRejectedValue(new Error('offline'))
    await edit('changed')
    await vi.advanceTimersByTimeAsync(10000)
    expect(state.saveNote).toHaveBeenCalledOnce()
    state.conflict.value = true
    await edit('conflicting')
    await vi.advanceTimersByTimeAsync(5000)
    expect(state.saveNote).toHaveBeenCalledOnce()
  })

  it('cancels saves when the editor is hidden or unmounted', async () => {
    const { state, edit } = setup()
    await edit('changed')
    state.active.value = false
    await nextTick()
    await vi.advanceTimersByTimeAsync(5000)
    expect(state.saveNote).not.toHaveBeenCalled()
    state.active.value = true
    await nextTick()
    app.unmount()
    app = null
    await vi.advanceTimersByTimeAsync(5000)
    expect(state.saveNote).not.toHaveBeenCalled()
  })

  it('replays quietly and acknowledges only the exact queued generation', async () => {
    const { state, autosave } = setup()
    const entry = { key: 'a.md', path: 'a.md', op: 'update', baseRevision: 'r1', entryId: 'entry-1' }
    outboxAll.mockResolvedValue([entry])
    const replay = autosave.replayAll()
    await vi.advanceTimersByTimeAsync(100)
    await replay
    expect(state.saveNote).toHaveBeenCalledWith({ replay: entry, background: true })
    expect(outboxDelete).toHaveBeenCalledWith('a.md', 'entry-1')
  })

  it('preserves failed replay and marks conflict without overwriting a newer payload', async () => {
    const { state, autosave } = setup()
    const entry = { key: 'a.md', path: 'a.md', op: 'update', baseRevision: 'r1', entryId: 'entry-1' }
    outboxAll.mockResolvedValue([entry])
    state.saveNote.mockRejectedValue({ response: { status: 409 } })
    await autosave.replayAll()
    expect(outboxMarkConflict).toHaveBeenCalledWith('a.md', 'entry-1')
    expect(outboxDelete).not.toHaveBeenCalled()
    expect(state.conflict.value).toBe(true)
  })

  it('does not mark the current note conflicted when another queued note conflicts', async () => {
    const { state, autosave } = setup()
    outboxAll.mockResolvedValue([{ key: 'b.md', path: 'b.md', op: 'update', baseRevision: 'r1' }])
    state.saveNote.mockRejectedValue({ response: { status: 409 } })
    await autosave.replayAll()
    expect(state.conflict.value).toBe(false)
  })
})
