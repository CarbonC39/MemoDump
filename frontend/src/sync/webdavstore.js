// WebDAV adapter for the browser note-sync engine. It uses ETags as opaque
// versions and rejects servers that do not enforce conditional PUTs.
import { sha256Hex } from './hash.js'
import { NOTE_MAX_ENTITY_BYTES } from './note.js'
import { StoreError } from './s3store.js'

const MAX_LIST_CHARS = 8 * 1024 * 1024

function loopback(host) {
  const h = String(host || '').toLowerCase()
  return h === 'localhost' || h === '[::1]' || h === '::1' || /^127(?:\.\d{1,3}){3}$/.test(h)
}

export function normalizeWebDAVConfig(input = {}) {
  const raw = String(input.endpoint || '').trim()
  let url
  try { url = new URL(raw) } catch (_) { throw new Error('Invalid WebDAV endpoint') }
  if (!url.hostname || !['https:', 'http:'].includes(url.protocol)) throw new Error('Invalid WebDAV endpoint')
  if (url.username || url.password || url.search || url.hash) throw new Error('WebDAV endpoint must not contain credentials, query, or fragment')
  if (url.protocol === 'http:' && !loopback(url.hostname)) throw new Error('WebDAV HTTP is only allowed for localhost/loopback')
  if (url.pathname.split('/').some((part) => decodeURIComponentSafe(part) === '..')) throw new Error('Invalid WebDAV endpoint path')
  url.pathname = `${url.pathname.replace(/\/+$/, '')}/`
  const username = String(input.username || '')
  const password = String(input.password || '')
  return { endpoint: url.toString(), username, password }
}

function decodeURIComponentSafe(value) { try { return decodeURIComponent(value) } catch (_) { return value } }

function validKey(key, allowEmpty = false) {
  if (allowEmpty && key === '') return true
  if (typeof key !== 'string' || !key || key.startsWith('/') || key.includes('\\') || /[\0\r\n]/.test(key)) return false
  return key.split('/').every((part) => part && part !== '.' && part !== '..')
}

function etagValue(value) {
  if (typeof value !== 'string' || !value.trim() || /^\s*W\//i.test(value)) return ''
  return value.trim().replace(/^"+|"+$/g, '')
}

function parseRetryAfter(value) {
  if (!value) return undefined
  const seconds = Number(value)
  if (Number.isFinite(seconds) && seconds >= 0) return seconds
  const time = Date.parse(value)
  return Number.isFinite(time) ? Math.max(0, Math.ceil((time - Date.now()) / 1000)) : undefined
}

function responseError(response) {
  const status = response.status
  if (status === 401) return new StoreError('auth', 'WebDAV auth')
  if (status === 403) return new StoreError('permission', 'WebDAV access denied')
  if (status === 404) return new StoreError('not-found', 'WebDAV not found')
  if (status === 409 || status === 412) return new StoreError('precondition-failed', 'WebDAV precondition failed')
  if (status === 429) return new StoreError('rate-limit', 'WebDAV rate limit', { retryAfterSeconds: parseRetryAfter(response.headers.get('Retry-After')) })
  if (status === 507) return new StoreError('quota', 'WebDAV storage full')
  if (status >= 500) return new StoreError('retryable-transport', 'WebDAV server error')
  return new StoreError('invalid-response', `WebDAV ${status}`)
}

function waitForStrongETagRetry(signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason || new DOMException('Aborted', 'AbortError'))
      return
    }
    const timer = setTimeout(done, 1100)
    function done() {
      signal?.removeEventListener('abort', abort)
      resolve()
    }
    function abort() {
      clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
      reject(signal.reason || new DOMException('Aborted', 'AbortError'))
    }
    signal?.addEventListener('abort', abort, { once: true })
  })
}

function parseXML(text) {
  if (typeof text !== 'string' || text.length > MAX_LIST_CHARS || /<!DOCTYPE|<!ENTITY/i.test(text)) {
    throw new StoreError('invalid-response', 'invalid WebDAV XML listing')
  }
  const doc = new DOMParser().parseFromString(text, 'application/xml')
  if (doc.getElementsByTagName('parsererror').length || doc.documentElement?.localName !== 'multistatus') {
    throw new StoreError('invalid-response', 'invalid WebDAV XML listing')
  }
  return doc
}

function descendants(parent, localName) {
  return [...parent.getElementsByTagName('*')].filter((node) => node.localName === localName || node.nodeName.endsWith(`:${localName}`))
}

