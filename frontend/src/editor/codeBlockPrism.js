import { CodeBlock } from '@tiptap/extension-code-block'
import { Plugin } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { VueNodeViewRenderer } from '@tiptap/vue-3'
import CodeBlockView from '../components/CodeBlockView.vue'
import { tokenizeCodeSpans } from './tiptapCodeLanguages'

export const CodeBlockPrism = CodeBlock.extend({
  addProseMirrorPlugins() {
    const type = this.type
    function highlight(doc) {
      const decorations = []
      doc.descendants((node, pos) => {
        if (node.type !== type) return
        for (const { from, to, className } of tokenizeCodeSpans(node.textContent, node.attrs.language)) {
          decorations.push(Decoration.inline(pos + 1 + from, pos + 1 + to, { class: className }))
        }
        return false
      })
      return DecorationSet.create(doc, decorations)
    }
    return [
      ...this.parent?.() ?? [],
      new Plugin({
        state: {
          init: (_, state) => highlight(state.doc),
          apply: (tr, decorations) => tr.docChanged ? highlight(tr.doc) : decorations,
        },
        props: {
          decorations(state) {
            return this.getState(state)
          },
        },
      }),
    ]
  },

  addNodeView() {
    return VueNodeViewRenderer(CodeBlockView)
  },
})
