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
          'selection-mode': !trash && selectionMode,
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
          <AppIcon v-if="selectedPaths?.has(note.path)" name="check" :size="14" />
        </span>

        <div v-if="note.hasCustomName" class="card-header">
          <div class="card-name">{{ note.name }}</div>
          <button
            v-if="trash"
            type="button"
            class="btn btn-icon btn-ghost btn-sm card-menu-btn"
            :title="t('actions.menu')"
            :aria-label="t('actions.menu')"
            @click.stop="$emit('contextmenu', $event, note)"
          >
            <AppIcon name="more_vert" :size="18" />
          </button>
        </div>
        <button
          v-else-if="trash"
          type="button"
          class="btn btn-icon btn-ghost btn-sm card-menu-btn unnamed-card-menu"
          :title="t('actions.menu')"
          :aria-label="t('actions.menu')"
          @click.stop="$emit('contextmenu', $event, note)"
        >
          <AppIcon name="more_vert" :size="18" />
        </button>

        <div
          v-check-overflow="note.path"
          class="card-preview"
          :class="{ expanded: expandedCards.has(note.path) }"
          draggable="false"
          @mouseenter="$emit('update:hovered-note-path', note.path)"
          @mouseleave="$emit('update:hovered-note-path', null)"
          @dragstart.stop
        ><template v-if="cardSegmentsByPath.get(note.path)?.length"><template
            v-for="(seg, idx) in cardSegmentsByPath.get(note.path)"
            :key="idx"
          ><template v-if="seg.type === 'text'">{{ seg.value }}</template><span
            v-else-if="seg.type === 'image'"
            class="preview-chip preview-chip--image"
            :data-label="t('hints.imageSingle')"
            :aria-label="t('hints.imageSingle')"
          ><AppIcon name="image" :size="11" /></span><span
            v-else-if="seg.type === 'code'"
            class="preview-chip preview-chip--code"
            :data-label="seg.lang || t('hints.codeBlock')"
            :aria-label="seg.lang || t('hints.codeBlock')"
          ><AppIcon name="code" :size="11" /></span></template></template><span v-else class="card-empty">{{ t('notes.emptyNote') }}</span></div>

        <button
          v-if="overlongStates[note.path]"
          type="button"
          class="card-expand-bar"
          :title="expandedCards.has(note.path) ? t('actions.collapse') : t('actions.expand')"
          :aria-label="expandedCards.has(note.path) ? t('actions.collapse') : t('actions.expand')"
          @click.stop="toggleExpand(note.path)"
        >
          <AppIcon :name="expandedCards.has(note.path) ? 'expand_less' : 'expand_more'" :size="20" />
        </button>

        <div v-if="(!trash && showCardTimestamp && note.modTime) || (note.tags && note.tags.length)" class="card-footer">
          <span v-if="!trash && showCardTimestamp && note.modTime" class="card-time">
            {{ formatRelativeTime(note.modTime, locale) }}
          </span>
          <div v-if="note.tags && note.tags.length" class="card-tags">
            <span
              v-for="tag in note.tags"
              :key="tag"
              class="tag"
              :class="{ 'tag-clickable': !trash }"
              :title="trash ? undefined : t('notes.filterByTag')"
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
import { useAppSettings } from '../composables/useAppSettings.js'
import AppIcon from './AppIcon.vue'
import { formatRelativeTime, extractCardPreviewSegments } from '../utils'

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
const { local: appSettings } = useAppSettings()
const showCardTimestamp = computed(() => appSettings.showCardTimestamp)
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

function segmentsFor(note) {
  if (layout.cardSegments) return layout.cardSegments(note)
  if (!props.trash && !expandedCards.value.has(note.path) && note.preview != null) {
    return extractCardPreviewSegments(note.preview)
  }
  const text = cardText(note)
  return text ? [{ type: 'text', value: text }] : []
}

const cardSegmentsByPath = computed(() => new Map(props.notes.map(note => [note.path, segmentsFor(note)])))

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
  border: 1px solid var(--border-subtle);
  border-radius: 14px;
  padding: 16px 18px;
  margin-bottom: 16px;
  box-shadow: var(--shadow-card);
}
.waterfall-card.is-selectable {
  cursor: pointer;
}
.waterfall-card.selected {
  border-color: var(--primary);
  box-shadow: 0 0 0 1px var(--primary), var(--shadow-card);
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
.waterfall-card.selection-mode .card-header,
.waterfall-card.selection-mode .card-preview:first-of-type {
  padding-right: 30px;
}
.unnamed-card-menu {
  position: absolute;
  z-index: 2;
  top: 12px;
  right: 14px;
  margin: 0;
}
.unnamed-card-menu + .card-preview {
  padding-right: 36px;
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
.card-expand-bar {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  border: none;
  background: none;
  margin-top: 4px;
  margin-bottom: 0;
  padding: 4px 0;
  color: var(--primary);
  cursor: pointer;
  border-radius: 6px;
}
.card-expand-bar:hover {
  color: var(--primary-dark);
}
.card-expand-bar:focus-visible {
  outline: 2px solid var(--primary);
  outline-offset: 2px;
}
.card-footer {
  margin-top: 10px;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 10px;
}
.card-expand-bar + .card-footer {
  margin-top: 4px;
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
.preview-chip {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  height: 18px;
  padding: 0 5px;
  margin: 0 1px;
  border-radius: 4px;
  border: 1px solid var(--border-subtle);
  background: var(--border-light);
  color: var(--text-secondary);
  font-size: 11px;
  font-weight: 500;
  line-height: 1;
  vertical-align: -2px;
  user-select: none;
  -webkit-user-select: none;
  cursor: default;
}
.preview-chip :deep(.app-icon) {
  color: var(--text-muted);
}
:global([data-theme="dark"]) .preview-chip {
  background: rgba(255, 255, 255, 0.06);
  color: var(--text-muted);
}
.preview-chip::after {
  content: attr(data-label);
}
.preview-chip--code {
  font-family: var(--editor-font-monospace);
}

@media (max-width: 768px) {
  .waterfall-grid { flex-direction: column; gap: 0; }
  .waterfall-col { flex: none; width: 100%; }
  .waterfall-card {
    padding: 16px 18px;
    margin-bottom: 12px;
    border-radius: 12px;
  }
  .card-name {
    font-size: 15.5px;
    line-height: 1.4;
  }
  .card-preview {
    font-size: 14.5px;
    line-height: 1.65;
  }
  .card-footer {
    margin-top: 12px;
    gap: 8px 10px;
  }
  .card-time {
    font-size: 12px;
  }
  .card-tags {
    gap: 6px;
  }
  .card-select-badge {
    top: 14px;
    right: 14px;
    width: 24px;
    height: 24px;
  }
  .waterfall-card.selection-mode .card-header,
  .waterfall-card.selection-mode .card-preview:first-of-type {
    padding-right: 36px;
  }
  .card-expand-bar {
    min-height: 36px;
    padding: 6px 0;
  }
  .preview-chip {
    height: 22px;
    padding: 0 7px;
    font-size: 12px;
  }
}
</style>
