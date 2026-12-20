<template>
  <div class="folder-node">
    <div
      class="folder-row"
      :class="{ active: activeFolder === folder.path, 'drag-over': isDragOver }"
      @click="$emit('select', folder.path)"
      @dblclick="$emit('rename', folder.path)"
      draggable="true"
      @dragstart.stop="onFolderDragStart"
      @dragover.prevent.stop="onDragOver"
      @dragleave.stop="onDragLeave"
      @drop.prevent.stop="onDrop"
    >
      <button
        type="button"
        class="folder-chevron-btn"
        :title="expanded ? t('actions.collapse') : t('actions.expand')"
        :aria-label="expanded ? t('actions.collapse') : t('actions.expand')"
        :aria-expanded="expanded"
        @click.stop="toggleExpand"
      >
        <AppIcon
          :name="expanded ? 'expand_more' : 'chevron_right'"
          :size="18"
          class="folder-chevron"
        />
      </button>
      <AppIcon name="folder" :size="18" class="folder-ico" />
      <span class="folder-name">{{ folder.name }}</span>
      <div class="folder-actions">
        <button class="fa-btn" @click.stop="$emit('new-note', folder.path)" :title="t('folder.newNoteHere')">
          <AppIcon name="note_add" :size="16" />
        </button>
        <button class="fa-btn" @click.stop="$emit('new-folder', folder.path)" :title="t('folder.newSubfolder')">
          <AppIcon name="create_new_folder" :size="16" />
        </button>
        <button class="fa-btn" @click.stop="$emit('rename', folder.path)" :title="t('folder.rename')">
          <AppIcon name="edit" :size="16" />
        </button>
        <button class="fa-btn delete" @click.stop="$emit('delete-folder', folder.path)" :title="t('modals.delete')">
          <AppIcon name="delete_outline" :size="16" />
        </button>
      </div>
      <button
        type="button"
        class="folder-more-btn"
        :title="t('actions.moreActions')"
        :aria-label="t('actions.moreActions')"
        aria-haspopup="menu"
        :aria-expanded="menuOpen"
        @click.stop="openFolderMenu"
      >
        <AppIcon name="more_horiz" :size="18" />
      </button>
    </div>
    <SidebarActionMenu
      :visible="menuOpen"
      :anchor-rect="menuAnchor"
      :items="folderMenuItems"
      @close="menuOpen = false"
      @select="onFolderMenuSelect"
    />
    <div v-if="expanded" class="folder-children">
      <div v-if="folder.loading" class="folder-loading">{{ t('notes.loading') }}</div>
      <div v-if="folder.notes && folder.notes.length">
        <div
          v-for="note in folder.notes"
          :key="note.path"
          class="tree-note"
          draggable="true"
          @dragstart.stop="onNoteDragStart($event, note)"
          @click.stop="$emit('open-note', note)"
        >
          <AppIcon name="description" :size="16" />
          <span class="note-name">{{ displayTitle(note) }}</span>
        </div>
      </div>
      <div v-if="folder.children && folder.children.length">
        <FolderNode
          v-for="child in folder.children"
          :key="child.path"
          :folder="child"
          :active-folder="activeFolder"
          @select="$emit('select', $event)"
          @new-folder="$emit('new-folder', $event)"
          @rename="$emit('rename', $event)"
          @delete-folder="$emit('delete-folder', $event)"
          @open-note="$emit('open-note', $event)"
          @new-note="$emit('new-note', $event)"
          @drop-note="$emit('drop-note', $event)"
          @drop-folder="$emit('drop-folder', $event)"
          @expand="$emit('expand', $event)"
        />
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, ref } from 'vue'
import { useI18n } from '../i18n'
import AppIcon from './AppIcon.vue'
import SidebarActionMenu from './SidebarActionMenu.vue'
import { isTimestampName } from '../utils'

const { t } = useI18n()

const props = defineProps({
  folder: Object,
  activeFolder: String,
})

const emit = defineEmits(['select', 'new-folder', 'rename', 'delete-folder', 'open-note', 'new-note', 'drop-note', 'drop-folder', 'expand'])

const expanded = ref(false)
const isDragOver = ref(false)
const menuOpen = ref(false)
const menuAnchor = ref(null)
let dragLeaveTimer = null

const folderMenuItems = computed(() => [
  { id: 'new-note', label: t('folder.newNoteHere'), icon: 'note_add' },
  { id: 'new-folder', label: t('folder.newSubfolder'), icon: 'create_new_folder' },
  { id: 'rename', label: t('folder.rename'), icon: 'edit' },
  { id: 'delete-folder', label: t('modals.delete'), icon: 'delete_outline', danger: true },
])

function openFolderMenu(event) {
  menuAnchor.value = event.currentTarget.getBoundingClientRect()
  menuOpen.value = true
}

function onFolderMenuSelect(id) {
  emit(id, props.folder.path)
}

function displayTitle(note) {
  if (note.name && !isTimestampName(note.name)) return note.name
  const firstLine = (note.content || note.plainPreview || '').split(/\r?\n/).map(line => line.trim()).find(Boolean)
  return firstLine?.slice(0, 28) || note.name || t('editor.untitled')
}

function toggleExpand() {
  expanded.value = !expanded.value
  if (expanded.value && !props.folder.loaded) {
    emit('expand', props.folder.path)
  }
}

