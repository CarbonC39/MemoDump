<template>
  <section class="trash-page">
    <p v-if="error" class="trash-error" role="alert">{{ error }}</p>
    <p v-else-if="loading" class="trash-muted" role="status">{{ t('trash.loading') }}</p>
    <div v-else-if="!items.length" class="trash-empty-state">
      <AppIcon name="delete_outline" :size="56" class="trash-empty-icon" />
      <p>{{ t('trash.noItems') }}</p>
    </div>
    <NoteWaterfall v-if="cards.length" v-model:hovered-note-path="hoveredNotePath" :notes="cards" :draggable="false" :trash="true" @contextmenu="openMenu" />
    <ContextMenu :visible="menu.visible" :x="menu.x" :y="menu.y" trash @restore="menuRestore" @delete="menuRemove" @close="closeMenu" />
  </section>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, provide, reactive, ref, watchEffect } from 'vue'
import api from '../api'
import { useI18n } from '../i18n'
import AppIcon from './AppIcon.vue'
import NoteWaterfall from './NoteWaterfall.vue'
import ContextMenu from './ContextMenu.vue'
import { useCardLayout } from '../composables/useCardLayout'
import { isTimestampName, stripMarkdown } from '../utils'

const props = defineProps({ confirm: { type: Function, required: true } })
const emit = defineEmits(['restored', 'changed', 'state'])
const { t } = useI18n()
const items = ref([])
const busy = ref(false)
const loading = ref(true)
const error = ref('')
const hoveredNotePath = ref(null)
const menu = reactive({ visible: false, x: 0, y: 0, note: null })
const layout = useCardLayout({ loadNote: id => api.trashRead(id) })
provide('layout', layout)
const cards = computed(() => items.value.map(entry => ({
  ...entry,
  path: entry.id,
  hasCustomName: entry.kind === 'folder' || !isTimestampName(entry.name),
  plainPreview: stripMarkdown(entry.kind === 'folder' ? entry.originalPath : entry.preview || ''),
})))
watchEffect(() => emit('state', { count: items.value.length, busy: busy.value || loading.value }))
function openMenu(event, note) {
  if (busy.value) return
  const rect = event.currentTarget.getBoundingClientRect()
  const x = event.type === 'contextmenu' ? event.clientX : rect.right
  const y = event.type === 'contextmenu' ? event.clientY : rect.bottom + 4
  Object.assign(menu, { note, visible: true,
    x: Math.max(4, Math.min(x, window.innerWidth - 210)),
    y: Math.max(4, Math.min(y, window.innerHeight - 112)),
  })
}
function closeMenu() { menu.visible = false; menu.note = null }
function menuRestore() {
  const entry = menu.note
  closeMenu()
  if (entry) restore(entry)
}
function menuRemove() {
  const entry = menu.note
  closeMenu()
  if (entry) remove(entry)
}

const message = e => e?.response?.data?.error?.message || e?.response?.data?.error || e?.message || t('trash.failed')

async function load() {
  try { items.value = (await api.trashList()).data.items; error.value = '' }
  catch (e) { error.value = String(message(e)) }
  finally { loading.value = false }
}
async function run(action) {
  if (busy.value) return
  busy.value = true
  try { await action(); await load(); emit('changed') }
  catch (e) { error.value = String(message(e)) }
  finally { busy.value = false }
}
function restore(entry) {
  return run(async () => {
    const { data } = await api.trashRestore(entry.id)
    emit('restored', data)
  })
}
async function remove(entry) {
  if (await props.confirm({ title: t('trash.deletePermanently'), message: t('trash.permanentWarning'), okLabel: t('trash.deletePermanently'), danger: true })) {
    await run(() => api.trashDelete(entry.id))
  }
}
async function empty() {
  if (await props.confirm({ title: t('trash.empty'), message: t('trash.permanentWarning'), okLabel: t('trash.empty'), danger: true })) await run(() => api.trashEmpty())
}
function onKeydown(e) {
  if (e.key === 'Escape' && menu.visible && !e.defaultPrevented) {
    e.preventDefault()
    closeMenu()
  }
}
defineExpose({ empty })
onMounted(() => {
  load()
  window.addEventListener('keydown', onKeydown)
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
})
</script>

<style scoped>
.trash-page { padding: 20px 24px; }
.trash-muted, .trash-error { padding: 12px 0; font-size: 13px; }
.trash-muted { color: var(--text-muted); }
.trash-error { color: var(--danger); }
.trash-empty-state { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; padding: 80px 20px; color: var(--text-muted); }
.trash-empty-state p { font-size: 14px; }
.trash-empty-icon { color: var(--border); }
@media (max-width: 768px) { .trash-page { padding: 10px 12px; } }
</style>
