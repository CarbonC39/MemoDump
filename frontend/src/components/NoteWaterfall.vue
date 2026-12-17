<template>
  <div class="waterfall-grid">
    <div v-for="(column, index) in columns" :key="index" class="waterfall-col">
      <div
        v-for="note in column"
        :key="note.path"
        v-measure-card="note.path"
        class="waterfall-card"
        :class="{
          selected: !trash && selectionMode && selectedPaths?.has(note.path),
          'is-selectable': !trash,
        }"
        :draggable="draggable && hoveredNotePath !== note.path"
        @dragstart="$emit('dragstart', $event, note)"
        @contextmenu="onCardContextMenu($event, note)"
        @click="onCardClick(note)"
      >
        <span
          v-if="!trash && selectionMode"
          class="card-select-badge"
          :class="{ checked: selectedPaths?.has(note.path) }"
          aria-hidden="true"
        >
          <span v-if="selectedPaths?.has(note.path)" class="material-icons-outlined">check</span>
        </span>

        <div v-if="note.hasCustomName" class="card-header">
          <div class="card-name">{{ note.name }}</div>
          <button
            v-if="trash"
            class="btn btn-icon btn-ghost btn-sm card-menu-btn"
            @click.stop="$emit('contextmenu', $event, note)"
          >
            <span class="material-icons-outlined">more_vert</span>
          </button>
        </div>
        <button
          v-else-if="trash"
          class="btn btn-icon btn-ghost btn-sm card-menu-btn unnamed-card-menu"
          @click.stop="$emit('contextmenu', $event, note)"
        >
          <span class="material-icons-outlined">more_vert</span>
        </button>

        <div
          v-check-overflow="note.path"
          class="card-preview"
          :class="{ expanded: expandedCards.has(note.path) }"
          draggable="false"
          @mouseenter="$emit('update:hovered-note-path', note.path)"
          @mouseleave="$emit('update:hovered-note-path', null)"
          @dragstart.stop
        >
          <template v-if="cardText(note)">{{ cardText(note) }}</template>
          <span v-else-if="!note.previewHints?.length" class="card-empty">{{ t('notes.emptyNote') }}</span>
        </div>

        <div v-if="!trash && note.previewHints?.length" class="card-hints">
          <span v-for="(hint, hi) in note.previewHints" :key="hi" class="card-hint-chip">
            <span class="material-icons-outlined card-hint-icon" aria-hidden="true">
              {{ hint.type === 'image' ? 'image' : 'code' }}
            </span>
            <span v-if="hint.type === 'image'">
              {{ hint.count > 1 ? t('hints.imageCount', { count: hint.count }) : t('hints.imageSingle') }}
            </span>
            <span v-else>
              {{ hint.lang || t('hints.codeBlock') }}
            </span>
          </span>
        </div>

        <div
          v-if="overlongStates[note.path]"
          class="card-expand-bar"
          @click.stop="toggleExpand(note.path)"
        >
          <span class="material-icons-outlined">
            {{ expandedCards.has(note.path) ? 'expand_less' : 'expand_more' }}
          </span>
        </div>

        <div v-if="(!trash && note.modTime) || (note.tags && note.tags.length)" class="card-footer">
          <span v-if="!trash && note.modTime" class="card-time">
            {{ formatRelativeTime(note.modTime, locale) }}
          </span>
          <div v-if="note.tags && note.tags.length" class="card-tags">
            <span
              v-for="tag in note.tags"
              :key="tag"
              class="tag"
              :class="{ 'tag-clickable': !trash }"
              @click.stop="!trash && $emit('tag-click', tag)"
            >{{ tag }}</span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, inject } from 'vue'
import { useI18n } from '../i18n'
import { formatRelativeTime } from '../utils'

const props = defineProps({
  draggable: { type: Boolean, default: true },
  notes: { type: Array, default: () => [] },
  hoveredNotePath: { type: String, default: null },
  trash: { type: Boolean, default: false },
  selectionMode: { type: Boolean, default: false },
  selectedPaths: { type: Object, default: null },
})
const emit = defineEmits([
  'dragstart',
  'contextmenu',
  'update:hovered-note-path',
  'open-preview',
  'toggle-select',
  'tag-click',
])