function onFolderDragStart(e) {
  e.dataTransfer.effectAllowed = 'move'
  e.dataTransfer.setData('memodump-type', 'folder')
  e.dataTransfer.setData('memodump-path', props.folder.path)
}

function onNoteDragStart(e, note) {
  e.dataTransfer.effectAllowed = 'move'
  e.dataTransfer.setData('memodump-type', 'note')
  e.dataTransfer.setData('memodump-path', note.path)
}

function onDragOver(e) {
  isDragOver.value = true
  e.dataTransfer.dropEffect = 'move'
  // Auto-expand folder while hovering so user can drop into sub-folders
  if (!expanded.value && !dragLeaveTimer) {
    dragLeaveTimer = setTimeout(() => {
      dragLeaveTimer = null
      expanded.value = true
      if (!props.folder.loaded) {
        emit('expand', props.folder.path)
      }
    }, 600)
  }
}

function onDragLeave() {
  clearTimeout(dragLeaveTimer)
  dragLeaveTimer = null
  isDragOver.value = false
}

function onDrop(e) {
  clearTimeout(dragLeaveTimer)
  dragLeaveTimer = null
  isDragOver.value = false
  const type = e.dataTransfer.getData('memodump-type')
  const path = e.dataTransfer.getData('memodump-path')
  if (!path || path === props.folder.path) return
  if (type === 'note') {
    emit('drop-note', { notePath: path, destFolder: props.folder.path })
  } else if (type === 'folder') {
    // Prevent dropping a folder into its own subtree
    if (props.folder.path.startsWith(path + '/')) return
    emit('drop-folder', { folderPath: path, destFolder: props.folder.path })
  }
}

onBeforeUnmount(() => {
  clearTimeout(dragLeaveTimer)
  dragLeaveTimer = null
})
</script>

<style scoped>
.folder-node {
  font-size: 13px;
}
.folder-loading {
  padding: 6px 28px;
  color: var(--text-muted);
  font-size: 12px;
}
.folder-row {
  position: relative;
  display: flex;
  align-items: center;
  padding: 5px 8px;
  border-radius: 6px;
  cursor: pointer;
  gap: 4px;
  transition: background 0.1s;
}
.folder-row:hover {
  background: var(--border-light);
}
.folder-row.active {
  background: var(--primary-bg);
  color: var(--primary-dark);
}
.folder-row.drag-over {
  background: var(--primary-bg);
  outline: 2px solid var(--primary);
  outline-offset: -2px;
}
.folder-chevron-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  padding: 0;
  border: none;
  border-radius: 4px;
  background: transparent;
  color: var(--text-muted);
  flex-shrink: 0;
  cursor: pointer;
}
.folder-chevron-btn:hover {
  background: var(--border-light);
  color: var(--text-secondary);
}
.folder-chevron {
  font-size: 18px;
  color: inherit;
  flex-shrink: 0;
}
.folder-ico {
  font-size: 18px;
  color: var(--primary);
  flex-shrink: 0;
}
.folder-name {
  flex: 1;
  font-weight: 500;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.folder-actions {
  position: absolute;
  right: 4px;
  top: 50%;
  transform: translateY(-50%);
  display: flex;
  gap: 2px;
  padding-left: 14px;
  background: linear-gradient(90deg, transparent, var(--border-light) 14px);
  border-radius: 0 6px 6px 0;
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.1s;
}
.folder-row.active .folder-actions {
  background: linear-gradient(90deg, transparent, var(--primary-bg) 14px);
}
.folder-row:hover .folder-actions,
.folder-row:focus-within .folder-actions {
  opacity: 1;
  pointer-events: auto;
}
.folder-more-btn {
  display: none;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 32px;
  height: 32px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--text-muted);
  cursor: pointer;
  transition: color 0.12s, background-color 0.12s;
}
.folder-more-btn:hover,
.folder-more-btn:active {
  color: var(--text);
  background: var(--border-light);
}
@media (hover: none), (max-width: 768px) {
  .folder-actions {
    display: none;
  }
  .folder-more-btn {
    display: inline-flex;
  }
}
.fa-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 4px;
  border: none;
  background: none;
  color: var(--text-secondary);
  cursor: pointer;
}
.fa-btn:hover { background: var(--border); }
.fa-btn.delete:hover { color: var(--danger); background: var(--danger-light); }
.folder-children {
  padding-left: 20px;
}
.tree-note {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 5px 8px;
  border-radius: 6px;
  cursor: pointer;
  color: var(--text);
  transition: background 0.1s;
}
.tree-note:hover { background: var(--border-light); }
.tree-note .app-icon { color: var(--text-secondary); }
.tree-note .note-name {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  flex: 1;
}

@media (max-width: 768px) {
  .folder-node {
    font-size: 15px;
  }
  .folder-loading {
    padding: 8px 34px;
    font-size: 13.5px;
  }
  .folder-row {
    min-height: 44px;
    padding: 5px 6px 5px 4px;
    gap: 6px;
    border-radius: 8px;
  }
  .folder-chevron-btn {
    width: 32px;
    height: 32px;
  }
  .folder-ico {
    width: 20px;
    height: 20px;
  }
  .folder-more-btn {
    width: 34px;
    height: 34px;
  }
  .folder-children {
    padding-left: 16px;
  }
  .tree-note {
    min-height: 42px;
    padding: 8px 10px;
    gap: 8px;
    font-size: 14.5px;
    border-radius: 8px;
  }
  .tree-note .app-icon {
    width: 18px;
    height: 18px;
  }
}
</style>
