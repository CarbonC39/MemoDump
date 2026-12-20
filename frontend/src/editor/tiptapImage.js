import { nodeInputRule, nodePasteRule } from '@tiptap/core'
import { Image } from '@tiptap/extension-image'
import { resolvePending } from '../composables/mediaOutbox'

// Match `![alt](src)` or `![alt](src "title")` (allowing empty alt, spaces in title,
// and adjacent CJK characters without requiring a leading space).
const IMAGE_MD_INPUT_RE = /!\[([^\]]*)\]\((\S+?)(?:\s+"([^"]*)")?\)$/
const IMAGE_MD_PASTE_RE = /!\[([^\]]*)\]\((\S+?)(?:\s+"([^"]*)")?\)/g

function isEscaped(text, index) {
  let backslashes = 0
  for (let i = index - 1; i >= 0 && text[i] === '\\'; i--) {
    backslashes++
  }
  return backslashes % 2 === 1
}

function isSafeImageSrc(src) {
  const value = String(src || '').trim()
  if (!value) return false
  return !/^(?:javascript|vbscript):/i.test(value)
}

function unwrapAngleUrl(raw) {
  const trimmed = String(raw || '').trim()
  if (trimmed.startsWith('<') && trimmed.endsWith('>')) {
    return trimmed.slice(1, -1)
  }
  return trimmed
}

function parseImageMatch(match) {
  const src = unwrapAngleUrl(match[2])
  if (!isSafeImageSrc(src)) return null
  return {
    src,
    alt: match[1] || null,
    title: match[3] ? match[3] : null,
  }
}

export const TiptapImage = Image.extend({
  addOptions() {
    return { ...this.parent(), imageLoadFailedTitle: () => 'Image failed to load' }
  },

  addInputRules() {
    return [
      nodeInputRule({
        find: (text) => {
          const match = IMAGE_MD_INPUT_RE.exec(text)
          if (!match) return null
          if (isEscaped(text, match.index)) return null
          const attrs = parseImageMatch(match)
          if (!attrs) return null
          return {
            index: match.index,
            text: match[0],
            data: attrs,
          }
        },
        type: this.type,
        getAttributes: (match) => match.data,
      }),
    ]
  },

  addPasteRules() {
    return [
      nodePasteRule({
        find: (text) => {
          IMAGE_MD_PASTE_RE.lastIndex = 0
          const matches = []
          let match
          while ((match = IMAGE_MD_PASTE_RE.exec(text)) !== null) {
            if (isEscaped(text, match.index)) continue
            const attrs = parseImageMatch(match)
            if (!attrs) continue
            matches.push({
              index: match.index,
              text: match[0],
              data: attrs,
            })
          }
          return matches
        },
        type: this.type,
        getAttributes: (match) => match.data,
      }),
    ]
  },

  addNodeView() {
    return ({ node, HTMLAttributes }) => {
      const dom = document.createElement('img')
      const applyAttributes = (currentNode, attrs) => {
        for (const [name, value] of Object.entries(attrs || {})) {
          if (name === 'src') continue
          if (value == null) dom.removeAttribute(name)
          else dom.setAttribute(name, value)
        }
        dom.classList.remove('image-load-failed')
        if (currentNode.attrs.title) dom.title = currentNode.attrs.title
        else dom.removeAttribute('title')
        if (currentNode.attrs.src) {
          dom.setAttribute('src', resolvePending(currentNode.attrs.src))
        } else {
          dom.removeAttribute('src')
        }
      }
      dom.addEventListener('error', () => {
        dom.classList.add('image-load-failed')
        dom.title = this.options.imageLoadFailedTitle()
      })
      applyAttributes(node, HTMLAttributes)
      return {
        dom,
        update(updatedNode) {
          if (updatedNode.type !== node.type) return false
          node = updatedNode
          applyAttributes(updatedNode, {
            alt: updatedNode.attrs.alt,
            title: updatedNode.attrs.title,
            width: updatedNode.attrs.width,
            height: updatedNode.attrs.height,
          })
          return true
        },
      }
    }
  },
})
