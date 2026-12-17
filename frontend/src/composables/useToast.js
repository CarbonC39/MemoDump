import { readonly, ref } from 'vue'

const toasts = ref([])
const visibleToasts = readonly(toasts)
const timers = new Map()
let nextId = 0

export function dismissToast(id) {
  clearTimeout(timers.get(id))
  timers.delete(id)
  toasts.value = toasts.value.filter(toast => toast.id !== id)
}

export function showToast(message, { actionLabel, onAction, duration = 3200, variant = 'info' } = {}) {
  const id = nextId++
  toasts.value.push({
    id, message, actionLabel, variant,
    onAction: onAction && (() => {
      if (!timers.has(id)) return
      dismissToast(id)
      return onAction()
    }),
  })
  timers.set(id, setTimeout(() => dismissToast(id), duration))
  return id
}

export function useToast() {
  return { toasts: visibleToasts, showToast, dismissToast }
}