export class WebDAVStore {
  constructor(input, { fetchImpl = globalThis.fetch } = {}) {
    this.config = normalizeWebDAVConfig(input)
    if (typeof fetchImpl !== 'function') throw new Error('Fetch is unavailable')
    this.fetch = (...args) => fetchImpl(...args)
  }

  async profile() {
    return sha256Hex(`webdav|${this.config.endpoint}|${this.config.username}`)
  }

  urlFor(key = '') {
    if (key !== '' && !validKey(key.endsWith('/') ? key.slice(0, -1) : key)) throw new StoreError('invalid-response', 'invalid WebDAV key')
    const encoded = key.split('/').map(encodeURIComponent).join('/')
    return `${this.config.endpoint}${encoded}`
  }

  async request(method, key = '', { headers = {}, body, signal } = {}) {
    let response
    try {
      const credentials = new TextEncoder().encode(`${this.config.username}:${this.config.password}`)
      const binary = Array.from(credentials, (byte) => String.fromCharCode(byte)).join('')
      const auth = btoa(binary)
      response = await this.fetch(this.urlFor(key), {
        method, headers: { Authorization: `Basic ${auth}`, ...headers }, body, signal, redirect: 'error', cache: 'no-store',
      })
    } catch (error) {
      if (error?.name === 'AbortError') throw error
      throw new StoreError('retryable-transport', 'WebDAV transport failure')
    }
    if (response.redirected) throw new StoreError('invalid-response', 'WebDAV redirect rejected')
    return response
  }

