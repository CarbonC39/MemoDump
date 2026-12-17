<template>
  <div class="waterfall-view">
    <div v-if="notes.length === 0" class="empty-state-big">
      <AppIcon name="description" :size="56" class="empty-icon" />
      <p>{{ t('notes.noNotes') }}</p>
    </div>
    <NoteWaterfall
      v-else
      :notes="notes"
      :hovered-note-path="hoveredNotePath"
      :selection-mode="selectionMode"
      :selected-paths="selectedPaths"
      @dragstart="(...args) => $emit('dragstart', ...args)"
      @contextmenu="(...args) => $emit('contextmenu', ...args)"
      @update:hovered-note-path="$emit('update:hovered-note-path', $event)"
      @open-preview="$emit('open-preview', $event)"
      @toggle-select="$emit('toggle-select', $event)"
      @tag-click="$emit('tag-click', $event)"
    />
    <div v-if="hasMore" class="load-more-row">
      <button class="btn btn-ghost" :disabled="loadingMore" @click="$emit('load-more')">
        {{ loadingMore ? t('notes.loading') : t('notes.loadMore') }}
      </button>
    </div>
  </div>
</template>

<script setup>
import { useI18n } from '../i18n'
import AppIcon from './AppIcon.vue'
import NoteWaterfall from './NoteWaterfall.vue'

defineProps({
  notes: { type: Array, default: () => [] },
  hoveredNotePath: { type: String, default: null },
  hasMore: { type: Boolean, default: false },
  loadingMore: { type: Boolean, default: false },
  selectionMode: { type: Boolean, default: false },
  selectedPaths: { type: Object, default: null },
})
defineEmits(['dragstart', 'contextmenu', 'update:hovered-note-path', 'load-more', 'open-preview', 'toggle-select', 'tag-click'])

const { t } = useI18n()
</script>

<style scoped>
.waterfall-view {
  padding: 20px 24px;
}
.empty-state-big {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 80px 20px;
  color: var(--text-muted);
  gap: 12px;
}
.empty-state-big p { font-size: 14px; }
.empty-icon {
  color: var(--border);
}

@media (max-width: 768px) {
  .waterfall-view { padding: 10px 12px; }
}
</style>
