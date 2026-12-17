import Prism from 'prismjs'
import 'prismjs/components/prism-markup.js'
import 'prismjs/components/prism-css.js'
import 'prismjs/components/prism-clike.js'
import 'prismjs/components/prism-c.js'
import 'prismjs/components/prism-javascript.js'
import 'prismjs/components/prism-cpp.js'
import 'prismjs/components/prism-typescript.js'
import 'prismjs/components/prism-python.js'
import 'prismjs/components/prism-go.js'
import 'prismjs/components/prism-rust.js'
import 'prismjs/components/prism-bash.js'
import 'prismjs/components/prism-json.js'
import 'prismjs/components/prism-yaml.js'
import 'prismjs/components/prism-sql.js'
import 'prismjs/components/prism-markdown.js'
import 'prismjs/components/prism-java.js'
import 'prismjs/components/prism-diff.js'

Prism.manual = true

export const CODE_LANGUAGES = [
  { value: '', label: 'Plain' },
  { value: 'javascript', label: 'JavaScript' },
  { value: 'typescript', label: 'TypeScript' },
  { value: 'python', label: 'Python' },
  { value: 'go', label: 'Go' },
  { value: 'rust', label: 'Rust' },
  { value: 'bash', label: 'Bash' },
  { value: 'json', label: 'JSON' },
  { value: 'yaml', label: 'YAML' },
  { value: 'css', label: 'CSS' },
  { value: 'html', label: 'HTML' },
  { value: 'sql', label: 'SQL' },
  { value: 'markdown', label: 'Markdown' },
  { value: 'c', label: 'C' },
  { value: 'cpp', label: 'C++' },
  { value: 'java', label: 'Java' },
  { value: 'diff', label: 'Diff' },
]

const aliases = new Map(Object.entries({
  js: 'javascript', ts: 'typescript', sh: 'bash', shell: 'bash',
  py: 'python', yml: 'yaml', md: 'markdown', xml: 'html',
  markup: 'html', golang: 'go', rs: 'rust',
}))
const supportedLanguages = new Set(CODE_LANGUAGES.map(({ value }) => value))

export function normalizeCodeLanguage(lang) {
  const name = (lang ?? '').trim().toLowerCase()
  const value = aliases.get(name) ?? name
  return supportedLanguages.has(value) ? value : ''
}

function grammarName(lang) {
  const value = normalizeCodeLanguage(lang)
  return value === 'html' ? 'markup' : value
}

export function tokenizeCodeSpans(code, lang) {
  const grammar = Prism.languages[grammarName(lang)]
  if (!grammar) return []

  const spans = []
  let offset = 0
  function visit(content, className, insideRegex = false) {
    if (typeof content === 'string') {
      const from = offset
      offset += content.length
      if (className && offset > from) spans.push({ from, to: offset, className })
    } else if (Array.isArray(content)) {
      for (const child of content) visit(child, className, insideRegex)
    } else {
      const aliases = content.alias ? [content.alias].flat() : []
      const classes = ['token', content.type, ...aliases]
      if (insideRegex && content.type !== 'regex') classes.push('regex')
      visit(content.content, classes.join(' '), insideRegex || content.type === 'regex')
    }
  }
  visit(Prism.tokenize(code, grammar))
  return spans
}

export function highlightCodeHtml(code, lang) {
  const name = grammarName(lang)
  const grammar = Prism.languages[name]
  return grammar
    ? Prism.highlight(code, grammar, name)
    : code.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
}
