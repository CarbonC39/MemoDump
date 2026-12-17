// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { renderMarkdownPreview, toggleTaskCheckboxInMarkdown } from './markdownPreview'

describe('renderMarkdownPreview', () => {
  it('strips scripts, event handlers and unsafe URLs', () => {
    const result = renderMarkdownPreview('<script>alert(1)</script>\n\n<img src=x onerror=alert(1)>\n\n[unsafe](javascript:alert%281%29)')
    expect(result).toContain('unsafe')
    expect(result).not.toMatch(/script|onerror|alert/i)
    expect(renderMarkdownPreview('![image](safe.png)', () => 'javascript:alert(1)')).not.toContain('javascript:')
  })

  it('renders headings, code, tables and resolved images', () => {
    const result = renderMarkdownPreview('# Heading\n\n```js\n<x>\n```\n\n| a |\n|---|\n| b |\n\n![pending](pending.png)',
      src => src === 'pending.png' ? 'blob:https://example.com/example' : src)
    expect(result).toContain('<h1>Heading</h1>')
    const template = document.createElement('template')
    template.innerHTML = result
    const code = template.content.querySelector('code.language-js')
    expect(code.textContent).toBe('<x>\n')
    expect(code.querySelector('.token.operator').textContent).toBe('<')
    expect(result).toContain('<table>')
    expect(result).toContain('src="blob:https://example.com/example"')
  })

  it('indexes enabled Markdown task checkboxes in document order', () => {
    const template = document.createElement('template')
    template.innerHTML = renderMarkdownPreview('- [ ] one\n  - [x] two\n\n> 1. [ ] three\n\n<input type="checkbox">')
    const checkboxes = [...template.content.querySelectorAll('input')]
    expect(checkboxes.map(input => input.dataset.taskIndex)).toEqual(['0', '1', '2'])
    expect(checkboxes.map(input => input.checked)).toEqual([false, true, false])
    expect(checkboxes.every(input => !input.disabled)).toBe(true)
  })
})

describe('toggleTaskCheckboxInMarkdown', () => {
  it('toggles nested, quoted and ordered tasks while preserving source formatting', () => {
    const source = '- [ ] one\r\n  * [X] nested\r\n\r\n> 1. [ ] quoted'
    expect(toggleTaskCheckboxInMarkdown(source, 0)).toBe(source.replace('[ ] one', '[x] one'))
    expect(toggleTaskCheckboxInMarkdown(source, 1)).toBe(source.replace('[X]', '[ ]'))
    expect(toggleTaskCheckboxInMarkdown(source, 2)).toBe(source.replace('[ ] quoted', '[x] quoted'))
    expect(toggleTaskCheckboxInMarkdown(source, 3)).toBe(source)
    expect(toggleTaskCheckboxInMarkdown(source, -1)).toBe(source)
  })

  it('skips fenced and indented code', () => {
    const source = '    - [ ] indent\n\n````md\n- [ ] fenced\n```\n````\n\n> ~~~\n> * [ ] fenced\n> ~~~\n\n1. [ ] real'
    expect(toggleTaskCheckboxInMarkdown(source, 0)).toBe(source.replace('[ ] real', '[x] real'))
    expect(toggleTaskCheckboxInMarkdown(source, 1)).toBe(source)
  })
})
