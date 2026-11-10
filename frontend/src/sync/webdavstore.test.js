// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { WebDAVStore, normalizeWebDAVConfig } from './webdavstore.js'

const xml = (body) => `<?xml version="1.0"?><d:multistatus xmlns:d="DAV:">${body}</d:multistatus>`
const response = (body = '', status = 200, headers = {}) => new Response(body, { status, headers })

describe('WebDAV config', () => {
  it('allows secure endpoints with collection paths and loopback HTTP', () => {
    expect(normalizeWebDAVConfig({ endpoint: 'https://dav.example/remote.php/dav/files/a/' }).endpoint)
      .toBe('https://dav.example/remote.php/dav/files/a/')
    expect(normalizeWebDAVConfig({ endpoint: 'http://127.0.0.1:8080/dav' }).endpoint).toBe('http://127.0.0.1:8080/dav/')
  })

  it('rejects insecure non-loopback endpoints and URL credentials', () => {
    expect(() => normalizeWebDAVConfig({ endpoint: 'http://dav.example/root' })).toThrow('localhost')
    expect(() => normalizeWebDAVConfig({ endpoint: 'https://u:p@dav.example/root' })).toThrow('credentials')
  })
})

describe('WebDAV operations', () => {
  it('uses Basic auth, Depth 1, and maps direct ETagged children', async () => {
    let request
    const store = new WebDAVStore({ endpoint: 'https://dav.example/root', username: 'u', password: 'p' }, {
      fetchImpl: async (url, init) => {
        request = { url, init }
        return response(xml('<d:response><d:href>/root/notes/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response><d:response><d:href>/root/notes/a.json</d:href><d:propstat><d:prop><d:getetag>"rev-1"</d:getetag></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>'), 207)
      },
    })
    expect(await store.list('notes/')).toEqual([{ key: 'notes/a.json', version: 'rev-1' }])
    expect(request.init.method).toBe('PROPFIND')
    expect(request.init.headers.Depth).toBe('1')
    expect(request.init.headers.Authorization).toMatch(/^Basic /)
  })

  it('uses conditional PUT and rejects a weak ETag', async () => {
    let request
    const store = new WebDAVStore({ endpoint: 'https://dav.example/root', username: 'u', password: 'p' }, {
      fetchImpl: async (_url, init) => { request = init; return response('', 204, { ETag: '"new"' }) },
    })
    expect(await store.create('notes/a', new Uint8Array([1]))).toBe('new')
    expect(request.headers['If-None-Match']).toBe('*')
    await store.replace('notes/a', new Uint8Array([2]), 'old')
    expect(request.headers['If-Match']).toBe('"old"')
    const weak = new WebDAVStore({ endpoint: 'https://dav.example/root' }, {
      fetchImpl: async () => response('x', 200, { ETag: 'W/"weak"' }),
    })
    await expect(weak.read('notes/a')).rejects.toMatchObject({ kind: 'invalid-response' })
  })

  it('disables HTTP caching for reads', async () => {
    let request
    const store = new WebDAVStore({ endpoint: 'https://dav.example/root' }, {
      fetchImpl: async (_url, init) => { request = init; return response('body', 200, { ETag: '"version"' }) },
    })
    await store.read('notes/a')
    expect(request.cache).toBe('no-store')
  })

  it('retries one transient weak ETag and rejects a permanently weak ETag', async () => {
    let calls = 0
    const store = new WebDAVStore({ endpoint: 'https://dav.example/root' }, {
      fetchImpl: async () => {
        calls++
        return calls === 1
          ? response('stale', 200, { ETag: 'W/"temporary"' })
          : response('latest', 200, { ETag: '"strong"' })
      },
    })
    const result = await store.read('notes/a')
    expect(new TextDecoder().decode(result.data)).toBe('latest')
    expect(result.version).toBe('strong')
    expect(calls).toBe(2)

    calls = 0
    const permanentlyWeak = new WebDAVStore({ endpoint: 'https://dav.example/root' }, {
      fetchImpl: async () => { calls++; return response('body', 200, { ETag: 'W/"temporary"' }) },
    })
    await expect(permanentlyWeak.read('notes/a')).rejects.toMatchObject({ kind: 'invalid-response' })
    expect(calls).toBe(2)
  })

  it('rejects an unchanged ETag after update and always deletes its probe', async () => {
    const objects = new Map()
    let deleted = false
    const store = new WebDAVStore({ endpoint: 'https://dav.example/root' }, {
      fetchImpl: async (url, init) => {
        const key = new URL(url).pathname.replace('/root/', '').replace(/\/$/, '')
        if (init.method === 'MKCOL') return response('', 201)
        if (init.method === 'PUT') {
          if (init.headers['If-None-Match'] === '*' && objects.has(key)) return response('', 412)
          if (init.headers['If-Match'] && init.headers['If-Match'] !== '"same"') return response('', 412)
          objects.set(key, new Uint8Array(init.body))
          return response('', 201, { ETag: '"same"' })
        }
        if (init.method === 'GET') return response(objects.get(key), 200, { ETag: '"same"' })
        if (init.method === 'PROPFIND') return response(xml('<d:response><d:href>/root/notes/</d:href><d:propstat><d:prop><d:resourcetype><d:collection/></d:resourcetype></d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>'), 207)
        if (init.method === 'DELETE') { deleted = true; objects.delete(key); return response('', 204) }
        return response('', 405)
      },
    })
    await expect(store.test()).rejects.toMatchObject({ kind: 'unsupported-capability' })
    expect(deleted).toBe(true)
    expect(objects.size).toBe(0)
  })

  it('rejects XML entity declarations and hrefs outside the collection', async () => {
    const make = (body) => new WebDAVStore({ endpoint: 'https://dav.example/root' }, { fetchImpl: async () => response(body, 207) })
    await expect(make('<!DOCTYPE x [<!ENTITY a "x">]><x/>').list('notes/')).rejects.toMatchObject({ kind: 'invalid-response' })
    await expect(make(xml('<d:response><d:href>/root/other/a</d:href></d:response>')).list('notes/'))
      .rejects.toMatchObject({ kind: 'invalid-response' })
  })
})
