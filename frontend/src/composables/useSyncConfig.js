// Note-sync configuration. The form values live in a reactive module store; the
// backend depends on the runtime: the Pure frontend/PWA build persists them in
// browser localStorage through the in-page service (plaintext-credential
// warning), while the Wails desktop persists them server-side through the
// /api/sync/config endpoints (the secretKey is never returned to the browser).
import { authorizeDropbox } from '../sync/dropboxauth.js'
import { reactive } from 'vue'
import apiClient from '../api'
import { cloudSyncAvailable, isLocalBuild } from './runtime'
import { getSyncConfig, saveSyncConfig, testSyncConfig } from '../sync/browserService.js'

const state = reactive({
  provider: 's3',
  endpoint: '',
  region: 'us-east-1',
  bucket: '',
  prefix: '',
  accessKey: '',
  secretKey: '',
  forcePathStyle: true,
  username: '',
  password: '',
  rootPath: '',
  accountId: '',
  accessToken: '',
  appKey: '',
  refreshToken: '',
  configured: false,
  editable: true,
})

function applyServer(d) {
  state.provider = d.provider || 's3'
  state.endpoint = d.endpoint || ''
  state.region = d.region || 'us-east-1'
  state.bucket = d.bucket || ''
  state.prefix = d.prefix || ''
  state.accessKey = d.accessKey || ''
  state.secretKey = '' // the server never returns the secretKey
  state.forcePathStyle = d.forcePathStyle !== false
  state.username = d.username || ''
  state.password = ''
  state.rootPath = d.rootPath || ''
  state.accountId = d.accountId || ''
  state.accessToken = ''
  state.appKey = d.appKey || ''
  state.refreshToken = ''
  state.configured = !!d.configured
  state.editable = d.editable !== false
}

export async function initSyncConfig() {
  // A runtime without cloud sync (CLI Web server) has no sync configuration.
  if (!cloudSyncAvailable()) return
  if (isLocalBuild) {
    Object.assign(state, getSyncConfig())
    state.configured = configuredFor(state)
    state.editable = true
  } else {
    try {
      const { data } = await apiClient.syncConfigGet()
      applyServer(data || {})
    } catch (_) {
      // A pre-login 401 redirects to Login; leave initialization retryable.
    }
  }
}

function configuredFor(cfg) {
  if (cfg.provider === 'webdav') return Boolean(cfg.endpoint && (!cfg.username || cfg.password))
  if (cfg.provider === 'dropbox') return Boolean(cfg.accountId && (cfg.accessToken || (cfg.appKey && cfg.refreshToken)))
  return Boolean(cfg.endpoint && cfg.bucket && cfg.accessKey && cfg.secretKey)
}

export function getSyncConfigState() {
  return state
}

export function isSyncConfigEditable() {
  return state.editable
}

export function configSnapshot() {
  return {
    provider: state.provider,
    endpoint: state.endpoint,
    region: state.region,
    bucket: state.bucket,
    prefix: state.prefix,
    accessKey: state.accessKey,
    secretKey: state.secretKey,
    forcePathStyle: state.forcePathStyle,
    username: state.username,
    password: state.password,
    rootPath: state.rootPath,
    accountId: state.accountId,
    accessToken: state.accessToken,
    appKey: state.appKey,
    refreshToken: state.refreshToken,
  }
}

export async function saveConfig() {
  if (isLocalBuild) return saveSyncConfig(configSnapshot())
  const { data } = await apiClient.syncConfigSave(configSnapshot())
  applyServer(data)
  return { ok: true }
}

export async function testConfig() {
  if (isLocalBuild) return testSyncConfig(configSnapshot())
  const { data } = await apiClient.syncConfigTest(configSnapshot())
  return data
}

export async function authorizeDropboxConfig() {
  const appKey = state.appKey.trim()
  const rootPath = state.rootPath
  if (isLocalBuild) {
    const credentials = await authorizeDropbox(appKey)
    await saveSyncConfig({ provider: 'dropbox', rootPath, ...credentials })
    await initSyncConfig()
  } else {
    applyServer(await window.go.main.App.AuthorizeDropbox(appKey, rootPath))
  }
}
