import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

export const SIDEBAR_WIDTH_KEY = 'memodump_sidebar_width'
export const DEFAULT_SIDEBAR_WIDTH = 240
export const MIN_SIDEBAR_WIDTH = 140
export const MAX_SIDEBAR_WIDTH = 420
export const MIN_CONTENT_WIDTH = 320

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

function readPreferredWidth() {
  try {
    const storage = globalThis.localStorage
    const value = Number(storage?.getItem(SIDEBAR_WIDTH_KEY))
    if (Number.isFinite(value) && value > 0) return clamp(value, MIN_SIDEBAR_WIDTH, MAX_SIDEBAR_WIDTH)
  } catch (_) {}
  return DEFAULT_SIDEBAR_WIDTH
}

export function useSidebarWidth() {
  const preferredWidth = ref(readPreferredWidth())
  const viewportWidth = ref(typeof window === 'undefined' ? 1280 : window.innerWidth)
  const maxWidth = computed(() => Math.min(MAX_SIDEBAR_WIDTH, Math.max(0, viewportWidth.value - MIN_CONTENT_WIDTH)))
  const minWidth = computed(() => Math.min(MIN_SIDEBAR_WIDTH, maxWidth.value))
  const width = computed(() => clamp(preferredWidth.value, minWidth.value, maxWidth.value))

  function persist(value) {
    try { globalThis.localStorage?.setItem(SIDEBAR_WIDTH_KEY, String(value)) } catch (_) {}
  }

  function setWidth(value) {
    const next = clamp(Number(value) || DEFAULT_SIDEBAR_WIDTH, minWidth.value, maxWidth.value)
    preferredWidth.value = next
    persist(next)
  }

  function reset() {
    setWidth(DEFAULT_SIDEBAR_WIDTH)
  }

  function onResize() {
    viewportWidth.value = window.innerWidth
  }

  onMounted(() => window.addEventListener('resize', onResize))
  onBeforeUnmount(() => window.removeEventListener('resize', onResize))

  return { width, preferredWidth, minWidth, maxWidth, setWidth, reset }
}
