<template>
  <div class="sync-config">
    <div v-if="!cfg.editable" class="setting-row">
      <span class="setting-row-label">{{ t('settings.syncConfigReadOnly') }}</span>
    </div>

    <label class="setting-row sync-field">
      <span class="setting-row-label">{{ t('settings.syncProvider') }}</span>
      <select v-model="cfg.provider" class="input input-select" :disabled="!cfg.editable || actionBusy" data-testid="sync-provider">
        <option value="s3">{{ t('settings.syncProviderS3') }}</option>
        <option value="webdav">{{ t('settings.syncProviderWebDAV') }}</option>
        <option value="dropbox">{{ t('settings.syncProviderDropbox') }}</option>
      </select>
    </label>

    <template v-if="cfg.provider === 's3'">
    <label class="setting-row sync-field">
      <span class="setting-row-label">Endpoint</span>
      <input v-model.trim="cfg.endpoint" type="text" class="input input-select" placeholder="https://s3.example.com" :disabled="!cfg.editable" />
    </label>
    <label class="setting-row sync-field">
      <span class="setting-row-label">Bucket</span>
      <input v-model.trim="cfg.bucket" type="text" class="input input-select" :disabled="!cfg.editable" />
    </label>
    <label class="setting-row sync-field">
      <span class="setting-row-label label-with-tip">
        Access Key
        <InfoTooltip
          :text="isLocalBuild ? t('settings.syncCredentialWarning') : t('settings.syncServerCredentialWarning')"
          :label="isLocalBuild ? t('settings.syncCredentialWarning') : t('settings.syncServerCredentialWarning')"
        />
      </span>
      <span class="secret-input">
        <input
          v-model.trim="cfg.accessKey"
          type="text"
          class="input input-select secret-masked"
          :class="{ 'secret-visible': showSecrets }"
          autocomplete="off"
          spellcheck="false"
          :disabled="!cfg.editable"
        />
        <button
          type="button"
          class="secret-toggle"
          :disabled="!cfg.editable"
          :aria-label="showSecrets ? t('settings.secretHide') : t('settings.secretShow')"
          @click="showSecrets = !showSecrets"
        >
          <span class="material-icons-outlined">{{ showSecrets ? 'visibility_off' : 'visibility' }}</span>
        </button>
      </span>
    </label>
    <label class="setting-row sync-field">
      <span class="setting-row-label">Secret Key</span>
      <span class="secret-input">
        <input
          v-model.trim="cfg.secretKey"
          type="text"
          class="input input-select secret-masked"
          :class="{ 'secret-visible': showSecrets }"
          autocomplete="off"
          spellcheck="false"
          :placeholder="cfg.configured ? t('settings.syncSecretUnchanged') : ''"
          :disabled="!cfg.editable"
        />
        <button
          type="button"
          class="secret-toggle"
          :disabled="!cfg.editable"
          :aria-label="showSecrets ? t('settings.secretHide') : t('settings.secretShow')"
          @click="showSecrets = !showSecrets"
        >
          <span class="material-icons-outlined">{{ showSecrets ? 'visibility_off' : 'visibility' }}</span>
        </button>
      </span>
    </label>

    <details class="sync-advanced">
      <summary>
        <span class="material-icons-outlined sync-advanced-icon" aria-hidden="true">tune</span>
        <span>{{ t('settings.syncAdvanced') }}</span>
        <span class="material-icons-outlined details-caret" aria-hidden="true">expand_more</span>
      </summary>
      <div class="sync-advanced-body">
        <label class="setting-row sync-field">
          <span class="setting-row-label">Region</span>
          <input v-model.trim="cfg.region" type="text" class="input input-select" placeholder="us-east-1" :disabled="!cfg.editable" />
        </label>
        <label class="setting-row sync-field">
          <span class="setting-row-label">Prefix</span>
          <input v-model.trim="cfg.prefix" type="text" class="input input-select" :disabled="!cfg.editable" />
        </label>
        <label class="setting-row">
          <span class="setting-row-label">{{ t('settings.syncConfigForcePathStyle') }}</span>
          <input v-model="cfg.forcePathStyle" type="checkbox" class="input-checkbox" :disabled="!cfg.editable" />
        </label>
      </div>
    </details>
    </template>

    <template v-else-if="cfg.provider === 'webdav'">
      <label class="setting-row sync-field">
        <span class="setting-row-label">Endpoint</span>
        <input v-model.trim="cfg.endpoint" type="text" class="input input-select" placeholder="https://dav.example.com/remote.php/dav/files/user" :disabled="!cfg.editable" />
      </label>
      <label class="setting-row sync-field">
        <span class="setting-row-label">{{ t('settings.syncUsername') }}</span>
        <input v-model.trim="cfg.username" type="text" class="input input-select" autocomplete="off" :disabled="!cfg.editable" />
      </label>
      <label class="setting-row sync-field">
        <span class="setting-row-label">{{ t('settings.syncPassword') }}</span>
        <span class="secret-input">
          <input v-model="cfg.password" type="text" class="input input-select secret-masked" :class="{ 'secret-visible': showSecrets }" autocomplete="off" spellcheck="false" :placeholder="cfg.configured ? t('settings.syncSecretUnchanged') : ''" :disabled="!cfg.editable" />
          <button type="button" class="secret-toggle" :disabled="!cfg.editable" :aria-label="showSecrets ? t('settings.secretHide') : t('settings.secretShow')" @click="showSecrets = !showSecrets">
            <span class="material-icons-outlined">{{ showSecrets ? 'visibility_off' : 'visibility' }}</span>
          </button>
        </span>
      </label>
    </template>

    <template v-else-if="cfg.provider === 'dropbox'">
      <label class="setting-row sync-field">
        <span class="setting-row-label">{{ t('settings.syncRootPath') }}</span>
        <input v-model.trim="cfg.rootPath" type="text" class="input input-select" placeholder="/MemoDump" :disabled="!cfg.editable || actionBusy" />
      </label>
      <label class="setting-row sync-field">
        <span class="setting-row-label">{{ t('settings.syncAppKey') }}</span>
        <input v-model.trim="cfg.appKey" type="text" class="input input-select" autocomplete="off" :disabled="!cfg.editable || actionBusy" />
      </label>
      <div class="setting-row sync-metadata-row">
        <span class="setting-row-label">{{ t('settings.syncDropboxRedirect') }}</span>
        <code class="sync-field-value">{{ dropboxRedirectUri }}</code>
      </div>
      <div v-if="cfg.accountId" class="setting-row">
        <span class="setting-row-label">{{ t('settings.syncAccountId') }}</span>
        <span>{{ cfg.accountId }}</span>
      </div>
    </template>

    <details v-if="isLocalBuild && cfg.provider === 's3'" class="cors-template">
      <summary>
        <span class="material-icons-outlined cors-template-icon" aria-hidden="true">dns</span>
        <span>{{ t('settings.syncCorsTemplate') }}</span>
        <span class="material-icons-outlined details-caret" aria-hidden="true">expand_more</span>
      </summary>
      <pre class="cors-template-code">{{ syncCorsTemplate }}</pre>
      <p class="cors-template-warning">{{ t('settings.syncCorsHint') }}</p>
    </details>

    <div class="setting-row sync-action-row">
      <span class="setting-row-label"></span>
      <div class="sync-actions">
        <button
          v-if="cfg.provider === 'dropbox'"
          type="button"
          class="btn btn-sm btn-outline"
          data-testid="dropbox-authorize"
          :disabled="!cfg.editable || !cfg.appKey || actionBusy"
          @click="$emit('authorize-dropbox')"
        >
          {{ t('settings.syncDropboxAuthorize') }}
        </button>
        <button
          type="button"
          class="btn btn-sm btn-primary"
          data-testid="sync-connect"
          :disabled="actionBusy || !connectReady"
          @click="$emit('connect')"
        >
          {{ actionBusy ? t('settings.syncConnecting') : state.connection ? t('settings.syncReconnect') : t('settings.syncConnect') }}
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useI18n } from '../../i18n'
import InfoTooltip from '../InfoTooltip.vue'
import { isLocalBuild } from '../../composables/runtime'

