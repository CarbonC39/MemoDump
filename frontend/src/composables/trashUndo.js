// Both API clients return the exact trash ID created by a successful delete.
export function trashUndoOptions({ api, ids, loadAll, showToast, t }) {
  if (!ids.length) return {}
  return {
    actionLabel: t('toast.undo'),
    async onAction() {
      const results = await Promise.allSettled(ids.map(async id => api.trashRestore(id)))
      try {
        await loadAll()
        if (results.every(result => result.status === 'fulfilled')) return
      } catch {
        // Report refresh failures using the same feedback as restore failures.
      }
      showToast(t('toast.restoreFailed'), { variant: 'error' })
    },
  }
}
