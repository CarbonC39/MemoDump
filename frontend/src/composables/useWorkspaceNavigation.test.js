import { describe, expect, it, vi } from 'vitest'
import { reactive, ref } from 'vue'
import { createMemoryHistory, createRouter } from 'vue-router'
import { useNoteEditor } from './useNoteEditor'
import { useWorkspaceNavigation } from './useWorkspaceNavigation'

function setup({ query = {}, confirmDiscard = vi.fn(() => true), flushBeforeLeave, getDefaultHome } = {}) {
  const editor = useNoteEditor()
  const deleteCurrent = vi.fn().mockResolvedValue(undefined)
  const loadAll = vi.fn().mockResolvedValue(undefined)
  const showConfirm = vi.fn().mockResolvedValue(true)
  const browser = {
    currentFolder: ref(''),
    displayNotes: ref([]),
    allNotes: ref([]),
    loadFolderPage: vi.fn().mockResolvedValue(undefined),
  }
  const searchOpen = ref(false)
  const mobileSidebar = ref(false)
  const refreshSearch = vi.fn()
  const router = { replace: vi.fn() }
  const navigation = useWorkspaceNavigation({
    router,
    route: { query },
    editor,
    browser,
    searchOpen, refreshSearch, getDefaultHome,
    showSettings: ref(false),
    mobileSidebar,
    openSections: reactive({ storage: false }),
    openDocument: vi.fn().mockImplementation(async note => {
      editor.loadDocument({ path: note.path, name: 'note', tags: [], content: '' })
    }),
    deleteCurrent,
    loadAll,
    readOutbox: vi.fn().mockResolvedValue([]),
    replayAll: vi.fn(),
    showDraftRestoredBanner: ref(false),
    showConfirm,
    t: key => key,
    confirmDiscard,
    flushBeforeLeave,
    notify: vi.fn(),
  })
  return { searchOpen, mobileSidebar, refreshSearch, navigation, editor, browser, router, deleteCurrent, loadAll, showConfirm }
}