const { t, locale } = useI18n()
const layout = inject('layout')
if (!layout) throw new Error('NoteWaterfall requires the card layout provider')

const {
  expandedCards,
  overlongStates,
  toggleExpand,
  splitIntoColumns,
  vCheckOverflow,
  vMeasureCard,
  cardText,
} = layout

const columns = computed(() => splitIntoColumns(props.notes))

function onCardContextMenu(event, note) {
  if (!props.trash) return
  event.preventDefault()
  emit('contextmenu', event, note)
}

function onCardClick(note) {
  if (props.trash) return
  if (window.getSelection()?.toString().trim()) return
  if (props.selectionMode) {
    emit('toggle-select', note.path)
  } else {
    emit('open-preview', note)
  }
}
</script>

<style scoped>
.waterfall-grid {
  display: flex;
  gap: 14px;
  align-items: flex-start;
}
.waterfall-col {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.waterfall-card {
  position: relative;
  background: var(--bg-card);
  border: 1px solid rgba(0, 0, 0, 0.04);
  border-radius: 14px;
  padding: 16px 18px;
  margin-bottom: 16px;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.03);
}
.waterfall-card.is-selectable {
  cursor: pointer;
}
.waterfall-card.selected {
  border-color: var(--primary);
  box-shadow: 0 0 0 1px var(--primary), 0 4px 14px rgba(0, 0, 0, 0.03);
}
.card-select-badge {
  position: absolute;
  top: 12px;
  right: 12px;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  border: 1.5px solid var(--border);
  background: var(--bg-card);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 2;
}
.card-select-badge.checked {
  border-color: var(--primary);
  background: var(--primary);
  color: var(--on-accent);
}
.card-select-badge .material-icons-outlined {
  font-size: 14px;
}
.card-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  margin-bottom: 6px;
}
.card-name {
  flex: 1;
  margin-bottom: 0;
  color: var(--waterfall-title);
  font-size: 14px;
  font-weight: 600;
  word-break: break-all;
}
.card-menu-btn {
  min-width: 36px;
  min-height: 36px;
  margin-top: -4px;
  margin-right: -4px;
  margin-left: 8px;
  color: var(--text-muted);
}
.card-menu-btn:hover {
  color: var(--text);
  background: var(--border-light);
}
.unnamed-card-menu {
  position: absolute;
  z-index: 2;
  top: 12px;
  right: 14px;
  margin: 0;
}
.card-preview {
  display: -webkit-box;
  overflow: hidden;
  color: var(--text-secondary);
  font-size: 13px;
  line-height: 1.6;
  white-space: pre-line;
  word-break: break-word;
  cursor: text;
  user-select: text;
  -webkit-user-select: text;
  -webkit-user-drag: none;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 6;
  line-clamp: 6;
}
.card-preview.expanded {
  display: block;
  -webkit-line-clamp: unset;
  line-clamp: unset;
}
.card-hints {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}
.card-hint-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 7px;
  border-radius: var(--radius-sm);
  background: var(--border-light);
  color: var(--text-muted);
  font-size: 11px;
  line-height: 1.4;
}
.card-hint-icon {
  font-size: 13px;
}
.card-expand-bar {
  display: flex;
  align-items: center;
  justify-content: center;
  margin-top: 4px;
  margin-bottom: -8px;
  padding: 4px 0;
  color: var(--primary);
  cursor: pointer;
  border-radius: 6px;
}
.card-expand-bar:hover {
  color: var(--primary-dark);
}
.card-expand-bar .material-icons-outlined {
  font-size: 20px;
}
.card-footer {
  margin-top: 10px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
}
.card-time {
  color: var(--text-muted);
  font-size: 11px;
}
.card-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.tag-clickable {
  cursor: pointer;
}
.card-empty {
  color: var(--text-muted);
  font-style: italic;
}

@media (max-width: 768px) {
  .waterfall-grid { flex-direction: column; }
  .waterfall-col { flex: none; width: 100%; }
  .waterfall-card {
    padding: 14px 16px;
    border-radius: 10px;
  }
}
</style>
