<template>
  <div class="settings-section">
    <div class="settings-section-header-row">
      <button
        type="button"
        class="settings-section-title-btn"
        :aria-expanded="imageSectionOpen"
        @click="imageSectionOpen = !imageSectionOpen"
      >
        <h3>{{ t('settings.imageSection') }}</h3>
      </button>
      <InfoTooltip v-if="['s3', 'webdav'].includes(imageDraft.provider)" class="image-heading-tip" :text="t('settings.imagePrivacyWarning')" :label="t('settings.imagePrivacyWarning')" />
      <button
        type="button"
        class="settings-section-header"
        :aria-expanded="imageSectionOpen"
        @click="imageSectionOpen = !imageSectionOpen"
      >
        <span class="image-mode-summary">{{ imageModeSummary }}</span>
        <span class="material-icons-outlined settings-caret" :class="{ open: imageSectionOpen }">expand_more</span>
      </button>
    </div>

    <div v-show="imageSectionOpen" class="settings-image-body">
      <div v-if="!isLocalImageBuild && !imageSettings.editable" class="setting-row">
        <span class="setting-row-label">{{ t('settings.imageReadOnlySource') }}</span>
      </div>

      <div class="setting-row">
        <span class="setting-row-label">{{ t('settings.imageProvider') }}</span>
        <select
          class="input input-select"
          :value="imageDraft.provider"
          :disabled="!isLocalImageBuild && !imageSettings.editable"
          @change="imageDraft.provider = $event.target.value"
        >
          <option v-if="isLocalImageBuild" value="off">{{ t('settings.imageProviderOff') }}</option>
          <option v-else value="local">{{ t('settings.imageProviderLocal') }}</option>
          <option value="s3">{{ t('settings.imageProviderS3') }}</option>
          <option value="webdav">WebDAV</option>
        </select>
      </div>

      <template v-if="imageDraft.provider === 'webdav'">
        <div class="setting-row"><label class="setting-row-label" for="image-webdav-url">WebDAV URL</label><input id="image-webdav-url" class="input input-select" v-model.trim="imageDraft.endpoint" :disabled="!isLocalImageBuild && !imageSettings.editable" /></div>
        <div class="setting-row"><label class="setting-row-label" for="image-webdav-folder">{{ t('settings.remoteFolder') }}</label><input id="image-webdav-folder" class="input input-select" v-model.trim="imageDraft.prefix" :disabled="!isLocalImageBuild && !imageSettings.editable" /></div>
        <div class="setting-row"><label class="setting-row-label" for="image-webdav-public">Public URL</label><input id="image-webdav-public" class="input input-select" v-model.trim="imageDraft.publicBaseUrl" :disabled="!isLocalImageBuild && !imageSettings.editable" /></div>
        <div class="setting-row"><label class="setting-row-label" for="image-webdav-user">{{ t('settings.username') }}</label><input id="image-webdav-user" class="input input-select" v-model.trim="imageDraft.username" autocomplete="off" :disabled="!isLocalImageBuild && !imageSettings.editable" /></div>
        <div class="setting-row"><label class="setting-row-label" for="image-webdav-password">{{ t('settings.password') }}</label><input id="image-webdav-password" class="input input-select" type="password" v-model="imageDraft.password" autocomplete="new-password" :placeholder="imageSettings.configured ? t('settings.imageSecretUnchanged') : ''" :disabled="!isLocalImageBuild && !imageSettings.editable" /></div>
      </template>

      <template v-if="imageDraft.provider === 's3'">
        <div class="setting-row">
          <span class="setting-row-label">Endpoint</span>
          <input type="text" class="input input-select" v-model.trim="imageDraft.endpoint"
                 :disabled="!isLocalImageBuild && !imageSettings.editable" />
        </div>
        <div class="setting-row">
          <span class="setting-row-label">Region</span>
          <input type="text" class="input input-select" v-model.trim="imageDraft.region"
                 :disabled="!isLocalImageBuild && !imageSettings.editable"
                 placeholder="us-east-1" />
        </div>
        <div class="setting-row">
          <span class="setting-row-label">Bucket</span>
          <input type="text" class="input input-select" v-model.trim="imageDraft.bucket"
                 :disabled="!isLocalImageBuild && !imageSettings.editable" />
        </div>
        <div class="setting-row">
          <span class="setting-row-label">Prefix</span>
          <input type="text" class="input input-select" v-model.trim="imageDraft.prefix"
                 :disabled="!isLocalImageBuild && !imageSettings.editable" />
        </div>
        <div class="setting-row">
          <span class="setting-row-label label-with-tip">
            Public URL
            <InfoTooltip :text="t('settings.imagePublicReadHelp')" :label="t('settings.imagePublicReadHelp')" />
          </span>
          <input type="text" class="input input-select" v-model.trim="imageDraft.publicBaseUrl"
                 :disabled="!isLocalImageBuild && !imageSettings.editable"
                 placeholder="https://cdn.example.com/images" />
        </div>
        <div class="setting-row">
          <span class="setting-row-label label-with-tip">
            Access Key
            <InfoTooltip v-if="isLocalImageBuild" :text="t('settings.imageLocalStorageWarning')" :label="t('settings.imageLocalStorageWarning')" />
          </span>
          <span class="secret-input">
            <input
              type="text"
              class="input input-select secret-masked"
              :class="{ 'secret-visible': showSecrets }"
              autocomplete="off"
              spellcheck="false"
              v-model.trim="imageDraft.accessKey"
              :disabled="!isLocalImageBuild && !imageSettings.editable"
            />
            <button type="button" class="secret-toggle" :disabled="!isLocalImageBuild && !imageSettings.editable"
                    @click="showSecrets = !showSecrets"
                    :aria-label="showSecrets ? t('settings.secretHide') : t('settings.secretShow')">
              <span class="material-icons-outlined">{{ showSecrets ? 'visibility_off' : 'visibility' }}</span>
            </button>
          </span>
        </div>
        <div class="setting-row">
          <span class="setting-row-label">Secret Key</span>
          <span class="secret-input">
            <input
              type="text"
              class="input input-select secret-masked"
              :class="{ 'secret-visible': showSecrets }"
              autocomplete="off"
              spellcheck="false"
              v-model.trim="imageDraft.secretKey"
              :placeholder="imageSettings.configured ? t('settings.imageSecretUnchanged') : ''"
              :disabled="!isLocalImageBuild && !imageSettings.editable"
            />
            <button type="button" class="secret-toggle" :disabled="!isLocalImageBuild && !imageSettings.editable"
                    @click="showSecrets = !showSecrets"
                    :aria-label="showSecrets ? t('settings.secretHide') : t('settings.secretShow')">
              <span class="material-icons-outlined">{{ showSecrets ? 'visibility_off' : 'visibility' }}</span>
            </button>
          </span>
        </div>
        <div class="setting-row">
          <span class="setting-row-label">{{ t('settings.imageForcePathStyle') }}</span>
          <input type="checkbox" class="input-checkbox" v-model="imageDraft.forcePathStyle"
                 :disabled="!isLocalImageBuild && !imageSettings.editable" />
        </div>
      </template>
      <div class="setting-row" v-if="!isLocalImageBuild && imageDraft.provider !== 'webdav'">
        <span class="setting-row-label">{{ t('settings.imageCleanup') }}</span>
          <input
            type="checkbox"
            class="input-checkbox"
            :checked="imageDraft.cleanupEnabled"
            :disabled="!imageSettings.editable"
            @change="onCleanupToggle"
          />
        </div>
        <div v-if="cleanupConfirmOpen" class="cleanup-confirm">
          <p class="cleanup-confirm-text">
            {{ t('settings.imageCleanupWarning') }}
            <strong>{{ t('settings.imageCleanupWarningRisk') }}</strong>
            {{ t('settings.imageCleanupWarningDedicated') }}
          </p>
          <div class="image-actions">
            <button class="btn btn-sm btn-primary" @click="confirmCleanupEnable">{{ t('settings.imageCleanupConfirm') }}</button>
            <button class="btn btn-sm btn-outline" @click="cleanupConfirmOpen = false">{{ t('modals.cancel') }}</button>
          </div>
        </div>
        <p v-if="cleanupSaveMessage" class="cleanup-save-status" :class="{ 'cleanup-save-error': cleanupSaveError }">
          {{ cleanupSaveMessage }}
        </p>
        <template v-if="['s3', 'webdav'].includes(imageDraft.provider)">
          <div class="setting-row">
            <span class="setting-row-label"></span>
            <div class="image-actions">
              <button class="btn btn-sm btn-outline" :disabled="imageBusy" @click="onTestImageConnection">
                <span v-if="imageBusy === 'test'" class="spinner spinner-sm" aria-hidden="true"></span>
                <span v-else class="material-icons-outlined image-btn-icon" aria-hidden="true">wifi_tethering</span>
                {{ imageBusy === 'test' ? t('settings.imageTesting') : t('settings.imageTestConnection') }}
              </button>
              <button class="btn btn-sm btn-primary" :disabled="imageBusy" @click="onSaveImageConfig">
                <span v-if="imageBusy === 'save'" class="spinner spinner-sm" aria-hidden="true"></span>
                {{ imageBusy === 'save' ? t('settings.imageSaving') : t('settings.imageSave') }}
              </button>
            </div>
          </div>
          <div v-if="imageBusy === 'test'" class="image-status image-status-loading" role="status">
            <span class="spinner" aria-hidden="true"></span>
            <span>{{ t('settings.imageTesting') }}</span>
          </div>
          <div v-else-if="imageFormMessage" class="image-status" :class="imageFormError ? 'image-status-error' : 'image-status-ok'" role="status">
            <span class="material-icons-outlined image-status-icon" aria-hidden="true">{{ imageFormError ? 'error' : 'check_circle' }}</span>
            <span>{{ imageFormMessage }}</span>
          </div>
          <details v-if="imageDraft.provider === 's3'" class="cors-template">
            <summary>
              <span class="material-icons-outlined cors-template-icon" aria-hidden="true">dns</span>
              {{ t('settings.imageCorsTemplate') }}
              <span class="cors-template-note">{{ t('settings.imageCorsHint') }}</span>
            </summary>
            <pre class="cors-template-code">{{ corsTemplate }}</pre>
            <p v-if="!isLocalImageBuild" class="cors-template-warning">{{ t('settings.imageCorsNotNeeded') }}</p>
          </details>
        </template>
    </div>
  </div>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from '../../i18n'
