import { describe, expect, it } from 'vitest'
import { CODE_LANGUAGES, highlightCodeHtml, normalizeCodeLanguage, tokenizeCodeSpans } from './tiptapCodeLanguages'

describe('Prism code highlighting', () => {
  it('keeps a regex and the closing template delimiters distinct', () => {
    const code = "const esc = (s = '') => `\"${String(s).replace(/\"/g, '\"\"')}\"`;"
    const spans = tokenizeCodeSpans(code, 'js')
    const tokens = spans.map(({ from, to, className }) => [code.slice(from, to), className])
    const regexSpans = spans.filter(({ className }) => className.split(' ').includes('regex'))
    const regexStart = code.indexOf('/"/g')
    expect(regexSpans.map(({ from, to }) => [from, to])).toEqual(
      Array.from({ length: 4 }, (_, index) => [regexStart + index, regexStart + index + 1]),
    )
    expect(regexSpans[1].className).toContain('regex-source')
    expect(tokens.slice(-3)).toEqual([
      ['"', 'token string'],
      ['`', 'token template-punctuation string'],
      [';', 'token punctuation'],
    ])
    expect(highlightCodeHtml(code, 'javascript')).toContain('class="token regex"')
  })

  it('resolves supported aliases to their display values', () => {
    expect(CODE_LANGUAGES).toHaveLength(17)
    const aliases = {
      js: 'javascript', ts: 'typescript', sh: 'bash', shell: 'bash', py: 'python',
      yml: 'yaml', md: 'markdown', golang: 'go', rs: 'rust', xml: 'html',
    }
    for (const [alias, language] of Object.entries(aliases)) {
      expect(normalizeCodeLanguage(alias)).toBe(language)
    }
  })

  it('uses the markup grammar for HTML aliases and escapes unsupported languages', () => {
    expect(normalizeCodeLanguage(' XML ')).toBe('html')
    expect(highlightCodeHtml('<div>', 'html')).toContain('class="token tag"')
    expect(highlightCodeHtml('<x>&', 'unknown')).toBe('&lt;x&gt;&amp;')
    expect(tokenizeCodeSpans('const x = 1', '')).toEqual([])
  })
})
