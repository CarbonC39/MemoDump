// Dropbox API adapter. OAuth token acquisition/refresh is supplied by the
// host; each API request obtains a fresh token through tokenSource.
import { sha256Hex } from './hash.js'
import { NOTE_MAX_ENTITY_BYTES } from './note.js'
import { StoreError } from './s3store.js'

const API = 'https://api.dropboxapi.com/2'
const CONTENT = 'https://content.dropboxapi.com/2'
const MAX_LIST_BYTES = 16 * 1024 * 1024
const MAX_LIST_PAGES = 10000

export function normalizeDropboxConfig(input = {}) {
  const rootPath = String(input.rootPath || '').trim()
  if (rootPath.includes('\\') || /[\0\r\n]/.test(rootPath) || rootPath.split('/').some((p) => p === '.' || p === '..')) {
    throw new Error('Invalid Dropbox root path')
  }
  const accountId = String(input.accountId || '').trim()
  if (!accountId) throw new Error('Dropbox account ID is required')
  const accessToken = String(input.accessToken || '')
  const tokenSource = input.tokenSource
  if (!accessToken && !(tokenSource && (typeof tokenSource.getAccessToken === 'function' || typeof tokenSource === 'function'))) {
    throw new Error('Dropbox token source is required')
  }
  return { rootPath: `/${rootPath.replace(/^\/+|\/+$/g, '')}`.replace(/^\/$/, ''), accountId, accessToken, tokenSource }
}

function validKey(key) {
  if (typeof key !== 'string' || !key || key.startsWith('/') || key.includes('\\') || /[\0\r\n]/.test(key)) return false
  return key.split('/').every((part) => part && part !== '.' && part !== '..')
}

function retryAfter(value) {
  if (!value) return undefined
  const seconds = Number(value)
  if (Number.isFinite(seconds) && seconds >= 0) return seconds
  const when = Date.parse(value)
  return Number.isFinite(when) ? Math.max(0, Math.ceil((when - Date.now()) / 1000)) : undefined
}

function httpError(response, { conflict = false, notFound = false } = {}) {
  const status = response.status
  if (status === 401) return new StoreError('auth', 'Dropbox auth')
  if (status === 403) return new StoreError('permission', 'Dropbox access denied')
  if (status === 404 || (status === 409 && notFound)) return new StoreError('not-found', 'Dropbox path not found')
  if (status === 409 && conflict) return new StoreError('precondition-failed', 'Dropbox revision conflict')
  if (status === 429) return new StoreError('rate-limit', 'Dropbox rate limit', { retryAfterSeconds: retryAfter(response.headers.get('Retry-After')) })
  if (status === 507) return new StoreError('quota', 'Dropbox storage full')
  if (status >= 500) return new StoreError('retryable-transport', 'Dropbox server error')
  return new StoreError('invalid-response', `Dropbox ${status}`)
}

async function limitedBytes(response, limit, operation) {
  let bytes
  try { bytes = new Uint8Array(await response.arrayBuffer()) } catch (error) {
    if (error?.name === 'AbortError') throw error
    throw new StoreError('retryable-transport', `Dropbox ${operation} read failed`)
  }
  if (bytes.byteLength > limit) throw new StoreError('invalid-response', `Dropbox ${operation} exceeds size limit`)
  return bytes
}

async function dropboxError(response, options) {
  if (response.status === 409) {
    let body = ''
    try { body = await response.text() } catch (_) {}
    if (body.includes('insufficient_space')) return new StoreError('quota', 'Dropbox storage is full')
    if (body.includes('too_many_write_operations')) return new StoreError('rate-limit', 'Dropbox requested fewer writes', { retryAfterSeconds: retryAfter(response.headers.get('Retry-After')) })
  }
  return httpError(response, options)
}

export class DropboxStore {
  constructor(input, { fetchImpl = globalThis.fetch } = {}) {
    this.config = normalizeDropboxConfig(input)
    if (typeof fetchImpl !== 'function') throw new Error('Fetch is unavailable')
    this.fetch = (...args) => fetchImpl(...args)
  }

  async profile() {
    return sha256Hex(`dropbox|${this.config.rootPath}|${this.config.accountId}`)
  }

