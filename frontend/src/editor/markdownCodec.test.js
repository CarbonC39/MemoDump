// @vitest-environment jsdom
import { Editor } from '@tiptap/vue-3'
import { StarterKit } from '@tiptap/starter-kit'
import { Image } from '@tiptap/extension-image'
import { TaskList } from '@tiptap/extension-task-list'
import { TaskItem } from '@tiptap/extension-task-item'
import { Table, TableRow, TableHeader, TableCell } from '@tiptap/extension-table'
import { describe, it, expect } from 'vitest'
import { markdownToTiptapHtml, tiptapJsonToMarkdown } from './markdownCodec'
import { lowlight } from './tiptapCodeLanguages'

function parse(markdown) {
  const editor = new Editor({
    extensions: [
      StarterKit, Image.configure({ inline: true }), TaskList,
      TaskItem.configure({ nested: true }), Table, TableRow, TableHeader, TableCell,
    ],
    content: markdownToTiptapHtml(markdown),
  })
  try {
    return editor.getJSON()
  } finally {
    editor.destroy()
  }
}

describe('Markdown codec', () => {
  it.each([
    ['all heading levels', '# 一\n\n## 二\n\n### 三\n\n#### 四\n\n##### 五\n\n###### 六'],
    ['marks and links', '**粗體 *斜體*** ~~刪除~~ [連結](https://example.com "Title") and `` a`b ``'],
    ['hard breaks and rule', '第一行  \n第二行\n\n---\n\n第三行'],
    ['quotes', '> 一\n>\n> > 二\n>\n> - 三'],
    ['nested ordered and bullet lists', '3. first\n   - child\n     1. grandchild\n4. second'],
    ['nested tasks', '- [x] 完成\n  - [ ] child\n    - [x] grandchild\n- [ ] todo\n- [ ]'],
    ['mixed tasks and bullets', '- first\n- [x] done\n  - child\n- plain\n- [ ] todo'],
    ['fenced code', '````js\n\nconst a = "<&>";\n```\n\n````'],
    ['table and pipes', '| Name | Value |\n| --- | --- |\n| **文字** | a \\|\\| b |'],
    ['table hard break and code', '| Name | Value |\n| --- | --- |\n| a<br>b | `a\\|b` |'],
    ['image URLs and metadata', '![待上傳 &amp; 本機](pending-image://abc?x=1&y=2 "標題")\n\n![已上傳](/api/images/a.png) and ![外部](https://example.com/a.png)'],
    ['literal Markdown punctuation', '\\# heading\n\n1\\. item\n\n\\[x\\] text\n\n\\*literal\\*'],
    ['empty document', ''],
  ])('roundtrips %s through Tiptap JSON', (_name, markdown) => {
    const doc = parse(markdown)
    const serialized = tiptapJsonToMarkdown(doc)
    expect(parse(serialized)).toEqual(doc)
    expect(tiptapJsonToMarkdown(parse(serialized))).toBe(serialized)
    if (!markdown) expect(serialized).toBe('')
  })

  it('emits the task schema HTML and escapes fenced code', () => {
    expect(markdownToTiptapHtml('- [ ] a\n- [x] b').trim()).toBe(
      '<ul data-type="taskList"><li data-type="taskItem" data-checked="false"><p>a</p>\n</li><li data-type="taskItem" data-checked="true"><p>b</p>\n</li></ul>',
    )
    expect(markdownToTiptapHtml('```xml\n<a>&</a>\n```')).toContain(
      '<pre><code class="language-xml">&lt;a&gt;&amp;&lt;/a&gt;</code></pre>',
    )
  })

  it('normalizes CRLF, fences embedded backticks and keeps the pending URL literal', () => {
    const markdown = '![img](pending-image://abc)\r\n\r\n````js\r\n```\r\n````'
    expect(tiptapJsonToMarkdown(parse(markdown))).toBe(markdown.replaceAll('\r\n', '\n'))
  })

  it('loads only the selected highlighting languages and resolves aliases', () => {
    expect(lowlight.listLanguages()).toHaveLength(16)
    for (const alias of ['js', 'ts', 'sh', 'shell', 'html', 'py', 'yml', 'md', 'golang', 'rs']) {
      expect(lowlight.registered(alias)).toBe(true)
    }
  })
})
