import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { describe, expect, it, vi } from 'vitest'

const workerSource = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8')

function createWorker() {
  const listeners = {}
  const cacheMatch = vi.fn().mockResolvedValue(new Response('cached shell'))
  const cachePut = vi.fn().mockResolvedValue(undefined)
  const cacheOpen = vi.fn().mockResolvedValue({ put: cachePut })
  const fetchMock = vi.fn().mockResolvedValue(new Response('fresh shell', { status: 200 }))

  runInNewContext(workerSource, {
    self: {
      location: { origin: 'https://memodump.example' },
      addEventListener: (name, listener) => { listeners[name] = listener },
      skipWaiting: vi.fn(),
      clients: { claim: vi.fn() },
    },
    caches: {
      open: cacheOpen,
      match: cacheMatch,
      keys: vi.fn().mockResolvedValue([]),
      delete: vi.fn(),
    },
    fetch: fetchMock,
    URL,
    Promise,
  })

  return { listeners, cacheMatch, cachePut, fetchMock }
}

function dispatchFetch(worker, request) {
  let responsePromise
  worker.listeners.fetch({ request, respondWith: (promise) => { responsePromise = promise } })
  return responsePromise
}

describe('service worker fetch caching', () => {
  it('intercepts same-origin shell GETs and caches successful responses', async () => {
    const worker = createWorker()
    const request = new Request('https://memodump.example/index.html')

    const responsePromise = dispatchFetch(worker, request)

    expect(responsePromise).toBeDefined()
    expect(await (await responsePromise).text()).toBe('fresh shell')
    expect(worker.fetchMock).toHaveBeenCalledWith(request)
    expect(worker.cachePut).toHaveBeenCalledWith(request, expect.any(Response))
  })

  it.each([
    ['cross-origin WebDAV', new Request('https://dav.example/files/note.md')],
    ['OAuth callback', new Request('https://memodump.example/dropbox-callback.html?code=secret&state=state')],
    ['no-store request', new Request('https://memodump.example/index.html', { cache: 'no-store' })],
    ['authenticated request', new Request('https://memodump.example/private', { headers: { Authorization: 'Bearer secret' } })],
    ['API request', new Request('https://memodump.example/api/notes')],
    ['non-GET request', new Request('https://memodump.example/api/notes', { method: 'POST' })],
  ])('leaves %s untouched (no network interception or cache fallback)', async (_name, request) => {
    const worker = createWorker()

    expect(dispatchFetch(worker, request)).toBeUndefined()
    expect(worker.fetchMock).not.toHaveBeenCalled()
    expect(worker.cacheMatch).not.toHaveBeenCalled()
    expect(worker.cachePut).not.toHaveBeenCalled()
  })

  it('uses the cached shell only when an eligible shell request fails', async () => {
    const worker = createWorker()
    worker.fetchMock.mockRejectedValue(new Error('offline'))
    const responsePromise = dispatchFetch(worker, new Request('https://memodump.example/index.html'))

    expect(await (await responsePromise).text()).toBe('cached shell')
    expect(worker.cacheMatch).toHaveBeenCalledOnce()
  })
})
