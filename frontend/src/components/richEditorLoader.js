let editorModulePromise = null

export function preloadRichEditor() {
  if (!editorModulePromise) {
    editorModulePromise = import('./TiptapEditor.vue').catch(error => {
      // A retry must issue a fresh chunk request instead of reusing a rejected promise.
      editorModulePromise = null
      throw error
    })
  }
  return editorModulePromise
}