import {
  getImageSettings,
  saveImageConfig,
  testImageConnection,
  isLocalBuild as isLocalImageBuild,
} from '../../composables/useImageSettings'
import InfoTooltip from '../InfoTooltip.vue'

const { t } = useI18n()

const imageSettings = getImageSettings()
const imageSectionOpen = ref(false)
const imageBusy = ref(null)
const imageFormMessage = ref('')
const imageFormError = ref(false)
const imageDraft = reactive({
  provider: imageSettings.provider,
  endpoint: imageSettings.endpoint,
  region: imageSettings.region,
  bucket: imageSettings.bucket,
  prefix: imageSettings.prefix,
  publicBaseUrl: imageSettings.publicBaseUrl,
  accessKey: imageSettings.accessKey,
  secretKey: imageSettings.secretKey,
  username: imageSettings.username,
  password: imageSettings.password,
  forcePathStyle: imageSettings.forcePathStyle,
  cleanupEnabled: imageSettings.cleanupEnabled,
})
const cleanupConfirmOpen = ref(false)
const cleanupSaveMessage = ref('')
const cleanupSaveError = ref(false)
const showSecrets = ref(false)

const imageModeSummary = computed(() => {
  if (imageSettings.provider === 'webdav') return 'WebDAV'
  if (imageSettings.provider === 's3') {
    return imageSettings.bucket ? `S3: ${imageSettings.bucket}` : t('settings.imageProviderS3')
  }
  return isLocalImageBuild ? t('settings.imageProviderOff') : t('settings.imageProviderLocal')
})