  fullPath(key) {
    if (!validKey(key)) throw new StoreError('invalid-response', 'invalid Dropbox key')
    return this.config.rootPath ? `${this.config.rootPath}/${key}` : `/${key}`
  }

  async getToken(signal) {
    let token = this.config.accessToken
    if (this.config.tokenSource) {
      token = typeof this.config.tokenSource === 'function'
        ? await this.config.tokenSource(signal)
        : await this.config.tokenSource.getAccessToken(signal)
    }
    if (!token) throw new StoreError('auth', 'Dropbox token unavailable')
    return token
  }

  async request(endpoint, { arg, body, content = false, signal } = {}) {
    const token = await this.getToken(signal)
    const url = `${content ? CONTENT : API}${endpoint}`
    const headers = { Authorization: `Bearer ${token}` }
    const init = { method: 'POST', headers, body, signal, redirect: 'error' }
    if (content) {
      headers['Content-Type'] = 'application/octet-stream'
      if (arg !== undefined) headers['Dropbox-API-Arg'] = JSON.stringify(arg).replace(/[^\x20-\x7e]/g, character => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`)
    } else {
      headers['Content-Type'] = 'application/json'
      if (arg !== undefined) init.body = JSON.stringify(arg)
    }
    let response
    try { response = await this.fetch(url, init) } catch (error) {
      if (error?.name === 'AbortError') throw error
      throw new StoreError('retryable-transport', 'Dropbox transport failure')
    }
    if (response.redirected) throw new StoreError('invalid-response', 'Dropbox redirect rejected')
    return response
  }

  async read(key, { signal } = {}) {
    const response = await this.request('/files/download', { arg: { path: this.fullPath(key) }, content: true, signal })
    if (response.status !== 200) throw await dropboxError(response, { notFound: true })
    let metadata
    try { metadata = JSON.parse(response.headers.get('Dropbox-API-Result') || '') } catch (_) {
      throw new StoreError('invalid-response', 'Dropbox download missing revision')
    }
    if (!metadata.rev) throw new StoreError('invalid-response', 'Dropbox download missing revision')
    const data = await limitedBytes(response, NOTE_MAX_ENTITY_BYTES, 'download')
    return { data, version: metadata.rev }
  }

  async list(prefix = '', { signal } = {}) {
    if (prefix && (!validKey(prefix.replace(/\/$/, '')) || !prefix.endsWith('/'))) throw new StoreError('invalid-response', 'invalid Dropbox prefix')
    const changes = []
    let cursor = ''
    let first = true
    const seenCursors = new Set()
    for (let pageNumber = 0; pageNumber < MAX_LIST_PAGES; pageNumber++) {
      if (signal?.aborted) throw new DOMException('The operation was aborted.', 'AbortError')
      const response = first
        ? await this.request('/files/list_folder', { arg: { path: this.config.rootPath, recursive: true, include_deleted: false, include_mounted_folders: false }, signal })
        : await this.request('/files/list_folder/continue', { arg: { cursor }, signal })
      if (response.status !== 200) throw await dropboxError(response)
      const bytes = await limitedBytes(response, MAX_LIST_BYTES, 'listing')
      let result
      try { result = JSON.parse(new TextDecoder().decode(bytes)) } catch (_) {
        throw new StoreError('invalid-response', 'invalid Dropbox listing')
      }
      if (!Array.isArray(result.entries) || typeof result.has_more !== 'boolean' || typeof result.cursor !== 'string' || !result.cursor) {
        throw new StoreError('incomplete-list', 'Dropbox listing is incomplete')
      }
      for (const entry of result.entries) {
        if (!entry || typeof entry !== 'object' || typeof entry['.tag'] !== 'string') throw new StoreError('invalid-response', 'invalid Dropbox listing entry')
        if (entry['.tag'] !== 'file') continue
        let fullPath = entry.path_display || entry.path_lower
        if (typeof fullPath !== 'string') throw new StoreError('invalid-response', 'Dropbox file path missing')
        const root = this.config.rootPath
        if (root && !fullPath.toLowerCase().startsWith(`${root.toLowerCase()}/`)) throw new StoreError('invalid-response', 'Dropbox listing escaped configured folder')
        const relative = fullPath.slice(root.length).replace(/^\//, '')
        if (!relative.startsWith(prefix)) continue
        if (!validKey(relative) || typeof entry.rev !== 'string' || !entry.rev) throw new StoreError('invalid-response', 'invalid Dropbox file metadata')
        changes.push({ key: relative, version: entry.rev })
      }
      if (!result.has_more) return changes
      if (seenCursors.has(result.cursor)) throw new StoreError('incomplete-list', 'Dropbox listing repeated a cursor')
      seenCursors.add(result.cursor)
      cursor = result.cursor
      first = false
    }
    throw new StoreError('incomplete-list', 'Dropbox listing exceeded page limit')
  }

  async create(key, data, { signal } = {}) { return this.#upload(key, data, null, signal) }
  async replace(key, data, version, { signal } = {}) {
    if (!version) throw new StoreError('invalid-response', 'missing Dropbox revision')
    return this.#upload(key, data, version, signal)
  }

  async #upload(key, data, version, signal) {
    const arg = {
      path: this.fullPath(key),
      mode: version ? { '.tag': 'update', update: version } : { '.tag': 'add' },
      autorename: false,
      strict_conflict: true,
    }
    const response = await this.request('/files/upload', { arg, body: data, content: true, signal })
    if (response.status !== 200) throw await dropboxError(response, { conflict: true })
    const bytes = await limitedBytes(response, 1 << 20, 'upload metadata')
    let metadata
    try { metadata = JSON.parse(new TextDecoder().decode(bytes)) } catch (_) {
      throw new StoreError('invalid-response', 'Dropbox upload response invalid')
    }
    if (typeof metadata.rev !== 'string' || !metadata.rev) throw new StoreError('invalid-response', 'Dropbox upload missing revision')
    return metadata.rev
  }

  async test({ signal } = {}) {
    const folder = this.fullPath('notes')
    const created = await this.request('/files/create_folder_v2', { arg: { path: folder, autorename: false }, signal })
    if (created.status === 409) {
      const existing = await this.request('/files/get_metadata', { arg: { path: folder }, signal })
      if (existing.status !== 200) throw await dropboxError(existing, { notFound: true })
      let metadata
      try { metadata = await existing.json() } catch (_) { throw new StoreError('invalid-response', 'Dropbox folder metadata invalid') }
      if (metadata['.tag'] !== 'folder') throw new StoreError('unsupported-capability', 'Dropbox notes path is not a folder')
    } else if (created.status !== 200) throw await dropboxError(created)

    const random = crypto.getRandomValues(new Uint8Array(16))
    const key = `notes/.memodump-probe-${[...random].map((x) => x.toString(16).padStart(2, '0')).join('')}`
    const probe = new TextEncoder().encode('probe-v1')
    const version = await this.create(key, probe, { signal })
    try {
      try {
        await this.create(key, new TextEncoder().encode('overwrite'), { signal })
        throw new StoreError('unsupported-capability', 'Dropbox add mode did not reject an existing file')
      } catch (error) {
        if (error.kind !== 'precondition-failed') throw error.kind ? error : new StoreError('unsupported-capability', 'Dropbox add mode did not reject an existing file')
      }
      const updatedVersion = await this.replace(key, new TextEncoder().encode('probe-v2'), version, { signal })
      try {
        await this.replace(key, new TextEncoder().encode('stale'), version, { signal })
        throw new StoreError('unsupported-capability', 'Dropbox update mode did not reject a stale revision')
      } catch (error) {
        if (error.kind !== 'precondition-failed') throw error.kind ? error : new StoreError('unsupported-capability', 'Dropbox update mode did not reject a stale revision')
      }
      const updated = await this.read(key, { signal })
      if (new TextDecoder().decode(updated.data) !== 'probe-v2' || updated.version !== updatedVersion) throw new StoreError('unsupported-capability', 'Dropbox conditional update is not readable')
      const listed = await this.list('notes/', { signal })
      if (!listed.some((item) => item.key === key && item.version === updatedVersion)) throw new StoreError('unsupported-capability', 'Dropbox listing did not return the probe')
    } finally {
      await this.request('/files/delete_v2', { arg: { path: this.fullPath(key) }, signal }).catch(() => {})
    }
    return { ok: true, capabilities: { conditionalWrites: true, pagedListing: true } }
  }
}
