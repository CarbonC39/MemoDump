import { describe, expect, it, vi } from 'vitest'
import { extractCardPreview, formatRelativeTime, stripMarkdown } from './utils'

describe('stripMarkdown', () => {
  it('keeps plain angle-bracket text instead of treating it as HTML', () => {
    expect(stripMarkdown('<! 这里是一段文本 >')).toBe('<! 这里是一段文本 >')
    expect(stripMarkdown('1 < 2 / 3 > 0')).toBe('1 < 2 / 3 > 0')
  })

  it('preserves slashes, identifiers, bare URLs and autolinks', () => {
    expect(stripMarkdown('a/b foo_bar https://example.com/a/b')).toBe('a/b foo_bar https://example.com/a/b')
    expect(stripMarkdown('<https://example.com/a/b>')).toBe('https://example.com/a/b')
  })

  it('extracts visible text from common Markdown constructs', () => {
    const markdown = '# Heading\n\n- [x] **done**\n- [ ] [nested](https://example.com/a_(b))\n\n> `quote`'
    expect(stripMarkdown(markdown)).toBe('Heading\ndone\nnested\nquote')
  })

  it('omits valid HTML, images and fenced code from previews', () => {
    const markdown = '<div>hidden</div>\n\n![alt](image.png)\n\n```js\nconst x = 1\n```\n\nvisible'
    expect(stripMarkdown(markdown)).toBe('visible')
  })

  it('keeps incomplete markup as literal text', () => {
    expect(stripMarkdown('before [unfinished](a/b')).toBe('before [unfinished](a/b')
  })
})

describe('extractCardPreview', () => {
  it('keeps prose and task state and emits inline placeholders at AST positions', () => {
    expect(extractCardPreview('# Title\n\n> Quote\n\n- [x] **done**\n- [ ] next\n\n![a](a.png) ![b][b]\n\n[b]: b.png\n\n```js\nwork()\n```')).toEqual({
      text: 'Title\nQuote\n☑ done\n☐ next\n[图片] [图片]\n[js]',
      hints: [],
    })
    expect(extractCardPreview('![a](a.png)')).toEqual({ text: '[图片]', hints: [] })
    expect(extractCardPreview('![a](a.png)', 'en')).toEqual({ text: '[Image]', hints: [] })
  })

  it('preserves exact document order for interleaved text, images, and code blocks', () => {
    expect(extractCardPreview('Before\n\n![a](a.png)\n\nMiddle\n\n```go\nfmt.Println()\n```\n\nAfter', 'en')).toEqual({
      text: 'Before\n[Image]\nMiddle\n[go]\nAfter',
      hints: [],
    })
    expect(extractCardPreview('```\nplain code\n```')).toEqual({ text: '[代码块]', hints: [] })
    expect(extractCardPreview('```\nplain code\n```', 'en')).toEqual({ text: '[Code]', hints: [] })
  })
})

describe('formatRelativeTime', () => {
  it('formats both timestamp units and both locales', () => {
    vi.useFakeTimers()
    try {
      vi.setSystemTime(new Date(2026, 10, 15, 14, 15))
      const now = Date.now()
      expect(formatRelativeTime(now)).toBe('刚刚')
      expect(formatRelativeTime(now, 'en')).toBe('Just now')
      expect(formatRelativeTime(now / 1000 - 720)).toBe('12 分钟前')
      expect(formatRelativeTime(now - 720_000, 'en')).toBe('12m ago')
      expect(formatRelativeTime(now - 10_800_000, 'en')).toBe('3h ago')
      expect(formatRelativeTime(now - 86_400_000, 'en')).toBe('Yesterday')
      expect(formatRelativeTime(now - 86_400_000)).toBe('昨天')
      expect(formatRelativeTime(now - 259_200_000)).toBe('11/12')
    } finally {
      vi.useRealTimers()
    }
  })
})
