import { beforeEach, describe, expect, it, vi } from 'vitest'

const { client, router, handlers } = vi.hoisted(() => {
  const handlers = {}
  return {
    handlers,
    client: {
      interceptors: { response: { use: vi.fn((success, failure) => { handlers.failure = failure }) } },
      put: vi.fn(), post: vi.fn(), get: vi.fn(),
    },
    router: { currentRoute: { value: { name: 'Main', fullPath: '/?note=a.md' } }, replace: vi.fn() },
  }
})
vi.mock('axios', () => ({ default: { create: () => client } }))
vi.mock('./router', () => ({ default: router }))
vi.mock('./localApi', () => ({ default: {} }))
import api from './api'

beforeEach(() => { client.put.mockReset(); client.post.mockReset(); router.replace.mockClear() })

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
