<template>
  <div class="search-results-view">
    <div class="search-inputs-wrap">
      <input
        ref="queryInput"
        class="input"
        :value="query"
        :placeholder="t('search.searchContent')"
        @input="updateQuery"
      />
      <input
        class="input"
        :value="tag"
        :placeholder="t('search.searchTags')"
        @input="updateTag"
      />
    </div>
    <div v-if="!query && !tag" class="empty-state-big">
      <AppIcon name="search" :size="48" class="empty-icon" />
      <p>{{ t('search.typeToSearch') }}</p>
    </div>
    <div v-else-if="notes.length === 0" class="empty-state-big">
      <AppIcon name="search_off" :size="48" class="empty-icon" />
      <p>{{ t('search.noResults') }}</p>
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
  </div>
</template>

<script setup>
import { nextTick, onMounted, ref } from 'vue'
import { useI18n } from '../i18n'
import AppIcon from './AppIcon.vue'
import NoteWaterfall from './NoteWaterfall.vue'

defineProps({
  query: { type: String, default: '' },
  tag: { type: String, default: '' },
  notes: { type: Array, default: () => [] },
  hoveredNotePath: { type: String, default: null },
  selectionMode: { type: Boolean, default: false },
  selectedPaths: { type: Object, default: null },
})
const emit = defineEmits([
  'update:query',
  'update:tag',
  'search',
  'dragstart',
  'contextmenu',
  'update:hovered-note-path',
  'open-preview',
  'toggle-select',
  'tag-click',
])

const { t } = useI18n()
const queryInput = ref(null)

onMounted(() => {
  nextTick(() => queryInput.value?.focus())
})

function updateQuery(event) {
  emit('update:query', event.target.value)
  emit('search')
}

function updateTag(event) {
  emit('update:tag', event.target.value)
  emit('search')
}
</script>

<style scoped>
.search-results-view {
  padding: 20px 24px;
}
.search-inputs-wrap {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 24px;
}
.search-inputs-wrap .input {
  flex: 1;
  min-width: 160px;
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
  .search-results-view { padding: 14px 12px; }
  .search-inputs-wrap { flex-direction: column; gap: 8px; }
  .search-inputs-wrap .input {
    min-width: unset;
    font-size: 16px !important;
  }
}
</style>
