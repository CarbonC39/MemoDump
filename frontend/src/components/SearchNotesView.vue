<template>
  <div class="search-results-view">
    <div class="search-bar-wrap">
      <div class="search-bar" @click="queryInput?.focus()">
        <AppIcon name="search" :size="17" class="search-bar-icon" />
        <span v-if="tag" class="tag search-tag-pill">
          <span class="search-tag-label">#{{ tag }}</span>
          <button
            type="button"
            class="remove search-tag-remove"
            :title="t('actions.removeTag')"
            :aria-label="t('actions.removeTag')"
            @click.stop="clearTag"
          >&times;</button>
        </span>
        <input
          ref="queryInput"
          class="search-bar-input"
          :value="query"
          :placeholder="t('search.searchPlaceholder')"
          @input="onInput"
          @keydown="onKeydown"
        />
        <button
          v-if="query || tag"
          type="button"
          class="search-clear-btn"
          :title="t('actions.clearSearch')"
          :aria-label="t('actions.clearSearch')"
          @click.stop="clearAll"
        >
          <AppIcon name="close" :size="16" />
        </button>
      </div>
      <div v-if="availableTags.length && !tag" class="search-tag-suggestions">
        <button
          v-for="tagName in availableTags"
          :key="tagName"
          type="button"
          class="tag tag-clickable search-tag-chip"
          @click="selectTag(tagName)"
        >#{{ tagName }}</button>
      </div>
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

const props = defineProps({
  query: { type: String, default: '' },
  tag: { type: String, default: '' },
  notes: { type: Array, default: () => [] },
  availableTags: { type: Array, default: () => [] },
  hoveredNotePath: { type: String, default: null },
  selectionMode: { type: Boolean, default: false },
  selectedPaths: { type: Object, default: null },
})
const emit = defineEmits([
  'update:query',
  'update:tag',
  'search',
  'dragstart',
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

function onInput(event) {
  const value = event.target.value
  if (!props.tag) {
    const match = value.match(/^#([^\s#]+)\s(.*)$/)
    if (match) {
      emit('update:tag', match[1])
      emit('update:query', match[2])
      event.target.value = match[2]
      emit('search')
      return
    }
  }
  emit('update:query', value)
  emit('search')
}

function onKeydown(event) {
  if (event.key === 'Enter' && !props.tag) {
    const match = props.query.match(/^#([^\s#]+)(?:\s+(.*))?$/)
    if (match) {
      event.preventDefault()
      emit('update:tag', match[1])
      emit('update:query', (match[2] || '').trimStart())
      emit('search')
      return
    }
  }
  if (
    event.key === 'Backspace'
    && props.tag
    && !props.query
    && event.target.selectionStart === 0
    && event.target.selectionEnd === 0
  ) {
    event.preventDefault()
    clearTag()
  }
}

function selectTag(tagName) {
  emit('update:tag', tagName)
  emit('search')
  nextTick(() => queryInput.value?.focus())
}

function clearTag() {
  emit('update:tag', '')
  emit('search')
  nextTick(() => queryInput.value?.focus())
}

function clearAll() {
  emit('update:query', '')
  emit('update:tag', '')
  emit('search')
  nextTick(() => queryInput.value?.focus())
}
</script>

<style scoped>
.search-results-view {
  padding: 20px 24px;
}
.search-bar-wrap {
  margin-bottom: 24px;
}
.search-bar {
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  padding: 6px 12px;
  display: flex;
  align-items: center;
  gap: 8px;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}
.search-bar:focus-within {
  border-color: var(--primary);
  box-shadow: 0 0 0 2px var(--primary-bg);
}
.search-bar-icon {
  color: var(--text-muted);
  flex-shrink: 0;
}
.search-tag-pill {
  flex-shrink: 0;
  max-width: 45%;
  min-width: 0;
}
.search-tag-label {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.search-tag-remove {
  flex-shrink: 0;
  background: none;
  border: none;
  padding: 0;
  color: inherit;
  font-family: inherit;
}
.search-bar-input {
  flex: 1;
  min-width: 0;
  border: none;
  background: transparent;
  color: var(--text);
  font-size: 14px;
  line-height: 1.5;
  padding: 4px 0;
  outline: none;
}
.search-bar-input::placeholder {
  color: var(--text-muted);
}
.search-clear-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  background: none;
  border: none;
  padding: 4px;
  border-radius: var(--radius-sm);
  color: var(--text-muted);
  cursor: pointer;
  flex-shrink: 0;
  transition: color 0.15s ease, background 0.15s ease;
}
.search-clear-btn:hover {
  color: var(--text);
  background: var(--border-light);
}
.search-tag-suggestions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 10px;
}
.search-tag-chip {
  border: none;
  font-family: inherit;
  cursor: pointer;
  transition: opacity 0.15s ease, transform 0.15s ease;
}
.search-tag-chip:hover {
  opacity: 0.85;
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
  .search-results-view { padding: 14px 14px; }
  .search-bar {
    padding: 8px 14px;
    min-height: 46px;
    gap: 8px;
  }
  .search-bar-input {
    font-size: 16px !important;
  }
  .search-clear-btn {
    width: 34px;
    height: 34px;
  }
  .search-tag-suggestions {
    gap: 8px;
    margin-top: 12px;
  }
}
</style>
