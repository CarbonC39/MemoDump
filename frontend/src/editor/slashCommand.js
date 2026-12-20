import { Extension } from '@tiptap/core'
import { Plugin } from '@tiptap/pm/state'
import { shallowReactive } from 'vue'
import { Heading1, Heading2, Heading3, List, ListOrdered, ListTodo, Quote, Code2, Table2, Minus, Image } from '@lucide/vue'

function command(id, icon, label, keywords, apply) {
  return {
    id, icon, label, labelKey: `editor.slash.${id}`, keywords,
    run(editor, range, ctx = {}) {
      if (id === 'image') {
        const pos = range ? range.from : editor.state.selection.from
        const chain = editor.chain().focus()
        if (range) chain.deleteRange(range)
        chain.run()
        ctx.onInsertImage?.(editor, pos)
        return true
      }
      if (!apply(editor.can().chain()).run()) return false
      const chain = editor.chain().focus()
      if (range) chain.deleteRange(range)
      return apply(chain).run()
    },
  }
}

export const SLASH_COMMANDS = [
  command('h1', Heading1, 'Heading 1', ['heading', 'title'], chain => chain.setHeading({ level: 1 })),
  command('h2', Heading2, 'Heading 2', ['heading', 'subtitle'], chain => chain.setHeading({ level: 2 })),
  command('h3', Heading3, 'Heading 3', ['heading', 'subtitle'], chain => chain.setHeading({ level: 3 })),
  command('bulletList', List, 'Bullet list', ['unordered', 'bullets'], chain => chain.toggleBulletList()),
  command('orderedList', ListOrdered, 'Numbered list', ['ordered', 'numbered'], chain => chain.toggleOrderedList()),
  command('taskList', ListTodo, 'Task list', ['todo', 'checkbox'], chain => chain.toggleTaskList()),
  command('blockquote', Quote, 'Blockquote', ['quote'], chain => chain.toggleBlockquote()),
  command('codeBlock', Code2, 'Code block', ['code', 'fence'], chain => chain.setCodeBlock()),
  command('image', Image, 'Image', ['photo', 'picture', 'upload', 'img'], (chain, editor, ctx) => {
    ctx.onInsertImage?.(editor)
    return true
  }),
  command('table', Table2, 'Table', ['grid'], chain => chain.insertTable({ rows: 3, cols: 3, withHeaderRow: true })),
  command('horizontalRule', Minus, 'Horizontal rule', ['divider', 'separator'], chain => chain.setHorizontalRule()),
]

export function findSlashMatch(view) {
  const { $cursor } = view.state.selection
  if (view.composing || !$cursor?.parent.isTextblock || $cursor.parent.type.name === 'codeBlock') return null
  const before = $cursor.parent.textBetween(0, $cursor.parentOffset, '\n', node => node.type.name === 'hardBreak' ? '\n' : '\uFFFC')
  const match = /(?:^|\s)\/([^\s\/]*)$/.exec(before)
  if (!match || match.index + match[0].length !== before.length) return null
  const query = match[1]
  return { query, range: { from: $cursor.pos - query.length - 1, to: $cursor.pos } }
}

export function filterSlashCommands(query, translate) {
  const needle = query.toLowerCase()
  return SLASH_COMMANDS.filter(item =>
    [item.id, ...item.keywords, translate(item)].some(value => value.toLowerCase().includes(needle)),
  )
}

export const SlashCommand = Extension.create({
  name: 'slashCommand',
  priority: 110,

  addOptions() {
    return { translate: item => item.label, enabled: () => true, onInsertImage: null }
  },

  addStorage() {
    return {
      menu: shallowReactive({ open: false, items: [], selectedIndex: 0, coords: null, selectItem: null }),
    }
  },

  addProseMirrorPlugins() {
    const { editor } = this
    const { menu } = this.storage
    const { translate, enabled, onInsertImage } = this.options
    let current = null
    let dismissedAt = null
    let compositionTimer

    function refresh(view) {
      const match = findSlashMatch(view)
      if (!view.composing && match?.range.from !== dismissedAt) dismissedAt = null
      const next = enabled() && view.editable && view.hasFocus() && match?.range.from !== dismissedAt ? match : null
      if (!next || next.query !== current?.query || next.range.from !== current?.range.from) {
        menu.selectedIndex = 0
      }
      current = next
      menu.items = next ? filterSlashCommands(next.query, translate) : []
      menu.open = menu.items.length > 0
      menu.coords = menu.open && typeof Range.prototype.getClientRects === 'function'
        ? view.coordsAtPos(next.range.to)
        : null
    }

    menu.selectItem = item => {
      refresh(editor.view)
      if (!menu.open || !menu.items.includes(item)) return false
      return item.run(editor, current.range, { onInsertImage })
    }

    return [new Plugin({
      view(view) {
        const reposition = () => { if (menu.open) refresh(view) }
        window.addEventListener('scroll', reposition, true)
        window.addEventListener('resize', reposition)
        return {
          update: refresh,
          destroy() {
            clearTimeout(compositionTimer)
            window.removeEventListener('scroll', reposition, true)
            window.removeEventListener('resize', reposition)
            menu.open = false
          },
        }
      },
      props: {
        handleDOMEvents: {
          focus: view => { refresh(view) },
          blur: () => { menu.open = false },
          compositionstart: () => { menu.open = false },
          compositionend: view => {
            clearTimeout(compositionTimer)
            compositionTimer = setTimeout(() => refresh(view), 0)
          },
        },
        handleKeyDown(view, event) {
          if (!enabled() || view.composing || event.isComposing || !menu.open) return false
          switch (event.key) {
            case 'ArrowDown':
              menu.selectedIndex = (menu.selectedIndex + 1) % menu.items.length
              return true
            case 'ArrowUp':
              menu.selectedIndex = (menu.selectedIndex + menu.items.length - 1) % menu.items.length
              return true
            case 'Enter':
            case 'Tab':
              menu.selectItem(menu.items[menu.selectedIndex])
              return true
            case 'Escape':
              dismissedAt = current.range.from
              refresh(view)
              return true
            default:
              return false
          }
        },
      },
    })]
  },
})
