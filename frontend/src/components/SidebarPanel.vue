<template>
  <div v-if="mobileOpen" class="sidebar-overlay" @click="$emit('update:mobile-open', false)"></div>

  <aside class="sidebar" :class="{ 'mobile-open': mobileOpen, collapsed, resizing }" :style="sidebarStyle">
    <div class="sidebar-header">
      <img class="brand-icon" src="/favicon.ico" width="22" height="22" alt="Logo" />
      <span class="brand">{{ t('login.brand') }}</span>
      <button
        class="btn btn-icon btn-ghost theme-toggle-sidebar"
        :title="themeIcon === 'light_mode' ? 'Switch to light' : 'Switch to dark'"
        @click="$emit('toggle-theme')"
      >
        <span class="material-icons-outlined">{{ themeIcon }}</span>
      </button>
      <button
        class="btn btn-icon btn-ghost sidebar-collapse-toggle"
        :class="{ collapsed }"
        :title="collapsed ? t('sidebar.expand') : t('sidebar.collapse')"
        :aria-label="collapsed ? t('sidebar.expand') : t('sidebar.collapse')"
        @click="$emit('update:collapsed', !collapsed)"
      >
        <span class="material-icons-outlined">menu</span>
      </button>
    </div>

    <div class="sidebar-scroll">
      <button class="sidebar-action" :title="t('sidebar.newNote')" @click="$emit('new-note')">
        <span class="material-icons-outlined">edit_note</span>
        {{ t('sidebar.newNote') }}
      </button>

      <div class="sidebar-nav">
        <div class="nav-item" :title="t('sidebar.search')" @click="$emit('open-search')">
          <span class="material-icons-outlined">search</span>
          <span class="nav-text">{{ t('sidebar.search') }}</span>
        </div>

        <div class="nav-item" :class="{ active: allNotesActive }" :title="t('sidebar.allNotes')" @click="$emit('open-all')">
          <span class="material-icons-outlined">sticky_note_2</span>
          <span class="nav-text">{{ t('sidebar.allNotes') }}</span>
        </div>

        <button class="nav-item trash-nav" :class="{ active: trashActive }" :title="t('sidebar.trash')" @click="$emit('open-trash')">
          <span class="material-icons-outlined">delete_outline</span>
          <span class="nav-text">{{ t('sidebar.trash') }}</span>
        </button>

        <div class="nav-item storage-nav-item" :title="t('sidebar.storage')" @click="onStorageClick">
          <span class="material-icons-outlined">folder_open</span>
          <span class="nav-text">{{ t('sidebar.storage') }}</span>
          <div class="storage-header-actions" @click.stop>
            <button class="fa-btn-sm" :title="t('modals.newFolder')" @click="$emit('new-folder', '')">
              <span class="material-icons-outlined">create_new_folder</span>
            </button>
            <button class="fa-btn-sm" :title="t('editor.newNote')" @click="$emit('new-note-in', '')">
              <span class="material-icons-outlined">note_add</span>
            </button>
            <button
              class="fa-btn-sm"
              :disabled="uploadingFiles"
              :title="uploadingFiles ? t('notes.importing') : t('notes.importMd')"
              @click="triggerFileInput"
            >
              <span class="material-icons-outlined">upload_file</span>
            </button>
            <input
              ref="fileInputRef"
              class="hidden-file-input"
              type="file"
              accept=".md,.txt"
              multiple
              @change="$emit('file-change', $event)"
            />
          </div>
          <span class="material-icons-outlined chevron" :class="{ expanded: storageExpanded }">
            chevron_right
          </span>
        </div>

        <div v-show="storageExpanded" class="nav-children">
          <div
            v-show="dragging"
            class="root-drop-zone"
            :class="{ 'drag-over': rootDropOver }"
            @dragover.prevent="$emit('update:root-drop-over', true)"
            @dragleave="$emit('update:root-drop-over', false)"
            @drop.prevent="$emit('drop-root', $event)"
          >
            <span class="material-icons-outlined">home</span>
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
          <span class="material-icons-outlined">folder_open</span>
        </button>
        <button v-if="!serverNoAuth" class="btn btn-icon" :title="t('sidebar.signOut')" @click="$emit('logout')">
          <span class="material-icons-outlined">logout</span>
        </button>
        <button
          class="btn btn-icon"
          :class="{ active: settingsActive }"
          :title="t('sidebar.settings')"
          @click="$emit('toggle-settings')"
        >
          <span class="material-icons-outlined">settings</span>
        </button>
        <InfoTooltip
          v-if="isLocalBuild"
          class="local-storage-indicator"
          icon="storage"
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
      aria-label="Resize sidebar"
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
import { computed, onBeforeUnmount, ref } from 'vue'
import { useI18n } from '../i18n'
import { MIN_SIDEBAR_WIDTH, useSidebarWidth } from '../composables/useSidebarWidth'
import FolderNode from './FolderNode.vue'
import InfoTooltip from './InfoTooltip.vue'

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
const { width: sidebarWidth, minWidth: minSidebarWidth, maxWidth: maxSidebarWidth, setWidth, reset } = useSidebarWidth()
const sidebarStyle = computed(() => ({ '--sidebar-expanded-width': `${sidebarWidth.value}px` }))
const resizing = ref(false)
let resizeState = null
let resizeElement = null

