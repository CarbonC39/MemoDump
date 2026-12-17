import { Image } from '@tiptap/extension-image'
import { resolvePending } from '../composables/mediaOutbox'

export const TiptapImage = Image.extend({
  addOptions() {
    return { ...this.parent(), imageLoadFailedTitle: () => 'Image failed to load' }
  },

  addNodeView() {
    return ({ node, HTMLAttributes }) => {
      const dom = document.createElement('img')
      dom.addEventListener('error', () => {
        dom.classList.add('image-load-failed')
        dom.title = this.options.imageLoadFailedTitle()
      })
      for (const [name, value] of Object.entries(HTMLAttributes)) {
        if (name !== 'src' && value != null) dom.setAttribute(name, value)
      }
      if (node.attrs.src) dom.setAttribute('src', resolvePending(node.attrs.src))
      return { dom }
    }
  },
})