const props = defineProps({
  state: { type: Object, required: true },
  cfg: { type: Object, required: true },
  actionBusy: Boolean,
})
defineEmits(['connect', 'authorize-dropbox'])
const showSecrets = defineModel('showSecrets', { type: Boolean })

const { t } = useI18n()
const dropboxRedirectUri = isLocalBuild ? `${window.location.origin}/dropbox-callback.html` : 'http://localhost:53682/dropbox/callback'

const syncCorsTemplate = `[
  {
    "AllowedOrigins": ["<app origin>"],
    "AllowedMethods": ["PUT", "GET", "HEAD", "DELETE"],
    "AllowedHeaders": ["Authorization", "Content-Type", "x-amz-*", "If-Match", "If-None-Match"],
    "ExposeHeaders": ["ETag", "Retry-After"],
    "MaxAgeSeconds": 3000
  }
]`

const connectReady = computed(() => {
  const { cfg } = props
  if (!cfg.editable) return cfg.configured
  if (cfg.provider === 'webdav') return Boolean(cfg.endpoint && (!cfg.username || cfg.password || cfg.configured))
  if (cfg.provider === 'dropbox') return Boolean(cfg.accountId && (cfg.accessToken || (cfg.appKey && cfg.refreshToken) || cfg.configured))
  return Boolean(cfg.endpoint && cfg.bucket && cfg.accessKey && (cfg.secretKey || cfg.configured))
})
</script>