// Bucket CORS reference for browser-direct uploads (pure-frontend build). The
// web/Wails builds upload through the server proxy, so this only matters there.
const corsTemplate = `[
  {
    "AllowedOrigins": ["<app origin>"],
    "AllowedMethods": ["PUT", "POST", "GET", "HEAD"],
    "AllowedHeaders": ["Content-Type", "x-amz-*"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3000
  }
]`

function syncImageDraft() {
  imageDraft.provider = imageSettings.provider
  imageDraft.endpoint = imageSettings.endpoint
  imageDraft.region = imageSettings.region
  imageDraft.bucket = imageSettings.bucket
  imageDraft.prefix = imageSettings.prefix
  imageDraft.publicBaseUrl = imageSettings.publicBaseUrl
  imageDraft.accessKey = imageSettings.accessKey
  imageDraft.secretKey = imageSettings.secretKey
  imageDraft.username = imageSettings.username
  imageDraft.password = imageSettings.password
  imageDraft.forcePathStyle = imageSettings.forcePathStyle
  imageDraft.cleanupEnabled = imageSettings.cleanupEnabled
}

// Keep the editable draft in sync with settings refreshes and successful saves.
watch(imageSettings, syncImageDraft, { deep: true })

function onCleanupToggle() {
  if (imageDraft.cleanupEnabled) {
    // Turning off is immediate; turning on requires the inline confirm.
    imageDraft.cleanupEnabled = false
    cleanupConfirmOpen.value = false
    // Local mode has no explicit save — the toggle persists itself.
    if (!['s3', 'webdav'].includes(imageDraft.provider)) saveCleanupConfig(false)
  } else {
    cleanupConfirmOpen.value = true
  }
}

