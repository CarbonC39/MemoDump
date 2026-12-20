import { Marked } from 'marked'
import { applyCjkMarkdownRules } from './cjkMarkdown'

const htmlEscape = value => value.replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char])
const htmlEscapeEntities = value => value.replace(
  /&(?:#\d+|#x[\da-f]+|[a-z][\da-z]*);|[&<>"']/gi,
  part => part.length === 1 ? htmlEscape(part) : part,
)
const lf = value => value.replace(/\r\n?/g, '\n')
const emptyTask = /^\[([ xX])\]$/

function taskState(item) {
  if (item.task) return item.checked
  const marker = emptyTask.exec(item.tokens[0]?.text?.trim())
  return marker ? marker[1].toLowerCase() === 'x' : undefined
}

const marked = new Marked({
  gfm: true,
  renderer: {
    html({ text }) {
      return /^<br\s*\/?>$/i.test(text.trim()) ? '<br>' : ''
    },
    checkbox() {
      return ''
    },
    code({ text, lang, codeBlockStyle }) {
      // Marked leaves the closing fence's line break in bodies that end in a blank line.
      const body = codeBlockStyle === 'indented' ? text : text.replace(/\n$/, '')
      const language = lang?.trim().split(/\s+/)[0]
      return `<pre><code${language ? ` class="language-${htmlEscape(language)}"` : ''}>${htmlEscape(body)}</code></pre>\n`
    },
    image({ href, text, title, tokens }) {
      const safeHref = href == null ? '' : String(href)
      const alt = tokens ? this.parser.parseInline(tokens, this.parser.textRenderer) : (text ?? '')
      return `<img src="${htmlEscape(safeHref)}" alt="${htmlEscapeEntities(String(alt))}"${!title ? '' : ` title="${htmlEscape(String(title))}"`}>`
    },
    list({ items, ordered, start }) {
      // A task list only accepts taskItem children. Keep mixed runs in order.
      const groups = []
      for (const [index, item] of items.entries()) {
        const checked = taskState(item)
        const task = checked !== undefined
        if (groups.at(-1)?.task !== task) groups.push({ task, index, items: [] })
        const tokens = task && !item.task ? item.tokens.slice(1) : item.tokens
        const blocks = tokens.filter(token => token.type !== 'checkbox').map(token =>
          token.type === 'text' ? { ...token, type: 'paragraph' } : token,
        )
        const body = this.parser.parse(blocks)
        const attrs = task ? ` data-type="taskItem" data-checked="${checked}"` : ''
        groups.at(-1).items.push(`<li${attrs}>${task && !body.startsWith('<p>') ? '<p></p>' : ''}${body}</li>`)
      }
      return groups.map(group => {
        const tag = ordered && !group.task ? 'ol' : 'ul'
        const number = Number(start) + group.index
        const attrs = group.task ? ' data-type="taskList"' : tag === 'ol' && number !== 1 ? ` start="${number}"` : ''
        return `<${tag}${attrs}>${group.items.join('')}</${tag}>\n`
      }).join('')
    },
  },
})
applyCjkMarkdownRules(marked)

export function markdownToTiptapHtml(markdown) {
  return marked.parse(markdown || '')
}

const children = node => node.content || []
const delimiters = { bold: '**', italic: '*', strike: '~~' }
const markOrder = ['link', 'bold', 'italic', 'strike']
const backticks = text => Math.max(0, ...Array.from(text.matchAll(/`+/g), match => match[0].length))
const escapeText = text => text
  .replace(/[\\`*[\]<>]/g, '\\$&')
  .replace(/(?<![A-Za-z0-9])_|_(?![A-Za-z0-9])/g, '\\_')
  .replace(/~{2,}/g, run => '\\~'.repeat(run.length))
  .replace(/&(?=#?\w+;)/g, '&amp;')
const escapeBlockStart = text => text
  .replace(/^( {0,3})(#{1,6}(?=\s|$)|[-+](?=\s)|---+$|=+$)/gm, '$1\\$2')
  .replace(/^( {0,3}\d{1,9})([.)])(?=\s)/gm, '$1\\$2')

function destination(url, title) {
  const safeUrl = url == null ? '' : String(url)
  const href = /[\s<>()\\]/.test(safeUrl)
    ? `<${safeUrl.replace(/[<>\\]/g, '\\$&')}>`
    : safeUrl
  return !title ? href : `${href} "${String(title).replace(/["\\]/g, '\\$&')}"`
}

function inlineCode(text) {
  const fence = '`'.repeat(backticks(text) + 1)
  const pad = /^`|`$/.test(text) || (/^ .* $/.test(text) && /\S/.test(text)) ? ' ' : ''
  return `${fence}${pad}${text}${pad}${fence}`
}

function inline(nodes, inTable = false) {
  let result = ''
  let open = []
  const sameMark = (a, b) => a.type === b.type &&
    (a.type !== 'link' || (a.attrs.href === b.attrs.href && a.attrs.title === b.attrs.title))

  function transition(marks) {
    let shared = 0
    while (shared < open.length && shared < marks.length && sameMark(open[shared], marks[shared])) shared++
    for (const mark of open.slice(shared).reverse()) {
      result += mark.type === 'link' ? `](${destination(mark.attrs.href, mark.attrs.title)})` : delimiters[mark.type]
    }
    for (const mark of marks.slice(shared)) result += mark.type === 'link' ? '[' : delimiters[mark.type]
    open = marks
  }

  for (const [index, node] of nodes.entries()) {
    if (node.type === 'hardBreak') {
      transition([])
      result += inTable ? '<br>' : '  \n'
      continue
    }
    const marks = markOrder.flatMap(type => (node.marks || []).filter(mark => mark.type === type))
    const isCode = node.marks?.some(mark => mark.type === 'code')
    const text = node.text || ''
    const leading = !isCode && text.match(/^\s+/)?.[0] || ''
    const rest = text.slice(leading.length)
    const trailing = !isCode && rest.match(/\s+$/)?.[0] || ''
    if (leading) {
      transition(open.filter((mark, i) => marks[i] && sameMark(mark, marks[i])))
    }
    result += leading
    if (node.type === 'image') {
      transition(marks)
      const { src, alt, title } = node.attrs
      result += `![${escapeText(alt || '')}](${destination(src, title)})`
    } else if (isCode || rest.length > trailing.length) {
      transition(marks)
      const body = rest.slice(0, rest.length - trailing.length)
      result += isCode ? inlineCode(body) : escapeText(body)
    }
    const next = nodes[index + 1]
    if (trailing) {
      transition(open.filter(mark => next?.marks?.some(other => sameMark(mark, other))))
    }
    result += trailing
  }
  transition([])
  return inTable ? result.replaceAll('|', '\\|').replaceAll('\n', '<br>') : result
}

function listMarkdown(node) {
  return children(node).map((item, index) => {
    const task = node.type === 'taskList'
    const marker = node.type === 'orderedList' ? `${(node.attrs?.start ?? 1) + index}. ` : '- '
    const checkbox = task ? `[${item.attrs?.checked ? 'x' : ' '}] ` : ''
    const indent = ' '.repeat(marker.length)
    const body = children(item).map((block, i) => {
      const separator = i === 0 ? '' : /List$/.test(block.type) ? '\n' : '\n\n'
      return separator + blockMarkdown(block)
    }).join('')
    return (marker + checkbox + body.replace(/\n(?=.)/g, '\n' + indent)).trimEnd()
  }).join('\n')
}

function blockMarkdown(node) {
  switch (node.type) {
    case 'doc': return children(node).map(blockMarkdown).filter(Boolean).join('\n\n')
    case 'paragraph': return escapeBlockStart(inline(children(node)))
    case 'heading': {
      const text = inline(children(node)).replace(/(^| )(?=#+ *$)/, '$1\\')
      return `${'#'.repeat(node.attrs.level)} ${text}`.trimEnd()
    }
    case 'horizontalRule': return '---'
    case 'blockquote': return children(node).map(blockMarkdown).join('\n\n').split('\n')
      .map(line => line ? `> ${line}` : '>').join('\n')
    case 'codeBlock': {
      const body = children(node).map(child => child.text || '').join('')
      const fence = '`'.repeat(Math.max(3, backticks(body) + 1))
      return `${fence}${node.attrs?.language || ''}\n${body}\n${fence}`
    }
    case 'bulletList':
    case 'orderedList':
    case 'taskList': return listMarkdown(node)
    case 'image': return inline([node])
    case 'table': {
      const rows = children(node).map(row => children(row).map(cell =>
        children(cell).map(block => inline(children(block), true)).join('<br>'),
      ))
      if (!rows.length) return ''
      rows.splice(1, 0, rows[0].map(() => '---'))
      return rows.map(row => `| ${row.join(' | ')} |`).join('\n')
    }
    default: return inline(children(node))
  }
}

export function tiptapJsonToMarkdown(doc) {
  return lf(blockMarkdown(doc))
}
