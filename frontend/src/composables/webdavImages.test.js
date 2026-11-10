import { afterEach, describe, expect, it, vi } from 'vitest'
import { normalizeWebDAVImages, webdavPutImage, webdavImageProbe } from './webdavImages'

afterEach(() => vi.unstubAllGlobals())
const config = { endpoint: 'https://dav.example.test/photos', prefix: 'notes', username: 'alice', password: 'secret', publicBaseUrl: 'https://cdn.example.test/photos' }

describe('WebDAV images', () => {
  it('uploads with authentication and a create precondition, without creating unrelated parent directories', async () => {
    const fetch = vi.fn(async (_url, options) => new Response('', { status: options.method === 'MKCOL' ? 405 : 201 }))
    vi.stubGlobal('fetch', fetch)
    const blob = new Blob(['image'])
    await webdavPutImage(config, 'hash.png', blob, 'image/png')
    expect(fetch.mock.calls.map(([url]) => url)).toEqual(['https://dav.example.test/photos/', 'https://dav.example.test/photos/notes/', 'https://dav.example.test/photos/notes/hash.png'])
    const [, upload] = fetch.mock.calls.at(-1)
    expect(upload.headers.Authorization).toBe(`Basic ${btoa('alice:secret')}`)
    expect(upload.headers['If-None-Match']).toBe('*')
    expect(upload.redirect).toBe('error')
    expect(upload.body).toBe(blob)
  })

  it('tests anonymous public access and removes only its own test file', async () => {
    let uploaded
    const fetch = vi.fn(async (_url, options = {}) => {
      if (options.method === 'PUT') uploaded = options.body
      if (!options.method) {
        expect(options.credentials).toBe('omit')
        expect(options.headers).toBeUndefined()
        return new Response(await uploaded.text())
      }
      return new Response('', { status: options.method === 'MKCOL' ? 405 : 201 })
    })
    vi.stubGlobal('fetch', fetch)
    expect((await webdavImageProbe(config)).ok).toBe(true)
    expect(fetch.mock.calls.at(-1)[1].method).toBe('DELETE')
  })

  it.each(['http://dav.example.test/photos', 'https://user:secret@dav.example.test/photos', 'https://dav.example.test/photos?token=secret'])('rejects unsafe upload address %s', endpoint => {
    expect(() => normalizeWebDAVImages({ ...config, endpoint })).toThrow()
  })
})