function confirmCleanupEnable() {
  imageDraft.cleanupEnabled = true
  cleanupConfirmOpen.value = false
  if (!['s3', 'webdav'].includes(imageDraft.provider)) saveCleanupConfig(true)
}

// saveCleanupConfig persists the cleanup setting on its own (local mode has no
// Save button). In S3 mode the toggle is part of the form and saved with the
// "保存配置" button instead.
async function saveCleanupConfig(enabled) {
  cleanupSaveMessage.value = ''
  cleanupSaveError.value = false
  try {
    await saveImageConfig({
      provider: imageDraft.provider,
      endpoint: imageDraft.endpoint,
      region: imageDraft.region,
      bucket: imageDraft.bucket,
      prefix: imageDraft.prefix,
      publicBaseUrl: imageDraft.publicBaseUrl,
      accessKey: imageDraft.accessKey,
      secretKey: imageDraft.secretKey,
      username: imageDraft.username,
      password: imageDraft.password,
      forcePathStyle: imageDraft.forcePathStyle,
      cleanup: { enabled },
    })
    imageDraft.cleanupEnabled = enabled
    cleanupSaveMessage.value = t('settings.imageSaveOk')
  } catch (e) {
    cleanupSaveError.value = true
    cleanupSaveMessage.value = e?.response?.data?.error?.message || t('settings.imageSaveFail')
  }
}

async function onSaveImageConfig() {
  imageBusy.value = 'save'
  imageFormMessage.value = ''
  imageFormError.value = false
  try {
    await saveImageConfig({
      provider: imageDraft.provider,
      endpoint: imageDraft.endpoint,
      region: imageDraft.region,
      bucket: imageDraft.bucket,
      prefix: imageDraft.prefix,
      publicBaseUrl: imageDraft.publicBaseUrl,
      accessKey: imageDraft.accessKey,
      secretKey: imageDraft.secretKey,
      username: imageDraft.username,
      password: imageDraft.password,
      forcePathStyle: imageDraft.forcePathStyle,
      cleanup: { enabled: imageDraft.cleanupEnabled },
    })
    imageFormMessage.value = t('settings.imageSaveOk')
  } catch (e) {
    imageFormMessage.value = e?.response?.data?.error?.message || e?.response?.data?.error || t('settings.imageSaveFail')
    imageFormError.value = true
  } finally {
    imageBusy.value = null
  }
}

