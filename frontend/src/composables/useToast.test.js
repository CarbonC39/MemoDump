import { expect, it, vi } from 'vitest'
import { useToast } from './useToast'

it('shares toasts, dismisses by ID and expires each toast independently', () => {
  vi.useFakeTimers()
  const { showToast, dismissToast, toasts } = useToast()
  try {
    const action = vi.fn()
    const first = showToast('Deleted', { actionLabel: 'Undo', onAction: action, variant: 'info' })
    const second = showToast('Short', { duration: 50 })
    expect(useToast().toasts.value.map(toast => toast.id)).toEqual([first, second])
    vi.advanceTimersByTime(50)
    const [toast] = toasts.value
    expect(toast).toMatchObject({ message: 'Deleted', actionLabel: 'Undo', variant: 'info' })
    toast.onAction()
    toast.onAction()
    expect(action).toHaveBeenCalledOnce()
    expect(toasts.value).toEqual([])
    dismissToast(showToast('Dismissed'))
    showToast('Default duration')
    vi.advanceTimersByTime(3199)
    expect(toasts.value).toHaveLength(1)
    vi.advanceTimersByTime(1)
    expect(toasts.value).toEqual([])
  } finally {
    vi.useRealTimers()
  }
})
