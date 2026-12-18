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
    expect(template.content.querySelector('.tableWrapper > table')).not.toBeNull()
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

  it('renders tight and loose task items with unified flex DOM and no duplicate checkboxes', () => {
    const template = document.createElement('template')
    template.innerHTML = renderMarkdownPreview('- [ ] tight **task**\n\n- [x] loose task\n\n  second paragraph')

    const items = [...template.content.querySelectorAll('li.task-list-item')]
    expect(items).toHaveLength(2)
    expect(template.content.querySelectorAll('input[type="checkbox"]')).toHaveLength(2)

    expect(items[0].dataset.checked).toBe('false')
    expect(items[0].querySelector(':scope > label.task-checkbox-label > input[data-task-index="0"]')).not.toBeNull()
    expect(items[0].querySelector(':scope > div.task-item-content > p')?.innerHTML).toBe('tight <strong>task</strong>')

    expect(items[1].dataset.checked).toBe('true')
    const looseCheckbox = items[1].querySelector(':scope > label.task-checkbox-label > input[data-task-index="1"]')
    expect(looseCheckbox?.checked).toBe(true)
    const looseParagraphs = [...items[1].querySelectorAll(':scope > div.task-item-content > p')]
    expect(looseParagraphs.map(p => p.textContent)).toEqual(['loose task', 'second paragraph'])
  })

  it('isolates checked parent text from nested unchecked child tasks and keeps nested indentation structure', () => {
    const template = document.createElement('template')
    template.innerHTML = renderMarkdownPreview('- [x] parent\n  - [ ] child')

    const parent = template.content.querySelector('ul > li.task-list-item')
    expect(parent?.dataset.checked).toBe('true')
    expect(parent?.querySelectorAll('input[type="checkbox"]')).toHaveLength(2)

    const parentContent = parent?.querySelector(':scope > div.task-item-content')
    expect(parentContent?.querySelector(':scope > p')?.textContent).toBe('parent')

    const child = parentContent?.querySelector(':scope > ul > li.task-list-item')
    expect(child?.dataset.checked).toBe('false')
    expect(child?.querySelector(':scope > label.task-checkbox-label > input[data-task-index="1"]')?.checked).toBe(false)
    expect(child?.querySelector(':scope > div.task-item-content > p')?.textContent).toBe('child')
  })

  it('renders ordered task lists and mixed regular/task lists cleanly', () => {
    const template = document.createElement('template')
    template.innerHTML = renderMarkdownPreview([
      '1. [ ] first ordered',
      '2. [x] second ordered',
      '',
      '- regular outer',
      '  - [ ] nested task',
      '- [x] task parent',
      '  - regular child',
    ].join('\n'))

    const orderedItems = [...template.content.querySelectorAll('ol > li.task-list-item')]
    expect(orderedItems).toHaveLength(2)
    expect(orderedItems.map(li => li.dataset.checked)).toEqual(['false', 'true'])

    const outerList = template.content.querySelector('ol + ul')
    const regularOuter = outerList?.children[0]
    expect(regularOuter?.classList.contains('task-list-item')).toBe(false)
    expect(regularOuter?.querySelector('ul > li.task-list-item')?.dataset.checked).toBe('false')

    const taskParent = outerList?.children[1]
    expect(taskParent?.classList.contains('task-list-item')).toBe(true)
    expect(taskParent?.dataset.checked).toBe('true')
    const regularChild = taskParent?.querySelector(':scope > div.task-item-content > ul > li')
    expect(regularChild?.classList.contains('task-list-item')).toBe(false)
    expect(regularChild?.textContent).toBe('regular child')

    const checkboxes = [...template.content.querySelectorAll('input[type="checkbox"]')]
    expect(checkboxes.map(cb => cb.dataset.taskIndex)).toEqual(['0', '1', '2', '3'])
  })

  it('renders CJK strikethrough, bold and italic without spaces and ignores single tildes', () => {
    expect(renderMarkdownPreview('前面~~删除~~后面')).toContain('<p>前面<del>删除</del>后面</p>')
    expect(renderMarkdownPreview('前面~~「删除」~~后面')).toContain('<p>前面<del>「删除」</del>后面</p>')
    expect(renderMarkdownPreview('前面~~删除。~~后面')).toContain('<p>前面<del>删除。</del>后面</p>')
    expect(renderMarkdownPreview('测试~~（删除）~~测试')).toContain('<p>测试<del>（删除）</del>测试</p>')
    expect(renderMarkdownPreview('前面**「加粗」**后面')).toContain('<p>前面<strong>「加粗」</strong>后面</p>')
    expect(renderMarkdownPreview('前面**加粗。**后面')).toContain('<p>前面<strong>加粗。</strong>后面</p>')
    expect(renderMarkdownPreview('前面*「斜体」*后面')).toContain('<p>前面<em>「斜体」</em>后面</p>')

    const range = renderMarkdownPreview('今天 10~20 度，明天 15~25 度')
    expect(range).not.toContain('<del>')
    expect(range).toContain('10~20 度，明天 15~25 度')

    const escaped = renderMarkdownPreview('\\~~not strike\\~~ and `~~not strike~~`')
    expect(escaped).not.toContain('<del>')
    expect(escaped).toContain('<code>~~not strike~~</code>')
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