describe('useWorkspaceNavigation', () => {
  it.each(['all', 'new'])('restores the %s default home for an empty URL', async home => {
    const { navigation, editor } = setup({ getDefaultHome: () => home })
    await navigation.restoreFromUrl()
    expect(editor.editingNote.value?.path ?? null).toBe(home === 'new' ? '' : null)
  })

  it.each(['《中文》中文#1', '100%完成', 'C++ & Go #2'])('roundtrips the note query for %s', async title => {
    const path = '中文#目录/' + title + '.md'
    const { navigation, router } = setup()
    await navigation.openNote({ path })

    const queryRouter = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/', component: {} }],
    })
    const target = queryRouter.resolve({ path: '/', ...router.replace.mock.lastCall[0] })
    expect(target.fullPath).toMatch(/^\/\?note=/)
    const { query, hash } = queryRouter.resolve(target.fullPath)
    expect(hash).toBe('')
    const restored = setup({ query })
    await restored.navigation.restoreFromUrl()
    expect(restored.editor.editingNote.value.path).toBe(path)
  })

  it('refreshes search after leaving the editor', async () => {
    const { navigation, searchOpen, refreshSearch } = setup()
    await navigation.openSearchPanel()
    await navigation.openNote({ path: 'a.md' })
    expect(searchOpen.value).toBe(false)
    await navigation.goBack()
    expect(searchOpen.value).toBe(true)
    expect(refreshSearch).toHaveBeenCalledOnce()
  })

  it.each(['newNote', 'openSearchPanel', 'goBack', 'handleAllClick'])('flushes before leaving through %s', async action => {
    let finish
    const flushBeforeLeave = vi.fn(() => new Promise(resolve => { finish = resolve }))
    const confirmDiscard = vi.fn(() => false)
    const { navigation, editor } = setup({ flushBeforeLeave, confirmDiscard })
    editor.loadDocument({ path: 'a.md', name: 'a', content: 'old', revision: 'r1' })
    editor.onEditorReady('old')
    editor.onEditorUpdate('changed')
    const document = editor.editingNote.value
    const leaving = navigation[action]()
    expect(flushBeforeLeave).toHaveBeenCalledOnce()
    expect(editor.editingNote.value).toBe(document)
    finish(true)
    await leaving
    expect(editor.editingNote.value).not.toBe(document)
    expect(confirmDiscard).not.toHaveBeenCalled()
  })

  it('keeps the editor when neither a save nor durable queue nor discard succeeds', async () => {
    const flushBeforeLeave = vi.fn(async () => false)
    const { navigation, editor } = setup({ flushBeforeLeave, confirmDiscard: vi.fn(() => false) })
    editor.loadDocument({ path: 'a.md', name: 'a', content: 'old', revision: 'r1' })
    editor.onEditorReady('old')
    editor.onEditorUpdate('changed')
    await navigation.openNote({ path: 'b.md' })
    expect(editor.editingNote.value.path).toBe('a.md')
    expect(editor.editContent.value).toBe('changed')
  })

  it('deletes the current note without a confirmation prompt', async () => {
    const { navigation, editor, deleteCurrent, loadAll, showConfirm } = setup()
    editor.loadDocument({ path: 'a.md', name: 'a', content: '' })
    await navigation.deleteCurrentNote()
    expect(deleteCurrent).toHaveBeenCalledOnce()
    expect(loadAll).toHaveBeenCalledOnce()
    expect(showConfirm).not.toHaveBeenCalled()
  })

  it('cancels navigation when dirty changes are rejected', async () => {
    const confirmDiscard = vi.fn(() => false)
    const { navigation, editor, browser } = setup({ confirmDiscard })
    editor.createDocument('')
    editor.onEditorReady('')
    editor.onEditorUpdate('dirty')

    await navigation.selectFolder('work')

    expect(confirmDiscard).toHaveBeenCalled()
    expect(browser.loadFolderPage).not.toHaveBeenCalled()
    expect(editor.editingNote.value).not.toBeNull()
  })

  it('restores a folder route through the browser boundary', async () => {
    const { navigation, browser, router } = setup({ query: { folder: 'work' } })

    await navigation.restoreFromUrl()

    expect(browser.loadFolderPage).toHaveBeenCalledWith('work')
    expect(router.replace).not.toHaveBeenCalled()
  })

  it('encodes the active opaque note path without parsing it', async () => {
    const { navigation, editor, router } = setup()
    editor.loadDocument({ path: 'folder/note.md', name: 'note', tags: [], content: '' })

    navigation.updateUrl()

    expect(router.replace).toHaveBeenCalledWith({ query: { note: 'folder/note.md' } })
  })

  it('marks the editor ready before the background note list finishes', async () => {
    let finishList
    const listLoad = new Promise(resolve => { finishList = resolve })
    const onReady = vi.fn()

    const editor = useNoteEditor()
    const instance = useWorkspaceNavigation({
      router: { replace: vi.fn() },
      route: { query: {} },
      editor,
      browser: {
        currentFolder: ref(''),
        displayNotes: ref([]),
        allNotes: ref([]),
        loadFolderPage: vi.fn(),
      },
      searchOpen: ref(false),
      showSettings: ref(false),
      mobileSidebar: ref(false),
      openSections: reactive({ storage: false }),
      openDocument: vi.fn(),
      deleteCurrent: vi.fn(),
      loadAll: vi.fn(() => listLoad),
      readOutbox: vi.fn().mockResolvedValue([]),
      replayAll: vi.fn(),
      showDraftRestoredBanner: ref(false),
      t: key => key,
    })

    const initialization = instance.initialize({ onReady })
    await vi.waitFor(() => expect(onReady).toHaveBeenCalledOnce())
    finishList()
    await initialization
  })

  it('closes mobile sidebar when navigating to search or all notes', async () => {
    const { navigation, mobileSidebar } = setup()
    mobileSidebar.value = true
    await navigation.openSearchPanel()
    expect(mobileSidebar.value).toBe(false)

    mobileSidebar.value = true
    await navigation.handleAllClick()
    expect(mobileSidebar.value).toBe(false)
  })
})