  async read(key, { signal } = {}) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const response = await this.request('GET', key, { signal })
      if (response.status !== 200) throw responseError(response)
      const rawETag = response.headers.get('ETag')
      const version = etagValue(rawETag)
      if (!version) {
        if (attempt === 0 && /^\s*W\//i.test(rawETag || '')) {
          try { await response.body?.cancel() } catch (_) {}
          await waitForStrongETagRetry(signal)
          continue
        }
        throw new StoreError('invalid-response', 'WebDAV response missing strong ETag')
      }
      let data
      try { data = new Uint8Array(await response.arrayBuffer()) } catch (error) {
        if (error?.name === 'AbortError') throw error
        throw new StoreError('retryable-transport', 'WebDAV response read failed')
      }
      if (data.byteLength > NOTE_MAX_ENTITY_BYTES) throw new StoreError('invalid-response', 'WebDAV object exceeds size limit')
      return { data, version }
    }
    throw new StoreError('invalid-response', 'WebDAV response missing strong ETag')
  }

  async list(prefix = '', { signal } = {}) {
    if (prefix && (!validKey(prefix.replace(/\/$/, '')) || !prefix.endsWith('/'))) throw new StoreError('invalid-response', 'invalid WebDAV collection prefix')
    const response = await this.request('PROPFIND', prefix, {
      signal, headers: { Depth: '1', 'Content-Type': 'application/xml; charset=utf-8' },
    })
    if (response.status !== 207 && response.status !== 200) throw responseError(response)
    let text
    try { text = await response.text() } catch (error) {
      if (error?.name === 'AbortError') throw error
      throw new StoreError('retryable-transport', 'WebDAV listing read failed')
    }
    const doc = parseXML(text)
    const base = new URL(this.urlFor(prefix))
    const collectionPath = decodeURIComponentSafe(base.pathname).replace(/\/$/, '')
    const changes = []
    for (const node of descendants(doc, 'response')) {
      const hrefNode = descendants(node, 'href')[0]
      if (!hrefNode?.textContent) throw new StoreError('invalid-response', 'WebDAV listing entry missing href')
      let href
      try { href = new URL(hrefNode.textContent, this.config.endpoint) } catch (_) {
        throw new StoreError('invalid-response', 'invalid WebDAV href')
      }
      if (href.origin !== base.origin || href.search || href.hash) throw new StoreError('invalid-response', 'WebDAV listing escaped endpoint')
      const pathname = decodeURIComponentSafe(href.pathname)
      if (pathname === collectionPath || pathname === `${collectionPath}/`) continue
      if (!pathname.startsWith(`${collectionPath}/`) || pathname.includes('\\') || pathname.split('/').includes('..')) {
        throw new StoreError('invalid-response', 'WebDAV listing escaped collection')
      }
      const relative = pathname.slice(collectionPath.length + 1)
      if (!relative || relative.includes('/')) continue
      const props = descendants(node, 'prop')
      let isCollection = false
      let etag = ''
      for (const prop of props) {
        if (descendants(prop, 'collection').length) { isCollection = true; break }
        const tag = descendants(prop, 'getetag')[0]?.textContent?.trim()
        if (tag) etag = tag
      }
      if (isCollection) continue
      const version = etagValue(etag)
      if (!version) throw new StoreError('invalid-response', 'WebDAV listing entry missing strong ETag')
      const key = `${prefix}${relative}`
      if (!validKey(key)) throw new StoreError('invalid-response', 'invalid WebDAV listing key')
      changes.push({ key, version })
    }
    return changes
  }

  async create(key, data, { signal } = {}) { return this.#put(key, data, '*', signal) }
  async replace(key, data, version, { signal } = {}) {
    if (!version) throw new StoreError('invalid-response', 'missing WebDAV version')
    return this.#put(key, data, version, signal)
  }

  async #put(key, data, condition, signal) {
    if (!validKey(key)) throw new StoreError('invalid-response', 'invalid WebDAV key')
    const bytes = data instanceof Uint8Array ? data : new Uint8Array(data)
    const response = await this.request('PUT', key, {
      signal, body: bytes, headers: { 'Content-Type': 'application/octet-stream', [condition === '*' ? 'If-None-Match' : 'If-Match']: condition === '*' ? '*' : `"${condition.replace(/^"|"$/g, '')}"` },
    })
    if (![200, 201, 204].includes(response.status)) throw responseError(response)
    const version = etagValue(response.headers.get('ETag'))
    if (version) return version
    return (await this.read(key, { signal })).version
  }

  async test({ signal } = {}) {
    await this.ensureCollection('', signal)
    await this.ensureCollection('notes', signal)
    const random = crypto.getRandomValues(new Uint8Array(16))
    const key = `notes/.memodump-probe-${[...random].map((x) => x.toString(16).padStart(2, '0')).join('')}`
    const payload = new TextEncoder().encode('probe-v1')
    const version = await this.create(key, payload, { signal })
    try {
      try {
        await this.create(key, new TextEncoder().encode('overwrite'), { signal })
        throw new StoreError('unsupported-capability', 'WebDAV server ignored If-None-Match')
      } catch (error) {
        if (error.kind !== 'precondition-failed') throw error.kind ? error : new StoreError('unsupported-capability', 'WebDAV server ignored If-None-Match')
      }
      try {
        await this.replace(key, new TextEncoder().encode('stale'), `${version}-stale`, { signal })
        throw new StoreError('unsupported-capability', 'WebDAV server ignored If-Match')
      } catch (error) {
        if (error.kind !== 'precondition-failed') throw error.kind ? error : new StoreError('unsupported-capability', 'WebDAV server ignored If-Match')
      }
      const { data } = await this.read(key, { signal })
      if (new TextDecoder().decode(data) !== 'probe-v1') throw new StoreError('unsupported-capability', 'WebDAV conditional write changed probe data')
      const updatedVersion = await this.replace(key, new TextEncoder().encode('probe-v2'), version, { signal })
      if (updatedVersion === version) throw new StoreError('unsupported-capability', 'WebDAV conditional update did not change the object version')
      const updated = await this.read(key, { signal })
      if (new TextDecoder().decode(updated.data) !== 'probe-v2' || updated.version !== updatedVersion) throw new StoreError('unsupported-capability', 'WebDAV conditional update is not readable')
      const listed = await this.list('notes/', { signal })
      if (!listed.some((item) => item.key === key && item.version === updatedVersion)) throw new StoreError('unsupported-capability', 'WebDAV listing did not return the probe')
    } finally { await this.request('DELETE', key, { signal }).catch(() => {}) }
    return { ok: true, capabilities: { conditionalWrites: true, pagedListing: false } }
  }

  async ensureCollection(key, signal) {
    const created = await this.request('MKCOL', key, { signal })
    if (created.status === 201 || created.status === 204) return
    if (![301, 405, 409].includes(created.status)) throw responseError(created)
    const check = await this.request('PROPFIND', key ? `${key}/` : '', { signal, headers: { Depth: '0' } })
    if (![200, 207].includes(check.status)) throw new StoreError('unsupported-capability', 'WebDAV collection unavailable')
    const doc = parseXML(await check.text())
    const props = descendants(doc, 'prop')
    if (!props.some((p) => descendants(p, 'collection').length)) throw new StoreError('unsupported-capability', 'WebDAV path is not a collection')
  }
}
