<template>
  <div v-if="mobileOpen" class="sidebar-overlay" @click="$emit('update:mobile-open', false)"></div>

  <aside class="sidebar" :class="{ 'mobile-open': mobileOpen, collapsed, resizing }" :style="sidebarStyle">
    <div class="sidebar-header">
      <img class="brand-icon" src="/favicon.ico" width="22" height="22" alt="Logo" />
      <span class="brand">{{ t('login.brand') }}</span>
      <button
        class="btn btn-icon btn-ghost theme-toggle-sidebar"
        :title="themeIcon === 'light_mode' ? t('sidebar.switchToLight') : t('sidebar.switchToDark')"
        :aria-label="themeIcon === 'light_mode' ? t('sidebar.switchToLight') : t('sidebar.switchToDark')"
        @click="$emit('toggle-theme')"
      >
        <AppIcon :name="themeIcon" :size="20" />
      </button>
      <button
        class="btn btn-icon btn-ghost sidebar-collapse-toggle"
        :class="{ collapsed }"
        :title="collapsed ? t('sidebar.expand') : t('sidebar.collapse')"
        :aria-label="collapsed ? t('sidebar.expand') : t('sidebar.collapse')"
        @click="$emit('update:collapsed', !collapsed)"
      >
        <AppIcon name="menu" :size="20" />
      </button>
    </div>

    <div class="sidebar-scroll">
      <button class="sidebar-action" :title="withShortcut(t('sidebar.newNote'), 'Mod+N')" @click="$emit('new-note')">
        <AppIcon name="edit_note" :size="18" />
        {{ t('sidebar.newNote') }}
      </button>

      <div class="sidebar-nav">
        <div class="nav-item" :title="withShortcut(t('sidebar.search'), 'Mod+K')" @click="$emit('open-search')">
          <AppIcon name="search" :size="18" />
          <span class="nav-text">{{ t('sidebar.search') }}</span>
        </div>

        <div class="nav-item" :class="{ active: allNotesActive }" :title="t('sidebar.allNotes')" @click="$emit('open-all')">
          <AppIcon name="sticky_note_2" :size="18" />
          <span class="nav-text">{{ t('sidebar.allNotes') }}</span>
        </div>

        <button class="nav-item trash-nav" :class="{ active: trashActive }" :title="t('sidebar.trash')" @click="$emit('open-trash')">
          <AppIcon name="delete_outline" :size="18" />
          <span class="nav-text">{{ t('sidebar.trash') }}</span>
        </button>

        <div class="nav-item storage-nav-item" :title="t('sidebar.storage')" @click="onStorageClick">
          <AppIcon name="folder_open" :size="18" />
          <span class="nav-text">{{ t('sidebar.storage') }}</span>
          <div class="storage-header-actions" @click.stop>
            <button class="fa-btn-sm" :title="t('modals.newFolder')" @click="$emit('new-folder', '')">
              <AppIcon name="create_new_folder" :size="15" />
            </button>
            <button class="fa-btn-sm" :title="t('editor.newNote')" @click="$emit('new-note-in', '')">
              <AppIcon name="note_add" :size="15" />
            </button>
            <button
              class="fa-btn-sm"
              :disabled="uploadingFiles"
              :title="uploadingFiles ? t('notes.importing') : t('sidebar.importFiles')"
              @click="triggerFileInput"
            >
              <AppIcon name="upload_file" :size="15" />
            </button>
          </div>
          <input
            ref="fileInputRef"
            class="hidden-file-input"
            type="file"
            accept=".md,.txt"
            multiple
            @change="$emit('file-change', $event)"
          />
          <button
            type="button"
            class="row-more-btn storage-more-btn"
            :title="t('actions.moreActions')"
            :aria-label="t('actions.moreActions')"
            aria-haspopup="menu"
            :aria-expanded="storageMenuOpen"
            @click.stop="openStorageMenu"
          >
            <AppIcon name="more_horiz" :size="18" />
          </button>
          <AppIcon name="chevron_right" :size="16" class="chevron" :class="{ expanded: storageExpanded }" />
        </div>

        <SidebarActionMenu
          :visible="storageMenuOpen"
          :anchor-rect="storageMenuAnchor"
          :items="storageMenuItems"
          @close="storageMenuOpen = false"
          @select="onStorageMenuSelect"
        />

        <div v-show="storageExpanded" class="nav-children">
          <div
            v-show="dragging"
            class="root-drop-zone"
            :class="{ 'drag-over': rootDropOver }"
            @dragover.prevent="$emit('update:root-drop-over', true)"
            @dragleave="$emit('update:root-drop-over', false)"
            @drop.prevent="$emit('drop-root', $event)"
          >
            <AppIcon name="home" :size="15" />
            {{ t('notes.root') }}
          </div>

          <div v-if="folders.length === 0" class="empty-hint">{{ t('notes.noFolders') }}</div>

          <FolderNode
            v-for="folder in folders"
            :key="folder.path"
            :folder="folder"
            :active-folder="currentFolder"
            @select="$emit('select-folder', $event)"
            @new-folder="$emit('new-folder', $event)"
            @rename="$emit('rename-folder', $event)"
            @delete-folder="$emit('delete-folder', $event)"
            @open-note="$emit('open-note', $event)"
            @new-note="$emit('new-note-in', $event)"
            @drop-note="(...args) => $emit('drop-note', ...args)"
            @drop-folder="(...args) => $emit('drop-folder', ...args)"
            @expand="$emit('expand-folder', $event)"
          />
        </div>
      </div>
    </div>

    <div class="sidebar-footer">
      <div class="footer-icons">
        <button v-if="isWailsApp" class="btn btn-icon" :title="wailsDataDir" @click="$emit('change-data-dir')">
          <AppIcon name="folder_open" :size="20" />
        </button>
        <button v-if="!serverNoAuth" class="btn btn-icon" :title="t('sidebar.signOut')" @click="$emit('logout')">
          <AppIcon name="logout" :size="20" />
        </button>
        <button
          class="btn btn-icon"
          :class="{ active: settingsActive }"
          :title="t('sidebar.settings')"
          @click="$emit('toggle-settings')"
        >
          <AppIcon name="settings" :size="20" />
        </button>
        <InfoTooltip
          v-if="isLocalBuild"
          class="local-storage-indicator"
          icon="storage"
          :icon-size="20"
          align="right"
          placement="top"
          :text="t('sidebar.savedInBrowserTitle')"
          :label="t('sidebar.savedInBrowserTitle')"
        />
      </div>
    </div>

    <div
      class="sidebar-resizer"
      role="separator"
      aria-orientation="vertical"
      :aria-label="t('sidebar.resizeLabel')"
      :title="t('sidebar.resizeHint')"
      :aria-valuemin="collapsed ? 52 : minSidebarWidth"
      :aria-valuemax="maxSidebarWidth"
      :aria-valuenow="collapsed ? 52 : Math.round(sidebarWidth)"
      tabindex="0"
      @pointerdown="startResize"
      @pointermove="moveResize"
      @pointerup="stopResize"
      @pointercancel="stopResize"
      @lostpointercapture="stopResize"
      @keydown="resizeWithKeyboard"
      @dblclick.prevent="resetSidebarWidth"
    ></div>
  </aside>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useI18n } from '../i18n'
