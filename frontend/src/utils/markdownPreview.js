import DOMPurify from 'dompurify'
import { Marked, Renderer } from 'marked'
import { unified } from 'unified'
import remarkParse from 'remark-parse'
import remarkGfm from 'remark-gfm'
import { highlightCodeHtml } from '../editor/tiptapCodeLanguages'
import { applyCjkMarkdownRules } from '../editor/cjkMarkdown'

const taskParser = unified().use(remarkParse).use(remarkGfm)
const baseRenderer = new Renderer()

function stripLeadingCheckbox(tokens) {
  if (!Array.isArray(tokens) || tokens.length === 0) return []
  const [first, ...rest] = tokens
  if (first.type === 'checkbox') return rest
  if (first.type === 'paragraph' && first.tokens?.[0]?.type === 'checkbox') {
    const inner = first.tokens.slice(1)
    if (inner.length === 0) return rest
    return [{ ...first, tokens: inner }, ...rest]
  }
  return tokens
}

export function renderMarkdownPreview(markdown, resolveImageUrl = src => src) {
  let taskIndex = 0
  const marked = new Marked({
    gfm: true,
    renderer: {
      code({ text, lang }) {
        const language = lang?.trim().split(/\s+/)[0] ?? ''
        const className = /^[a-z0-9_+-]+$/i.test(language) ? ` class="language-${language}"` : ''
        return `<pre><code${className}>${highlightCodeHtml(text.replace(/\n$/, ''), language)}\n</code></pre>\n`
      },
      checkbox({ checked }) {
        return `<input type="checkbox" data-task-index="${taskIndex++}"${checked ? ' checked' : ''}>`
      },
      listitem(item) {
        if (!item.task) {
          return baseRenderer.listitem.call(this, item)
        }
        const checkboxHtml = this.checkbox({ checked: !!item.checked })
        const bodyTokens = stripLeadingCheckbox(item.tokens).map((token) => (
          token.type === 'text'
            ? {
                ...token,
                type: 'paragraph',
                tokens: token.tokens ?? [{ type: 'text', raw: token.raw, text: token.text, escaped: token.escaped }],
              }
            : token
        ))
        const bodyHtml = this.parser.parse(bodyTokens)
        return `<li class="task-list-item" data-checked="${item.checked ? 'true' : 'false'}"><label class="task-checkbox-label">${checkboxHtml}</label><div class="task-item-content">${bodyHtml}</div></li>\n`
      },
      html() {
        return ''
      },
      image(token) {
        const href = resolveImageUrl(token.href)
        return baseRenderer.image.call(this, { ...token, href })
      },
      table(token) {
        return `<div class="tableWrapper">${baseRenderer.table.call(this, token)}</div>\n`
      },
    },
  })
  applyCjkMarkdownRules(marked)
  const purifier = DOMPurify(window)
  purifier.addHook('uponSanitizeAttribute', (node, attribute) => {
    if (node.tagName === 'IMG' && attribute.attrName === 'src' && attribute.attrValue.startsWith('blob:')) {
      attribute.forceKeepAttr = true
    }
  })
  return purifier.sanitize(marked.parse(markdown || ''))
}

export function toggleTaskCheckboxInMarkdown(markdown, taskIndex) {
  if (!Number.isInteger(taskIndex) || taskIndex < 0) return markdown
  let index = 0
  let offset
  function visit(node) {
    if (typeof node.checked === 'boolean' && node.type === 'listItem' && index++ === taskIndex) {
      const start = node.position.start.offset
      const marker = /^(?:[-+*]|\d{1,9}[.)])[ \t]+\[([ xX])\]/.exec(markdown.slice(start))
      if (marker) offset = start + marker[0].length - 2
    }
    for (const child of node.children || []) visit(child)
  }
  visit(taskParser.parse(markdown))
  if (offset === undefined) return markdown
  const checked = markdown[offset] === ' '
  return markdown.slice(0, offset) + (checked ? 'x' : ' ') + markdown.slice(offset + 1)
}
