import { describe, expect, it, vi } from 'vitest'
import { createDropboxTokenSource } from './dropboxauth'

describe('Dropbox credential refresh', () => {
  it('refreshes and coalesces simultaneous requests without an app secret', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ access_token: 'fresh', expires_in: 14400 })))
    const source = createDropboxTokenSource({ appKey: 'app', refreshToken: 'refresh' }, fetch)
    expect(await Promise.all([source.getAccessToken(), source.getAccessToken()])).toEqual(['fresh','fresh'])
    expect(await source.getAccessToken()).toBe('fresh')
    expect(fetch).toHaveBeenCalledOnce()
    expect(fetch.mock.calls[0][1].body.get('grant_type')).toBe('refresh_token')
    expect(fetch.mock.calls[0][1].body.has('client_secret')).toBe(false)
  })

  it('does not include credentials or provider response bodies in errors', async () => {
    const source = createDropboxTokenSource({ appKey: 'app', refreshToken: 'secret' }, async () => new Response('secret raw response', { status: 400 }))
    await expect(source.getAccessToken()).rejects.toMatchObject({ kind: 'auth', message: 'Dropbox authorization failed' })
  })
})

describe('Dropbox PKCE authorization', () => {
  async function start() {
    let receive
    let authorizationUrl
    const popup = { closed: false, close: vi.fn(), location: { replace: vi.fn(url => { authorizationUrl = new URL(url) }) } }
    const win = {
      location: { origin: 'https://notes.example' }, open: vi.fn(() => popup),
      addEventListener: vi.fn((type, listener) => { receive = listener }), removeEventListener: vi.fn(),
    }
    const fetch = vi.fn(async () => new Response(JSON.stringify({ access_token: 'access', refresh_token: 'refresh', account_id: 'dbid:me' })))
    const { authorizeDropbox } = await import('./dropboxauth.js')
    const result = authorizeDropbox('app-key', { windowImpl: win, fetchImpl: fetch })
    await vi.waitFor(() => expect(authorizationUrl).toBeDefined())
    const send = (data = {}, origin = win.location.origin, source = popup) => receive({
      origin, source, data: { type: 'dropbox-oauth', state: authorizationUrl.searchParams.get('state'), code: 'code', ...data },
    })
    return { result, send, fetch, win, popup, authorizationUrl }
  }

  it('checks origin, window and state before exchanging a PKCE code', async () => {
    const flow = await start()
    flow.send({}, 'https://other.example')
    flow.send({}, undefined, {})
    flow.send({ state: 'wrong' })
    expect(flow.fetch).not.toHaveBeenCalled()
    await flow.send()
    await expect(flow.result).resolves.toEqual({ appKey: 'app-key', accessToken: 'access', refreshToken: 'refresh', accountId: 'dbid:me' })
    const body = flow.fetch.mock.calls[0][1].body
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body.get('code_verifier'))))
    const challenge = btoa(String.fromCharCode(...digest)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    expect(flow.authorizationUrl.searchParams.get('code_challenge')).toBe(challenge)
    expect(flow.authorizationUrl.searchParams.get('token_access_type')).toBe('offline')
    expect(body.get('redirect_uri')).toBe('https://notes.example/dropbox-callback.html')
    expect(body.has('client_secret')).toBe(false)
    expect(flow.win.removeEventListener).toHaveBeenCalled()
  })

  it('handles declined authorization without exchanging a code', async () => {
    const flow = await start()
    const rejected = expect(flow.result).rejects.toThrow('denied')
    await flow.send({ error: 'access_denied', code: null })
    await rejected
    expect(flow.fetch).not.toHaveBeenCalled()
  })

  it('reports popup blocking', async () => {
    const { authorizeDropbox } = await import('./dropboxauth.js')
    await expect(authorizeDropbox('app', { windowImpl: { open: () => null } })).rejects.toThrow('popups')
  })
})
