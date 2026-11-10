// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { DropboxStore, normalizeDropboxConfig } from './dropboxstore.js'
import { sha256Hex } from './hash.js'

const response = (body = '', status = 200, headers = {}) => new Response(body, { status, headers })
const input = { rootPath: '/vault', accountId: 'dbid:account', tokenSource: { getAccessToken: async () => 'access-token' } }

describe('Dropbox config and profile', () => {
  it('normalizes folder paths and requires account identity and a token source', () => {
    expect(normalizeDropboxConfig(input).rootPath).toBe('/vault')
    expect(() => normalizeDropboxConfig({ ...input, rootPath: '/../escape' })).toThrow('root path')
    expect(() => normalizeDropboxConfig({ rootPath: '/vault', accountId: 'a' })).toThrow('token source')
  })

  it('uses provider, root folder, and account ID in the profile without token data', async () => {
    const store = new DropboxStore(input, { fetchImpl: async () => response() })
    expect(await store.profile()).toBe(await sha256Hex('dropbox|/vault|dbid:account'))
  })
})

describe('Dropbox API operations', () => {
  it('encodes Unicode paths as ASCII JSON in HTTP headers', async () => {
    let header
    const store = new DropboxStore(input, { fetchImpl: async (_url, init) => {
      header = init.headers['Dropbox-API-Arg']
      return response(JSON.stringify({ rev: 'r1' }))
    } })
    await store.create('notes/想法😀.json', new Uint8Array([1]))
    expect(header).not.toMatch(/[^\x20-\x7e]/)
    expect(JSON.parse(header).path).toBe('/vault/notes/想法😀.json')
  })
  it('downloads bytes with the Dropbox revision as its CAS version', async () => {
    let request
    const store = new DropboxStore(input, { fetchImpl: async (url, init) => {
      request = { url, init }
      return response('markdown', 200, { 'Dropbox-API-Result': JSON.stringify({ rev: 'rev-a' }) })
    } })
    const result = await store.read('notes/a.json')
    expect(new TextDecoder().decode(result.data)).toBe('markdown')
    expect(result.version).toBe('rev-a')
    expect(request.init.headers.Authorization).toBe('Bearer access-token')
    expect(JSON.parse(request.init.headers['Dropbox-API-Arg'])).toEqual({ path: '/vault/notes/a.json' })
  })

  it('walks every list_folder page and returns a full listing without a delta cursor', async () => {
    const calls = []
    const store = new DropboxStore(input, { fetchImpl: async (url, init) => {
      calls.push({ url, init })
      if (url.endsWith('/files/list_folder')) return response(JSON.stringify({
        entries: [{ '.tag': 'file', path_display: '/vault/notes/a.json', rev: 'a1' }], cursor: 'page-1', has_more: true,
      }))
      return response(JSON.stringify({
        entries: [{ '.tag': 'file', path_display: '/vault/notes/b.json', rev: 'b1' }], cursor: 'page-2', has_more: false,
      }))
    } })
    expect(await store.list('notes/')).toEqual([
      { key: 'notes/a.json', version: 'a1' }, { key: 'notes/b.json', version: 'b1' },
    ])
    expect(calls).toHaveLength(2)
    expect(JSON.parse(calls[0].init.body)).toMatchObject({ path: '/vault', recursive: true })
    expect(calls[1].url).toMatch(/list_folder\/continue$/)
    expect(JSON.parse(calls[1].init.body)).toEqual({ cursor: 'page-1' })
  })

  it('uses add without autorename and revision-guarded update', async () => {
    const args = []
    const store = new DropboxStore(input, { fetchImpl: async (_url, init) => {
      args.push(JSON.parse(init.headers['Dropbox-API-Arg']))
      return response(JSON.stringify({ rev: `rev-${args.length}` }))
    } })
    await store.create('notes/a.json', new Uint8Array([1]))
    await store.replace('notes/a.json', new Uint8Array([2]), 'rev-1')
    expect(args[0]).toMatchObject({ path: '/vault/notes/a.json', mode: { '.tag': 'add' }, autorename: false, strict_conflict: true })
    expect(args[1]).toMatchObject({ mode: { '.tag': 'update', update: 'rev-1' }, autorename: false, strict_conflict: true })
  })

  it('normalizes revision conflicts and Retry-After', async () => {
    const conflict = new DropboxStore(input, { fetchImpl: async () => response('', 409) })
    await expect(conflict.replace('notes/a.json', new Uint8Array(), 'stale'))
      .rejects.toMatchObject({ kind: 'precondition-failed' })
    const limited = new DropboxStore(input, { fetchImpl: async () => response('', 429, { 'Retry-After': '17' }) })
    await expect(limited.list('notes/')).rejects.toMatchObject({ kind: 'rate-limit', retryAfterSeconds: 17 })
    const full = new DropboxStore(input, { fetchImpl: async () => response(JSON.stringify({ error_summary: 'path/insufficient_space/' }), 409) })
    await expect(full.create('notes/a.json', new Uint8Array())).rejects.toMatchObject({ kind: 'quota' })
  })

  it('rejects repeated cursors instead of returning an incomplete listing', async () => {
    const store = new DropboxStore(input, { fetchImpl: async () => response(JSON.stringify({ entries: [], cursor: 'same', has_more: true })) })
    await expect(store.list('notes/')).rejects.toMatchObject({ kind: 'incomplete-list' })
  })
})

describe('Dropbox connection probe', () => {
  function probeStore(failAt) {
    let file = null
    let key
    let deleted = false
    let updates = 0
    const store = new DropboxStore(input, { fetchImpl: async (url, init) => {
      const arg = JSON.parse(init.headers['Dropbox-API-Arg'] || init.body)
      if (url.endsWith('/files/create_folder_v2')) return response('{}')
      if (url.endsWith('/files/upload')) {
        if (arg.mode['.tag'] === 'add') {
          if (file) return response('', failAt === 'add' ? 403 : 409)
          key = arg.path
          file = { data: init.body, rev: '000000001' }
        } else {
          if (!/^[0-9a-f]{9,}$/.test(arg.mode.update)) return response('', 400)
          updates++
          if (updates === 2 && failAt === 'update') return response('', 403)
          if (arg.mode.update !== file.rev) return response('', 409)
          file = { data: init.body, rev: '000000002' }
        }
        return response(JSON.stringify({ rev: file.rev }))
      }
      if (url.endsWith('/files/download')) return response(file.data, 200, { 'Dropbox-API-Result': JSON.stringify({ rev: file.rev }) })
      if (url.endsWith('/files/list_folder')) return response(JSON.stringify({
        entries: [{ '.tag': 'file', path_display: key, rev: file.rev }], cursor: 'end', has_more: false,
      }))
      if (url.endsWith('/files/delete_v2')) {
        deleted = true
        file = null
        return response('{}')
      }
      throw new Error(`Unexpected request: ${url}`)
    } })
    return { store, wasDeleted: () => deleted }
  }

  it('tests conflicts using a real previous revision and removes the probe', async () => {
    const probe = probeStore()
    await expect(probe.store.test()).resolves.toMatchObject({ ok: true })
    expect(probe.wasDeleted()).toBe(true)
  })

  it.each(['add', 'update'])('removes the probe when the %s conflict check fails', async (operation) => {
    const probe = probeStore(operation)
    await expect(probe.store.test()).rejects.toMatchObject({ kind: 'permission' })
    expect(probe.wasDeleted()).toBe(true)
  })
})