function isDesktop() {
  return typeof window !== 'undefined' && window.innerWidth > 768
}

function startResize(event) {
  if (!isDesktop() || event.button !== 0) return
  event.preventDefault()
  const pointerId = event.pointerId ?? 1
  const railWidth = event.currentTarget.parentElement.getBoundingClientRect().width || 52
  resizeState = { pointerId, startX: event.clientX,
    startWidth: props.collapsed ? railWidth : sidebarWidth.value,
    collapsed: props.collapsed,
  }
  resizing.value = true
  resizeElement = event.currentTarget
  let captured = false
  if (typeof resizeElement?.setPointerCapture === 'function') {
    try {
      resizeElement.setPointerCapture(pointerId)
      captured = resizeElement.hasPointerCapture?.(pointerId) ?? true
    } catch (_) {}
  }
  if (!captured) {
    window.addEventListener('pointermove', moveResize)
    window.addEventListener('pointerup', stopResize)
    window.addEventListener('pointercancel', stopResize)
  }
}

function moveResize(event) {
  if (!resizeState || !isDesktop()) return
  if (event.pointerId != null && event.pointerId !== resizeState.pointerId) return
  const nextWidth = resizeState.startWidth + event.clientX - resizeState.startX
  if (resizeState.collapsed) {
    if (nextWidth < MIN_SIDEBAR_WIDTH) return
    resizeState.collapsed = false
    emit('update:collapsed', false)
  }
  if (nextWidth < MIN_SIDEBAR_WIDTH) {
    stopResize(event)
    emit('update:collapsed', true)
    return
  }
  setWidth(nextWidth)
}

function stopResize(event) {
  if (!resizeState || (event?.pointerId != null && event.pointerId !== resizeState.pointerId)) return
  const pointerId = resizeState.pointerId
  resizeState = null
  resizing.value = false
  window.removeEventListener('pointermove', moveResize)
  window.removeEventListener('pointerup', stopResize)
  window.removeEventListener('pointercancel', stopResize)
  if (resizeElement?.hasPointerCapture?.(pointerId)) {
    try { resizeElement.releasePointerCapture(pointerId) } catch (_) {}
  }
  resizeElement = null
}

function resizeWithKeyboard(event) {
  if (!isDesktop()) return
  if (props.collapsed && event.key === 'ArrowLeft') {
    event.preventDefault()
    return
  }
  if (props.collapsed && event.key === 'ArrowRight') {
    emit('update:collapsed', false)
    event.preventDefault()
    return
  }
  if (event.key === 'ArrowLeft') {
    if (sidebarWidth.value <= minSidebarWidth.value) emit('update:collapsed', true)
    else setWidth(sidebarWidth.value - 10)
  }
  else if (event.key === 'ArrowRight') setWidth(sidebarWidth.value + 10)
  else if (event.key === 'Home') setWidth(minSidebarWidth.value)
  else if (event.key === 'End') setWidth(maxSidebarWidth.value)
  else return
  if (props.collapsed) emit('update:collapsed', false)
  event.preventDefault()
}

function resetSidebarWidth() {
  if (!isDesktop()) return
  reset()
  if (props.collapsed) emit('update:collapsed', false)
}

onBeforeUnmount(() => stopResize())

function triggerFileInput() {
  fileInputRef.value?.click()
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
  margin-right: 8px;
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
.sidebar-action .material-icons-outlined {
  color: var(--primary);
  font-size: 18px;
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
.nav-item .material-icons-outlined {
  color: var(--text-secondary);
  font-size: 18px;
}
.nav-item.active .material-icons-outlined { color: var(--primary); }
.nav-text {
  flex: 1;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.chevron {
  margin-left: auto;
  color: var(--text-muted) !important;
  font-size: 16px !important;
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
.fa-btn-sm .material-icons-outlined { font-size: 15px; }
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
.root-drop-zone .material-icons-outlined { font-size: 15px; }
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
.local-storage-indicator :deep(.info-tooltip-trigger .material-icons-outlined) { font-size: 20px; }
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
  right: 3px;
  bottom: 0;
  width: 1px;
  content: '';
  background: transparent;
}
.sidebar-resizer:hover::after,
.sidebar-resizer:focus-visible::after { background: var(--primary); }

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
    left: -260px;
    width: 240px;
    transition: left 0.2s ease;
  }
  .sidebar.mobile-open { left: 0; }
  .sidebar-overlay {
    position: fixed;
    z-index: 99;
    inset: 0;
    display: block;
    background: rgba(0, 0, 0, 0.25);
  }
  .sidebar-resizer { display: none; }
}

.sidebar.resizing { transition: none; }
</style>
