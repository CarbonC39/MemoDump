<template>
  <Teleport to="body">
    <div
      v-if="visible"
      class="sidebar-action-overlay"
      @click.stop="$emit('close')"
      @contextmenu.prevent="$emit('close')"
    ></div>
    <div
      v-if="visible"
      ref="menuRef"
      class="sidebar-action-menu"
      role="menu"
      :style="menuStyle"
      @click.stop
    >
      <button
        v-for="item in items"
        :key="item.id"
        type="button"
        role="menuitem"
        class="sidebar-action-item"
        :class="{ 'is-danger': item.danger }"
        :disabled="item.disabled"
        @click="onSelect(item)"
      >
        <AppIcon :name="item.icon" :size="18" class="sidebar-action-icon" />
        <span class="sidebar-action-label">{{ item.label }}</span>
      </button>
    </div>
  </Teleport>
</template>

<script setup>
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'
import AppIcon from './AppIcon.vue'

const props = defineProps({
  visible: { type: Boolean, default: false },
  anchorRect: { type: Object, default: null },
  items: { type: Array, default: () => [] },
})

const emit = defineEmits(['close', 'select'])
const menuRef = ref(null)
const menuStyle = ref({ top: '0px', left: '0px', visibility: 'hidden' })

function updatePosition() {
  const rect = props.anchorRect
  const menu = menuRef.value
  if (!rect || !menu) return
  const margin = 8
  const menuWidth = menu.offsetWidth || 196
  const menuHeight = menu.offsetHeight || 160
  const vw = window.innerWidth
  const vh = window.innerHeight

  let left = rect.right - menuWidth
  if (left < margin) left = Math.min(rect.left, vw - menuWidth - margin)
  left = Math.max(margin, Math.min(left, vw - menuWidth - margin))

  const below = rect.bottom + 6
  const above = rect.top - menuHeight - 6
  const top = below + menuHeight <= vh - margin
    ? below
    : (above >= margin ? above : Math.max(margin, vh - menuHeight - margin))

  menuStyle.value = {
    top: `${Math.round(top)}px`,
    left: `${Math.round(left)}px`,
    visibility: 'visible',
  }
}

function onSelect(item) {
  if (item.disabled) return
  emit('select', item.id)
  emit('close')
}

function onKeydown(event) {
  if (event.key === 'Escape' && props.visible && !event.defaultPrevented) {
    event.preventDefault()
    event.stopPropagation()
    emit('close')
  }
}

function onResize() {
  if (props.visible) emit('close')
}

watch(
  () => [props.visible, props.anchorRect],
  async ([visible]) => {
    if (visible) {
      menuStyle.value = { top: '0px', left: '0px', visibility: 'hidden' }
      window.addEventListener('keydown', onKeydown, true)
      window.addEventListener('resize', onResize)
      await nextTick()
      updatePosition()
    } else {
      window.removeEventListener('keydown', onKeydown, true)
      window.removeEventListener('resize', onResize)
    }
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown, true)
  window.removeEventListener('resize', onResize)
})
</script>

<style scoped>
.sidebar-action-overlay {
  position: fixed;
  inset: 0;
  z-index: 1190;
}
.sidebar-action-menu {
  position: fixed;
  z-index: 1200;
  min-width: 184px;
  max-width: calc(100vw - 16px);
  padding: 5px;
  background: var(--bg-card);
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  box-shadow: var(--shadow-modal);
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.sidebar-action-item {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  min-height: 42px;
  padding: 8px 12px;
  border: none;
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--text);
  font-family: inherit;
  font-size: 14.5px;
  font-weight: 500;
  text-align: left;
  cursor: pointer;
  transition: background-color 0.12s, color 0.12s;
}
.sidebar-action-item:hover:not(:disabled),
.sidebar-action-item:active:not(:disabled) {
  background: var(--primary-bg);
  color: var(--primary-dark);
}
.sidebar-action-item:disabled {
  opacity: 0.5;
  cursor: default;
}
.sidebar-action-icon {
  color: var(--text-secondary);
  flex-shrink: 0;
}
.sidebar-action-item:hover:not(:disabled) .sidebar-action-icon,
.sidebar-action-item:active:not(:disabled) .sidebar-action-icon {
  color: var(--primary);
}
.sidebar-action-label {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.sidebar-action-item.is-danger {
  color: var(--danger);
}
.sidebar-action-item.is-danger .sidebar-action-icon {
  color: var(--danger);
}
.sidebar-action-item.is-danger:hover:not(:disabled),
.sidebar-action-item.is-danger:active:not(:disabled) {
  background: var(--danger-light);
  color: var(--danger);
}
.sidebar-action-item.is-danger:hover:not(:disabled) .sidebar-action-icon,
.sidebar-action-item.is-danger:active:not(:disabled) .sidebar-action-icon {
  color: var(--danger);
}
</style>
