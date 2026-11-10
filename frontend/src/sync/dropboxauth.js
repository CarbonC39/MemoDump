import { StoreError } from './s3store'

export function createDropboxTokenSource(config, fetchImpl = globalThis.fetch) {
  let token = ''
  let expiresAt = 0
  let pending = null
  async function refresh(signal) {
    let response
    try {
      response = await fetchImpl('https://api.dropboxapi.com/oauth2/token', {
        method: 'POST', credentials: 'omit', redirect: 'error', signal,
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: config.refreshToken, client_id: config.appKey }),
      })
    } catch (error) {
      if (signal?.aborted) throw error
      throw new StoreError('retryable-transport', 'Dropbox authorization request failed')
    }
    if (!response.ok) throw new StoreError(response.status === 429 ? 'rate-limit' : response.status >= 500 ? 'retryable-transport' : 'auth', 'Dropbox authorization failed')
    let data
    try { data = await response.json() }
    catch (_) { throw new StoreError('invalid-response', 'Dropbox returned invalid authorization') }
    if (!data.access_token || !Number.isFinite(data.expires_in) || data.expires_in <= 0) throw new StoreError('invalid-response', 'Dropbox returned invalid authorization')
    token = data.access_token
    expiresAt = Date.now() + data.expires_in * 1000
    return token
  }
  return {
    async getAccessToken(options) {
      const signal = options?.signal || (options?.addEventListener ? options : undefined)
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
      if (!config.refreshToken) {
        if (!config.accessToken) throw new StoreError('auth', 'Dropbox authorization is required')
        return config.accessToken
      }
      if (!config.appKey) throw new StoreError('auth', 'Dropbox app key is required')
      if (token && Date.now() + 60000 < expiresAt) return token
      if (!pending) pending = refresh(signal).finally(() => { pending = null })
      return pending
    },
  }
}

function base64url(bytes) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export async function exchangeDropboxCode(appKey, code, verifier, redirectUri, fetchImpl = globalThis.fetch) {
  const response = await fetchImpl('https://api.dropboxapi.com/oauth2/token', {
    method: 'POST', credentials: 'omit', redirect: 'error',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'authorization_code', client_id: appKey, code, code_verifier: verifier, redirect_uri: redirectUri }),
  })
  if (!response.ok) throw new Error('Dropbox authorization failed')
  const data = await response.json()
  if (!data.access_token || !data.refresh_token || !data.account_id) throw new Error('Dropbox returned incomplete authorization')
  return { appKey, accessToken: data.access_token, refreshToken: data.refresh_token, accountId: data.account_id }
}

export function authorizeDropbox(appKey, { windowImpl = window, fetchImpl = globalThis.fetch } = {}) {
  const popup = windowImpl.open('about:blank', '_blank', 'popup,width=600,height=750')
  if (!popup) return Promise.reject(new Error('Allow popups to authorize Dropbox'))
  const state = base64url(crypto.getRandomValues(new Uint8Array(32)))
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)))
  const redirectUri = new URL('/dropbox-callback.html', windowImpl.location.origin).href
  return new Promise((resolve, reject) => {
    const timer = setInterval(() => {
      if (popup.closed) finish(new Error('Dropbox authorization window was closed'))
    }, 500)
    const timeout = setTimeout(() => finish(new Error('Dropbox authorization timed out')), 180000)
    function cleanup() {
      clearInterval(timer)
      clearTimeout(timeout)
      windowImpl.removeEventListener('message', receive)
    }
    function finish(error) {
      cleanup()
      popup.close()
      reject(error)
    }
    async function receive(event) {
      if (event.origin !== windowImpl.location.origin || event.source !== popup || event.data?.type !== 'dropbox-oauth') return
      if (event.data.state !== state) return
      cleanup()
      popup.close()
      if (event.data.error || !event.data.code) {
        reject(new Error('Dropbox authorization was denied'))
        return
      }
      try { resolve(await exchangeDropboxCode(appKey, event.data.code, verifier, redirectUri, fetchImpl)) }
      catch (error) { reject(error) }
    }
    windowImpl.addEventListener('message', receive)
    crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)).then(digest => {
      if (popup.closed) return
      const params = new URLSearchParams({
        client_id: appKey, response_type: 'code', token_access_type: 'offline',
        redirect_uri: redirectUri, state, code_challenge: base64url(new Uint8Array(digest)), code_challenge_method: 'S256',
        scope: 'files.metadata.read files.content.read files.content.write',
      })
      popup.location.replace(`https://www.dropbox.com/oauth2/authorize?${params}`)
    }).catch(finish)
  })
}