async function onTestImageConnection() {
  imageBusy.value = 'test'
  imageFormMessage.value = ''
  imageFormError.value = false
  try {
    const result = await testImageConnection({
      provider: imageDraft.provider,
      endpoint: imageDraft.endpoint,
      region: imageDraft.region,
      bucket: imageDraft.bucket,
      prefix: imageDraft.prefix,
      publicBaseUrl: imageDraft.publicBaseUrl,
      accessKey: imageDraft.accessKey,
      secretKey: imageDraft.secretKey,
      username: imageDraft.username,
      password: imageDraft.password,
      forcePathStyle: imageDraft.forcePathStyle,
    })
    imageFormMessage.value = result.warnings?.length
      ? `${t('settings.imageTestOk')} (${result.warnings.join('; ')})`
      : t('settings.imageTestOk')
  } catch (e) {
    imageFormMessage.value = e?.response?.data?.error?.message || e?.message || t('settings.imageTestFail')
    imageFormError.value = true
  } finally {
    imageBusy.value = null
  }
}
</script>

<style scoped>
/* ---- Image hosting section ---- */
.settings-section-header-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.settings-section-title-btn {
  flex-shrink: 0;
  display: flex;
  align-items: center;
  background: none;
  border: none;
  padding: 0;
  cursor: pointer;
  text-align: left;
}
.settings-section-title-btn h3 { margin: 0; }
.settings-section-header {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 10px;
  background: none;
  border: none;
  padding: 0;
  cursor: pointer;
  text-align: left;
}
.image-heading-tip { flex-shrink: 0; }
.image-mode-summary {
  flex: 1;
  color: var(--text-muted);
  font-size: 12px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.settings-caret {
  color: var(--text-muted);
  font-size: 18px;
  transition: transform 0.15s ease;
}
.settings-caret.open { transform: rotate(180deg); }
.settings-image-body { padding-top: 14px; }
.image-actions {
  display: flex;
  gap: 8px;
}
.label-with-tip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.cleanup-confirm {
  margin-top: 8px;
  padding: 10px 12px;
  background: var(--primary-bg);
  border: 1px solid var(--border);
  border-radius: var(--radius);
}
.cleanup-confirm-text {
  font-size: 12px;
  line-height: 1.6;
  color: var(--text-secondary);
  margin-bottom: 8px;
}
.cleanup-confirm-text strong {
  color: var(--text);
}
.cleanup-save-status {
  margin: 6px 0 0;
  font-size: 12px;
  line-height: 1.5;
  color: var(--text-muted);
}
.cleanup-save-status.cleanup-save-error { color: var(--danger); }

.image-status {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin-top: 8px;
  padding: 8px 10px;
  border-radius: var(--radius);
  font-size: 12px;
  line-height: 1.5;
  background: var(--bg-sidebar);
  color: var(--text-secondary);
}
.image-status-loading { color: var(--text-muted); }
.image-status-icon {
  flex-shrink: 0;
  font-size: 16px;
}
.image-status-ok { background: rgba(34, 197, 94, 0.1); }
.image-status-ok .image-status-icon { color: var(--success); }
.image-status-error { background: var(--danger-light); }
.image-status-error .image-status-icon { color: var(--danger); }

.spinner {
  display: inline-block;
  width: 12px;
  height: 12px;
  border: 2px solid currentColor;
  border-top-color: transparent;
  border-radius: 50%;
  animation: spin 0.7s linear infinite;
}
.spinner-sm { width: 10px; height: 10px; }
@keyframes spin { to { transform: rotate(360deg); } }

.image-btn-icon { font-size: 16px; }

.cors-template {
  margin-top: 8px;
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
.cors-template-note { color: var(--text-muted); font-weight: 400; }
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
.secret-toggle:hover:not(:disabled) {
  color: var(--primary-dark);
  background: var(--primary-bg);
}
.secret-toggle:disabled { cursor: default; opacity: 0.5; }
.secret-toggle .material-icons-outlined { font-size: 16px; }
</style>

<style scoped src="../settings-controls.css"></style>