import { useSidebarResize } from '../composables/useSidebarResize'
import { withShortcut } from '../utils/shortcuts'
import AppIcon from './AppIcon.vue'
import FolderNode from './FolderNode.vue'
import InfoTooltip from './InfoTooltip.vue'
import SidebarActionMenu from './SidebarActionMenu.vue'

const props = defineProps({
  mobileOpen: { type: Boolean, default: false },
  collapsed: { type: Boolean, default: false },
  dragging: { type: Boolean, default: false },
  themeIcon: { type: String, required: true },
  allNotesActive: { type: Boolean, default: false },
  storageExpanded: { type: Boolean, default: false },
  rootDropOver: { type: Boolean, default: false },
  folders: { type: Array, default: () => [] },
  currentFolder: { type: String, default: '' },
  uploadingFiles: { type: Boolean, default: false },
  isWailsApp: { type: Boolean, default: false },
  wailsDataDir: { type: String, default: '' },
  serverNoAuth: { type: Boolean, default: false },
  settingsActive: { type: Boolean, default: false },
  trashActive: { type: Boolean, default: false },
  isLocalBuild: { type: Boolean, default: false },
})
const emit = defineEmits([
  'update:mobile-open',
  'update:collapsed',
  'toggle-theme',
  'new-note',
  'open-search',
  'open-all',
  'toggle-storage',
  'new-folder',
  'new-note-in',
  'file-change',
  'update:root-drop-over',
  'drop-root',
  'select-folder',
  'rename-folder',
  'delete-folder',
  'open-note',
  'drop-note',
  'drop-folder',
  'expand-folder',
  'change-data-dir',
  'logout',
  'toggle-settings',
  'open-trash',
])