<style scoped src="./sync-controls.css"></style>

<style scoped>
.label-with-tip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.sync-config { margin: 0; }
.sync-metadata-row { gap: 12px; }
.secret-input {
  position: relative;
  display: inline-flex;
  align-items: center;
}
.secret-input .input { padding-right: 30px; }
/* Masked secret fields are type=text (so the browser never offers to save an
   S3 key as a password); CSS masks the glyphs instead of type=password. */
.secret-masked { -webkit-text-security: disc; }
.secret-visible { -webkit-text-security: none; }
.secret-toggle {
  position: absolute;
  right: 4px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  border-radius: 50%;
  color: var(--text-muted);
  background: transparent;
}
.secret-toggle:hover:not(:disabled) { color: var(--primary-dark); background: var(--primary-bg); }
.secret-toggle:disabled { cursor: default; opacity: 0.5; }
.secret-toggle .material-icons-outlined { font-size: 16px; }
.sync-advanced {
  margin: 0 0 14px;
  color: var(--text-secondary);
  font-size: 12px;
  line-height: 1.6;
}
.sync-advanced summary {
  display: flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  list-style: none;
  color: var(--text-secondary);
  font-weight: 500;
}
.sync-advanced summary::-webkit-details-marker { display: none; }
.sync-advanced-icon { font-size: 16px; }
.details-caret {
  margin-left: auto;
  color: var(--text-muted);
  font-size: 18px;
  transition: transform 0.15s ease;
}
.sync-advanced[open] .details-caret,
.cors-template[open] .details-caret { transform: rotate(180deg); }
.sync-advanced-body { padding-top: 12px; }
.input-checkbox {
  appearance: none;
  -webkit-appearance: none;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  flex-shrink: 0;
  border: 1.5px solid var(--border);
  border-radius: 5px;
  background: var(--bg-card);
  cursor: pointer;
}
.input-checkbox:hover:not(:disabled) { border-color: var(--primary); }
.input-checkbox:checked { border-color: var(--primary); background: var(--primary); }
.input-checkbox:checked::after {
  content: '';
  width: 8px;
  height: 4px;
  border-left: 2px solid #fff;
  border-bottom: 2px solid #fff;
  transform: rotate(-45deg) translateY(-1px);
}
.input-checkbox:disabled { opacity: 0.5; cursor: default; }
.cors-template {
  margin: 8px 0 14px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-secondary);
}
.cors-template summary {
  display: flex;
  align-items: center;
  gap: 6px;
  cursor: pointer;
  list-style: none;
  font-weight: 500;
  color: var(--text-secondary);
}
.cors-template summary::-webkit-details-marker { display: none; }
.cors-template-icon { font-size: 16px; }
.cors-template-code {
  margin: 8px 0 0;
  padding: 8px 10px;
  background: var(--bg-sidebar);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  font-family: var(--editor-font-monospace);
  font-size: 11px;
  line-height: 1.5;
  overflow-x: auto;
  white-space: pre;
}
.cors-template-warning { margin: 6px 0 0; color: var(--text-muted); }
.sync-action-row { margin-top: 2px; }
</style>
