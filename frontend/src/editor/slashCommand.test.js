// @vitest-environment jsdom
import { Editor } from '@tiptap/vue-3'
import { StarterKit } from '@tiptap/starter-kit'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { findSlashMatch, filterSlashCommands, SlashCommand } from './slashCommand'

let editor

function open(content) {
  const element = document.createElement('div')
  document.body.append(element)
  editor = new Editor({ element, content, extensions: [StarterKit, SlashCommand] })
  vi.spyOn(editor.view, 'scrollToSelection').mockImplementation(() => {})
  editor.view.dom.focus()
  editor.commands.setTextSelection(editor.state.doc.content.size - 1)
  return editor.storage.slashCommand.menu
}

function press(key) {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
  editor.view.dom.dispatchEvent(event)
  return event.defaultPrevented
}

afterEach(() => {
  editor?.destroy()
  document.body.replaceChildren()
})

describe('SlashCommand', () => {
  it('finds a trigger after whitespace and computes the exact range', () => {
    const menu = open('<p>memo /h2</p>')
    expect(findSlashMatch(editor.view)).toEqual({ query: 'h2', range: { from: 6, to: 9 } })
    expect(menu.items.map(({ id }) => id)).toEqual(['h2'])
    editor.commands.setTextSelection({ from: 6, to: 9 })
    expect(menu.open).toBe(false)
  })

  it.each(['<p>https://path</p>', '<p>/h2<br></p>', '<pre><code>/h2</code></pre>'])('ignores %s', content => {
    const menu = open(content)
    expect(findSlashMatch(editor.view)).toBeNull()
    expect(menu.open).toBe(false)
  })

  it('matches command IDs, keywords, and translated labels case-insensitively', () => {
    const translate = item => item.id === 'blockquote' ? 'CITATION' : item.label
    expect(filterSlashCommands('H3', translate).map(({ id }) => id)).toEqual(['h3'])
    expect(filterSlashCommands('ToDo', translate).map(({ id }) => id)).toEqual(['taskList'])
    expect(filterSlashCommands('citation', translate).map(({ id }) => id)).toEqual(['blockquote'])
  })

  it('executes the selected command and removes just the trigger and query', () => {
    const menu = open('<p>memo /h2</p>')
    const update = vi.fn()
    editor.on('update', update)
    expect(press('Enter')).toBe(true)
    expect(editor.state.doc.firstChild.type.name).toBe('heading')
    expect(editor.state.doc.textContent).toBe('memo ')
    expect(menu.open).toBe(false)
    expect(update).toHaveBeenCalledTimes(1)
  })

  it('keeps the trigger when the command cannot apply in the current block', () => {
    const menu = open('<ul><li><p>/code</p></li></ul>')
    editor.commands.setTextSelection(8)
    expect(menu.open).toBe(true)
    expect(menu.selectItem(menu.items[0])).toBe(false)
    expect(editor.state.doc.textContent).toBe('/code')
  })

  it('navigates with arrow keys, confirms with Tab, and dismisses with Escape', () => {
    const menu = open('<p>/</p>')
    expect(menu.items).toHaveLength(11)
    expect(press('ArrowUp')).toBe(true)
    expect(menu.selectedIndex).toBe(10)
    expect(press('ArrowDown')).toBe(true)
    expect(menu.selectedIndex).toBe(0)
    expect(press('Escape')).toBe(true)
    editor.commands.insertContent('h')
    expect(menu.open).toBe(false)
    editor.commands.setContent('<p>/h2</p>')
    editor.commands.setTextSelection(4)
    editor.commands.setTextSelection(1)
    editor.commands.setTextSelection(4)
    expect(press('Tab')).toBe(true)
    expect(editor.state.doc.firstChild.type.name).toBe('heading')
    expect(editor.state.doc.textContent).toBe('')
  })

  it('suppresses matches and keyboard actions during composition', () => {
    const menu = open('<p>/h1</p>')
    editor.view.dom.dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true }))
    expect(menu.open).toBe(false)
    expect(findSlashMatch(editor.view)).toBeNull()
    expect(menu.selectItem(filterSlashCommands('h1', item => item.label)[0])).toBe(false)
    expect(editor.getHTML()).toBe('<p>/h1</p>')
  })

  it('includes an image command that invokes onInsertImage and removes the slash query', () => {
    const onInsertImage = vi.fn()
    const element = document.createElement('div')
    document.body.append(element)
    editor = new Editor({
      element,
      content: '<p>before /img</p>',
      extensions: [StarterKit, SlashCommand.configure({ onInsertImage })],
    })
    vi.spyOn(editor.view, 'scrollToSelection').mockImplementation(() => {})
    editor.view.dom.focus()
    editor.commands.setTextSelection(editor.state.doc.content.size - 1)

    const menu = editor.storage.slashCommand.menu
    expect(menu.items.map(({ id }) => id)).toEqual(['image'])
    expect(press('Enter')).toBe(true)
    expect(onInsertImage).toHaveBeenCalledTimes(1)
    expect(editor.state.doc.textContent).toBe('before ')
    expect(menu.open).toBe(false)
  })
})
