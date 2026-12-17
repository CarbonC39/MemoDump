// @vitest-environment happy-dom
import { mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import { useCardLayout } from './useCardLayout'

it('invalidates cached content and rejects stale in-flight content', async () => {
  let finishOldLoad
  const loadNote = vi.fn()
    .mockImplementationOnce(() => new Promise(resolve => { finishOldLoad = resolve }))
    .mockResolvedValue({ data: { content: '# Current content' } })
  let layout
  const wrapper = mount({
    setup() { layout = useCardLayout({ loadNote }) },
    render() { return null },
  })
  try {
    const note = { path: 'a.md', plainPreview: 'Current preview' }
    const pending = layout.toggleExpand(note.path)
    layout.cardHeights[note.path] = 120
    layout.invalidateCardCache(note.path)
    expect(layout.cardHeights[note.path]).toBeUndefined()
    finishOldLoad({ data: { content: '# Stale content' } })
    await pending
    expect(layout.cardText(note)).toBe('Current preview')
    await layout.toggleExpand(note.path)
    await layout.toggleExpand(note.path)
    expect(layout.cardText(note)).toBe('Current content')
    layout.invalidateCardCache()
    expect(layout.cardText(note)).toBe('Current preview')
  } finally {
    wrapper.unmount()
  }
})
