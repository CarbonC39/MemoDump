import { beforeEach, describe, expect, it, vi } from 'vitest'

const { client, router, handlers } = vi.hoisted(() => {
  const handlers = {}
  return {
    handlers,
    client: {
      interceptors: { response: { use: vi.fn((success, failure) => { handlers.failure = failure }) } },
      put: vi.fn(), post: vi.fn(), get: vi.fn(), delete: vi.fn(),
    },
    router: { currentRoute: { value: { name: 'Main', fullPath: '/?note=a.md' } }, replace: vi.fn() },
  }
})
vi.mock('axios', () => ({ default: { create: () => client } }))
vi.mock('./router', () => ({ default: router }))
vi.mock('./localApi', () => ({ default: {} }))
import api from './api'

beforeEach(() => { vi.clearAllMocks() })

describe('background note requests', () => {
  it('keeps the reconnect probe quiet as well as the save request', async () => {
    client.get.mockResolvedValue({ data: {} })
    await api.ping({ background: true })
    expect(client.get).toHaveBeenCalledWith('/ping', { background: true })
  })
  it('forwards the background flag to the HTTP client', async () => {
    client.put.mockResolvedValue({ data: { id: 'a.md', revision: 'r2' } })
    const response = await api.updateNote('a.md', { content: 'new', baseRevision: 'r1' }, { background: true })
    expect(client.put).toHaveBeenCalledWith('/v2/notes/a.md', { content: 'new', baseRevision: 'r1' }, { background: true })
    expect(response.data.path).toBe('a.md')
  })

  it('does not navigate away when a background save needs authentication', async () => {
    const error = { response: { status: 401 }, config: { background: true } }
    await expect(handlers.failure(error)).rejects.toBe(error)
    expect(router.replace).not.toHaveBeenCalled()
  })

  it('keeps authentication redirects for explicit requests', async () => {
    const error = { response: { status: 401 }, config: {} }
    await expect(handlers.failure(error)).rejects.toBe(error)
    expect(router.replace).toHaveBeenCalledWith({ name: 'Login', query: { redirect: '/?note=a.md' } })
  })
})

describe.each([
  ['《中文》中文#1.md', '%E3%80%8A%E4%B8%AD%E6%96%87%E3%80%8B%E4%B8%AD%E6%96%87%231.md'],
  ['目录#1/100%完成 & 测试+1.md', '%E7%9B%AE%E5%BD%95%231/100%25%E5%AE%8C%E6%88%90%20%26%20%E6%B5%8B%E8%AF%95%2B1.md'],
  ['folder/note;semi=colon.md', 'folder/note%3Bsemi%3Dcolon.md'],
])('special-character paths (%s)', (path, encoded) => {
  beforeEach(() => {
    const response = { data: { id: path, revision: 'current' } }
    for (const method of ['get', 'put', 'post', 'delete']) {
      client[method].mockResolvedValue(response)
    }
  })

  it.each([
    ['getNote', [], 'get', '/v2/notes/'],
    ['updateNote', [{ content: 'updated', baseRevision: 'current' }], 'put', '/v2/notes/'],
    ['deleteNote', ['current'], 'delete', '/v2/notes/'],
    ['moveNote', ['destination'], 'put', '/v2/move/'],
    ['duplicateNote', [], 'post', '/v2/duplicate/'],
    ['renameFolder', ['renamed'], 'put', '/folders/'],
    ['deleteFolder', [], 'delete', '/folders/'],
    ['moveFolder', ['destination'], 'put', '/move/folder/'],
  ])('encodes the %s path', async (operation, args, method, prefix) => {
    await api[operation](path, ...args)
    expect(client[method]).toHaveBeenCalledOnce()
    expect(client[method].mock.calls[0][0]).toBe(prefix + encoded)
  })

  it('encodes both requests when deleting without a revision', async () => {
    await api.deleteNote(path)
    expect(client.get).toHaveBeenCalledWith('/v2/notes/' + encoded)
    expect(client.delete).toHaveBeenCalledWith('/v2/notes/' + encoded, {
      params: { baseRevision: 'current' },
    })
  })
})
