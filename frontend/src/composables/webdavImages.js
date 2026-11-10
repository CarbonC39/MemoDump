import { objectUrl, objectKey, sha256Hex } from './s3Client'

export function normalizeWebDAVImages(target) {
  const url = new URL(String(target.endpoint || '').trim())
  if ((url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) || url.username || url.password || url.search || url.hash) throw new Error('Invalid WebDAV address')
  const prefix = String(target.prefix || '').replace(/^\/+|\/+$/g, '')
  if (prefix.split('/').some(p => p === '..' || p === '.' || p.includes('\\'))) throw new Error('Invalid WebDAV directory')
  const publicURL = new URL(String(target.publicBaseUrl || '').trim())
  if (!['https:', 'http:'].includes(publicURL.protocol) || publicURL.username || publicURL.password || publicURL.search || publicURL.hash) throw new Error('Invalid public image address')
  return { ...target, endpoint: url.href.replace(/\/+$/, ''), prefix, publicBaseUrl: publicURL.href.replace(/\/+$/, '') }
}

function headers(target) {
  if (!target.username && !target.password) return {}
  const bytes = new TextEncoder().encode(`${target.username || ''}:${target.password || ''}`)
  return { Authorization: `Basic ${btoa(Array.from(bytes, b => String.fromCharCode(b)).join(''))}` }
}

async function request(target, method, key, body, contentType) {
  const path = objectKey(target, key).split('/').map(encodeURIComponent).join('/')
  const response = await fetch(`${target.endpoint}/${path}`, {
    method, body, mode: 'cors', credentials: 'omit', redirect: 'error',
    headers: { ...headers(target), ...(contentType ? { 'Content-Type': contentType } : {}), ...(method === 'PUT' ? { 'If-None-Match': '*' } : {}) },
  })
  if (!response.ok && !(method === 'MKCOL' && response.status === 405) && !(method === 'PUT' && response.status === 412)) {
    const error = new Error(`WebDAV request failed (${response.status})`)
    error.status = response.status
    throw error
  }
  return response
}

async function ensureDirectories(target) {
  const pieces = target.prefix.split('/').filter(Boolean)
  const base = { ...target, prefix: '' }
  await request(base, 'MKCOL', '')
  for (let i = 0; i < pieces.length; i++) await request(base, 'MKCOL', pieces.slice(0, i + 1).join('/') + '/')
}

export async function webdavPutImage(target, key, blob, contentType) {
  const normalized = normalizeWebDAVImages(target)
  await ensureDirectories(normalized)
  return request(normalized, 'PUT', key, blob, contentType)
}

export async function webdavImageProbe(target) {
  const normalized = normalizeWebDAVImages(target)
  const body = new Blob([`memodump-image-probe-${crypto.randomUUID()}`], { type: 'text/plain' })
  const key = (await sha256Hex(await body.arrayBuffer())) + '.txt'
  await webdavPutImage(normalized, key, body, 'text/plain')
  const warnings = []
  try {
    const response = await fetch(objectUrl(normalized, key), { credentials: 'omit', mode: 'cors' })
    if (!response.ok || await response.text() !== await body.text()) throw new Error('Public image address cannot read uploaded files')
  } finally {
    try { await request(normalized, 'DELETE', key) } catch (_) { warnings.push('The test file could not be removed.') }
  }
  return { ok: true, warnings }
}