const { t } = useI18n()
const fileInputRef = ref(null)
const storageMenuOpen = ref(false)
const storageMenuAnchor = ref(null)
const storageMenuItems = computed(() => [
  { id: 'new-folder', label: t('modals.newFolder'), icon: 'create_new_folder' },
  { id: 'new-note', label: t('editor.newNote'), icon: 'note_add' },
  {
    id: 'import',
    label: props.uploadingFiles ? t('notes.importing') : t('sidebar.importFiles'),
    icon: 'upload_file',
    disabled: props.uploadingFiles,
  },
])
const {
  sidebarWidth, minSidebarWidth, maxSidebarWidth, sidebarStyle, resizing,
  startResize, moveResize, stopResize, resizeWithKeyboard, resetSidebarWidth,
} = useSidebarResize(() => props.collapsed, (collapsed) => emit('update:collapsed', collapsed))

function triggerFileInput() {
  fileInputRef.value?.click()
}

function openStorageMenu(event) {
  storageMenuAnchor.value = event.currentTarget.getBoundingClientRect()
  storageMenuOpen.value = true
}

function onStorageMenuSelect(id) {
  if (id === 'new-folder') emit('new-folder', '')
  else if (id === 'new-note') emit('new-note-in', '')
  else if (id === 'import') triggerFileInput()
}

// In the icon-only rail the folder tree is hidden, so clicking the Storage
// item first restores the full sidebar; only then toggle the folder section
// if it was closed (keeping an already-open section open).
function onStorageClick() {
  if (!props.collapsed) {
    emit('toggle-storage')
    return
  }
  emit('update:collapsed', false)
  if (!props.storageExpanded) emit('toggle-storage')
}
</script>

