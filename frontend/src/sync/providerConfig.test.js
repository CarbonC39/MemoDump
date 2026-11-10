// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { saveSyncConfig, getSyncConfig, testSyncConfig, _resetService } from './browserService'
import { WebDAVStore } from './webdavstore'
import { DropboxStore } from './dropboxstore'

beforeEach(() => { localStorage.clear(); _resetService() })
afterEach(() => vi.restoreAllMocks())
const capabilities = { conditionalWrites: true, pagedListing: true }

describe('sync provider configuration wiring', () => {
  it('persists and probes a WebDAV destination through its actual provider', async () => {
    const probe = vi.spyOn(WebDAVStore.prototype, 'test').mockResolvedValue({ capabilities })
    await saveSyncConfig({ provider: 'webdav', endpoint: 'https://dav.example.test/notes', username: 'alice', password: 'secret' })
    expect(getSyncConfig()).toMatchObject({ provider: 'webdav', username: 'alice' })
    _resetService()
    expect(getSyncConfig().provider).toBe('webdav')
    expect((await testSyncConfig(getSyncConfig())).ok).toBe(true)
    expect(probe).toHaveBeenCalledOnce()
  })

  it('retains refresh credentials without serializing an in-memory token source', async () => {
    const probe = vi.spyOn(DropboxStore.prototype, 'test').mockResolvedValue({ capabilities })
    await saveSyncConfig({ provider: 'dropbox', accountId: 'dbid:account', rootPath: '/MemoDump', appKey: 'app', refreshToken: 'refresh' })
    const stored = JSON.parse(localStorage.getItem('memodump_sync_config'))
    expect(stored.tokenSource).toBeUndefined()
    _resetService()
    expect(getSyncConfig()).toMatchObject({ provider: 'dropbox', refreshToken: 'refresh' })
    expect((await testSyncConfig(getSyncConfig())).ok).toBe(true)
    expect(probe).toHaveBeenCalledOnce()
  })
})
