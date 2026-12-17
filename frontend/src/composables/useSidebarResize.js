import { computed, onBeforeUnmount, ref } from 'vue'
import { MIN_SIDEBAR_WIDTH, useSidebarWidth } from './useSidebarWidth'

export function useSidebarResize(isCollapsed, setCollapsed) {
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
      startWidth: isCollapsed() ? railWidth : sidebarWidth.value,
      collapsed: isCollapsed(),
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
      setCollapsed(false)
    }
    if (nextWidth < MIN_SIDEBAR_WIDTH) {
      stopResize(event)
      setCollapsed(true)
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
    if (isCollapsed() && event.key === 'ArrowLeft') {
      event.preventDefault()
      return
    }
    if (isCollapsed() && event.key === 'ArrowRight') {
      setCollapsed(false)
      event.preventDefault()
      return
    }
    if (event.key === 'ArrowLeft') {
      if (sidebarWidth.value <= minSidebarWidth.value) setCollapsed(true)
      else setWidth(sidebarWidth.value - 10)
    }
    else if (event.key === 'ArrowRight') setWidth(sidebarWidth.value + 10)
    else if (event.key === 'Home') setWidth(minSidebarWidth.value)
    else if (event.key === 'End') setWidth(maxSidebarWidth.value)
    else return
    if (isCollapsed()) setCollapsed(false)
    event.preventDefault()
  }

  function resetSidebarWidth() {
    if (!isDesktop()) return
    reset()
    if (isCollapsed()) setCollapsed(false)
  }

  onBeforeUnmount(() => stopResize())

  return {
    sidebarWidth, minSidebarWidth, maxSidebarWidth, sidebarStyle, resizing,
    startResize, moveResize, stopResize, resizeWithKeyboard, resetSidebarWidth,
  }
}
