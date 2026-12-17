<template>
  <div v-if="syncBar && syncChangedNotice" class="sync-changed-notice" role="status">
    <span>{{ syncChangedNotice }}</span>
    <button
      type="button"
      class="btn btn-sm"
      :title="t('actions.close')"
      :aria-label="t('actions.close')"
      @click="$emit('dismiss-sync')"
    >✕</button>
  </div>
  <template v-if="!syncBar">
    <!-- Draft Restored Banner -->
    <div v-if="showDraftRestoredBanner" class="draft-banner">
      <AppIcon name="restore" :size="18" />
      <span>{{ t('notes.draftRestored') }}</span>
      <button
        type="button"
        class="draft-banner-close"
        :title="t('actions.close')"
        :aria-label="t('actions.close')"
        @click="$emit('dismiss-draft')"
      >
        <AppIcon name="close" :size="16" />
      </button>
    </div>

    <div v-if="mediaNotice" class="draft-banner media-notice" role="status">
      <AppIcon name="image_not_supported" :size="18" />
      <span>{{ t('media.' + mediaNotice.code) }}</span>
      <button
        type="button"
        class="draft-banner-close"
        :title="t('actions.close')"
        :aria-label="t('actions.close')"
        @click="$emit('dismiss-media')"
      >
        <AppIcon name="close" :size="16" />
      </button>
    </div>

    <div v-if="pendingImageCount > 0" class="draft-banner media-pending" role="status">
      <AppIcon name="cloud_upload" :size="18" />
      <span>{{ pendingImageCount }} {{ t('media.pendingImages') }}</span>
      <button class="draft-banner-action" :disabled="mediaRetrying" @click="$emit('retry-pending-images')">
        {{ mediaRetrying ? t('media.retrying') : t('media.retry') }}
      </button>
      <button class="draft-banner-action" @click="$emit('open-image-settings')">
        {{ t('media.openSettings') }}
      </button>
    </div>

    <ToastHost />
  </template>
</template>

<script setup>
import { useI18n } from '../i18n'
import AppIcon from './AppIcon.vue'
import ToastHost from './ToastHost.vue'

defineProps({
  syncBar: Boolean,
  syncChangedNotice: String,
  showDraftRestoredBanner: Boolean,
  mediaNotice: Object,
  pendingImageCount: { type: Number, default: 0 },
  mediaRetrying: Boolean,
})
defineEmits([
  'dismiss-sync', 'dismiss-draft', 'dismiss-media',
  'retry-pending-images', 'open-image-settings',
])

const { t } = useI18n()
</script>

<style scoped>
.sync-changed-notice {
  display: flex;
  align-items: center;
  gap: 12px;
  justify-content: space-between;
  padding: 8px 16px;
  font-size: 13px;
  background: var(--bg-card);
  border-bottom: 1px solid var(--border);
  color: var(--text-secondary);
}

/* Draft Restored Banner */
.draft-banner {
  position: fixed;
  bottom: calc(16px + env(safe-area-inset-bottom, 0px));
  left: 50%;
  transform: translateX(-50%);
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  background: var(--primary-dark, #3a6bc4);
  color: var(--on-accent);
  padding: 10px 16px;
  border-radius: 10px;
  font-size: 13px;
  box-shadow: 0 4px 16px rgba(0,0,0,0.18);
  z-index: 2000;
  max-width: calc(100vw - 32px);
}
.draft-banner-close {
  background: none;
  border: none;
  color: var(--on-accent);
  cursor: pointer;
  padding: 0;
  margin-left: 4px;
  display: flex;
  align-items: center;
  opacity: 0.8;
}
.draft-banner-close:hover { opacity: 1; }

.media-notice { bottom: calc(64px + env(safe-area-inset-bottom, 0px)); }
.media-pending { bottom: calc(64px + env(safe-area-inset-bottom, 0px)); }
.media-notice + .media-pending { bottom: calc(116px + env(safe-area-inset-bottom, 0px)); }
.draft-banner-action {
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  font-weight: 600;
  cursor: pointer;
  padding: 2px 4px;
  text-decoration: underline;
  text-underline-offset: 2px;
}
.draft-banner-action:disabled { cursor: default; opacity: 0.6; }
</style>