<style scoped>
.sidebar-overlay { display: none; }
.sidebar {
  position: relative;
  container-type: inline-size;
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
  width: var(--sidebar-expanded-width, 240px);
  overflow: hidden;
  background: var(--bg-sidebar);
  border-right: 1px solid var(--border);
  transition: width 0.2s ease;
}
.theme-toggle-sidebar { margin-left: auto; }
.sidebar.collapsed .theme-toggle-sidebar { margin-left: 0; }
.sidebar-header {
  display: flex;
  align-items: center;
  flex-shrink: 0;
  gap: 10px;
  padding: 14px 16px;
  color: var(--text);
  font-size: 15px;
  font-weight: 700;
  border-bottom: 1px solid var(--border-light);
}
.brand-icon {
  border-radius: 4px;
}
.brand { color: var(--waterfall-title); }
.sidebar-scroll {
  flex: 1;
  padding: 8px 0;
  overflow-y: auto;
}
.sidebar-action {
  display: flex;
  align-items: center;
  gap: 8px;
  width: calc(100% - 16px);
  margin: 0 8px 4px;
  padding: 8px 12px;
  color: var(--primary-dark);
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  background: var(--primary-bg);
  border: none;
  border-radius: 8px;
  transition: background 0.15s, transform 0.1s;
}
.sidebar-action:hover { background: var(--border-light); }
.sidebar-action:active { transform: scale(0.98); }
.sidebar-action .app-icon {
  color: var(--primary);
}
.sidebar-nav {
  display: flex;
  flex-direction: column;
}
.nav-item {
  display: flex;
  align-items: center;
  gap: 6px;
  width: calc(100% - 16px);
  margin: 1px 8px;
  padding: 6px 10px;
  color: var(--text);
  font-size: 13px;
  font-weight: 500;
  cursor: pointer;
  border-radius: 6px;
  transition: background 0.1s;
}
.nav-item:hover,
.nav-item.active { background: var(--primary-bg); }
.nav-item.active { color: var(--primary-dark); }
.nav-item .app-icon {
  color: var(--text-secondary);
}
.nav-item.active .app-icon { color: var(--primary); }
.nav-text {
  flex: 1;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.chevron {
  margin-left: auto;
  color: var(--text-muted) !important;
  transition: transform 0.2s;
}
.chevron.expanded { transform: rotate(90deg); }
.nav-children {
  margin-top: 4px;
  padding-right: 8px;
  padding-left: 12px;
}
.empty-hint {
  padding: 8px 4px;
  color: var(--text-muted);
  font-size: 12px;
}
.storage-nav-item { position: relative; }
.storage-header-actions {
  display: flex;
  gap: 2px;
  margin-right: 2px;
  opacity: 0;
  transition: opacity 0.1s;
}
.storage-nav-item:hover .storage-header-actions { opacity: 1; }
.fa-btn-sm {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  color: var(--text-secondary);
  cursor: pointer;
  background: none;
  border: none;
  border-radius: 4px;
}
.fa-btn-sm:hover { background: var(--border); }
.row-more-btn {
  display: none;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: 32px;
  height: 32px;
  color: var(--text-muted);
  background: transparent;
  border: none;
  border-radius: 6px;
  cursor: pointer;
  transition: color 0.12s, background-color 0.12s;
}
.row-more-btn:hover,
.row-more-btn:active {
  color: var(--text);
  background: var(--border-light);
}
.hidden-file-input { display: none; }
.root-drop-zone {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 4px;
  padding: 4px 8px;
  color: var(--text-muted);
  font-size: 12px;
  cursor: default;
  border: 1px dashed transparent;
  border-radius: 6px;
  transition: all 0.15s;
}
.root-drop-zone.drag-over {
  color: var(--primary-dark);
  background: var(--primary-bg);
  border-color: var(--primary);
}
.sidebar-footer {
  flex-shrink: 0;
  padding: 8px;
  border-top: 1px solid var(--border-light);
}
.trash-nav { border: 0; background: transparent; text-align: left; font-family: inherit; }
.footer-icons {
  display: flex;
  align-items: center;
  justify-content: space-evenly;
  padding: 8px;
}
.footer-icons .btn-icon { color: var(--text-secondary); }
.footer-icons .btn-icon:hover,
.footer-icons .btn-icon.active {
  color: var(--primary-dark);
  background: var(--primary-bg);
}
.local-storage-indicator { color: var(--text-secondary); }
.local-storage-indicator :deep(.info-tooltip-trigger) { width: 36px; height: 36px; }
.sidebar-resizer {
  position: absolute;
  z-index: 2;
  top: 0;
  right: 0;
  bottom: 0;
  width: 7px;
  cursor: col-resize;
  touch-action: none;
  user-select: none;
}
.sidebar-resizer::after {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  width: 2px;
  content: '';
  background: transparent;
  transition: background-color 0.2s ease 0.1s;
}
.sidebar-resizer:hover::after {
  background: rgba(100, 149, 237, 0.28);
  background: color-mix(in srgb, var(--primary) 28%, var(--border));
}
.sidebar.resizing .sidebar-resizer::after,
.sidebar-resizer:focus-visible::after {
  background: rgba(100, 149, 237, 0.6);
  background: color-mix(in srgb, var(--primary) 60%, transparent);
  transition: background-color 0.12s ease 0s;
}

/* Keep controls reachable at narrow widths without scaling the type. */
@container (max-width: 219px) {
  .brand { display: none; }
  .brand-icon { margin-right: 0; }
  .sidebar-header { gap: 6px; padding: 14px 10px; }
  .storage-header-actions {
    position: absolute;
    right: 24px;
    background: var(--bg-sidebar);
    pointer-events: none;
  }
  .storage-nav-item:hover .storage-header-actions,
  .storage-nav-item:focus-within .storage-header-actions { opacity: 1; pointer-events: auto; }
}

@media (hover: none), (max-width: 768px) {
  .storage-header-actions {
    display: none;
  }
  .storage-more-btn {
    display: inline-flex;
  }
}

/* ===== Desktop collapsed icon rail ===== */
@media (min-width: 769px) {
  .sidebar.collapsed { width: var(--sidebar-width); }
  .sidebar.collapsed .sidebar-header {
    flex-direction: column;
    align-items: center;
    gap: 8px;
    padding: 12px 0;
  }
  .sidebar.collapsed .brand { display: none; }
  .sidebar.collapsed .brand-icon { margin-right: 0; }
  .sidebar.collapsed .sidebar-scroll { padding: 8px 0; }
  .sidebar.collapsed .sidebar-action {
    justify-content: center;
    width: calc(100% - 12px);
    margin: 0 6px 4px;
    padding: 8px 0;
    font-size: 0;
  }
  .sidebar.collapsed .nav-item {
    justify-content: center;
    width: calc(100% - 12px);
    margin: 1px 6px;
    padding: 6px 0;
  }
  .sidebar.collapsed .nav-text,
  .sidebar.collapsed .storage-header-actions,
  .sidebar.collapsed .storage-more-btn,
  .sidebar.collapsed .chevron,
  .sidebar.collapsed .nav-children,
  .sidebar.collapsed .empty-hint { display: none; }
  .sidebar.collapsed .sidebar-footer { padding: 8px 4px; }
  .sidebar.collapsed .footer-icons {
    flex-direction: column;
    gap: 4px;
    padding: 4px 0;
  }
}

@media (max-width: 768px) {
  .sidebar-collapse-toggle { display: none; }
  .sidebar {
    position: fixed;
    z-index: 100;
    top: 0;
    bottom: 0;
    left: 0;
    width: min(300px, 82vw);
    transform: translateX(-100%);
    transition: transform 0.22s ease;
    box-shadow: none;
  }
  .sidebar.mobile-open {
    transform: translateX(0);
    box-shadow: var(--shadow-modal);
  }
  .sidebar-overlay {
    position: fixed;
    z-index: 99;
    inset: 0;
    display: block;
    background: rgba(15, 23, 42, 0.28);
  }
  .sidebar-header {
    padding: 12px 14px 12px 16px;
    font-size: 16px;
    gap: 10px;
  }
  .sidebar-scroll {
    padding: 10px 0;
  }
  .sidebar-action {
    width: calc(100% - 20px);
    margin: 0 10px 8px;
    min-height: 44px;
    padding: 10px 14px;
    gap: 10px;
    font-size: 15px;
    border-radius: 10px;
  }
  .sidebar-action .app-icon,
  .nav-item .app-icon {
    width: 20px;
    height: 20px;
  }
  .nav-item {
    width: calc(100% - 20px);
    margin: 2px 10px;
    min-height: 44px;
    padding: 8px 12px;
    gap: 10px;
    font-size: 15px;
    border-radius: 8px;
  }
  .storage-nav-item {
    padding-right: 6px;
  }
  .storage-more-btn {
    width: 34px;
    height: 34px;
  }
  .chevron {
    margin-left: 0;
  }
  .nav-children {
    margin-top: 4px;
    padding-left: 10px;
    padding-right: 10px;
  }
  .empty-hint {
    padding: 10px 8px;
    font-size: 13.5px;
  }
  .sidebar-footer {
    padding: 6px 8px calc(6px + env(safe-area-inset-bottom, 0px));
  }
  .footer-icons {
    padding: 4px 8px;
  }
  .sidebar-resizer { display: none; }
}

.sidebar.resizing { transition: none; }
</style>
