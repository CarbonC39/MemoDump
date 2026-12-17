// @vitest-environment happy-dom
import { nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import { useI18n } from '../i18n'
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

it('clears all cardHeights on full invalidateCardCache reset', () => {
  let layout
  const wrapper = mount({
    setup() { layout = useCardLayout() },
    render() { return null },
  })
  try {
    layout.cardHeights['a.md'] = 120
    layout.cardHeights['b.md'] = 240
    layout.fullContentCache['a.md'] = 'Cached content'

    layout.invalidateCardCache()

    expect(layout.cardHeights['a.md']).toBeUndefined()
    expect(layout.cardHeights['b.md']).toBeUndefined()
    expect(Object.keys(layout.cardHeights)).toEqual([])
    expect(Object.keys(layout.fullContentCache)).toEqual([])
  } finally {
    wrapper.unmount()
  }
})

it('clears fullContentCache when locale changes so previews re-extract in the new language', async () => {
  const { locale } = useI18n()
  const prevLocale = locale.value
  locale.value = 'en'
  const loadNote = vi.fn().mockResolvedValue({ data: { content: '![pic](pic.png)' } })
  let layout
  const wrapper = mount({
    setup() { layout = useCardLayout({ loadNote }) },
    render() { return null },
  })
  try {
    const note = { path: 'img.md', plainPreview: '' }
    await layout.toggleExpand(note.path)
    expect(layout.cardText(note)).toBe('[Image]')
    expect(loadNote).toHaveBeenCalledTimes(1)

    locale.value = 'zh-CN'
    await nextTick()
    expect(layout.fullContentCache[note.path]).toBeUndefined()

    await layout.toggleExpand(note.path)
    await layout.toggleExpand(note.path)
    expect(layout.cardText(note)).toBe('[图片]')
    expect(loadNote).toHaveBeenCalledTimes(2)
  } finally {
    locale.value = prevLocale
    wrapper.unmount()
  }
})

it('resolves cardSegments for collapsed preview, expanded full content, and plainPreview fallback', async () => {
  const loadNote = vi.fn().mockResolvedValue({
    data: { content: 'Full text\n\n![pic](pic.png)\n\n```py\nprint(1)\n```' },
  })
  let layout
  const wrapper = mount({
    setup() { layout = useCardLayout({ loadNote }) },
    render() { return null },
  })
  try {
    const withPreview = { path: 'rich.md', preview: 'Intro ![a](a.png)', plainPreview: 'Intro' }
    expect(layout.cardSegments(withPreview)).toEqual([
      { type: 'text', value: 'Intro ' },
      { type: 'image' },
    ])

    await layout.toggleExpand(withPreview.path)
    expect(layout.cardSegments(withPreview)).toEqual([
      { type: 'text', value: 'Full text\n' },
      { type: 'image' },
      { type: 'text', value: '\n' },
      { type: 'code', lang: 'py' },
    ])

    await layout.toggleExpand(withPreview.path)
    expect(layout.cardSegments(withPreview)).toEqual([
      { type: 'text', value: 'Intro ' },
      { type: 'image' },
    ])

    layout.invalidateCardCache(withPreview.path)
    expect(layout.fullSegmentsCache[withPreview.path]).toBeUndefined()

    const plainOnly = { path: 'plain.md', plainPreview: 'Plain fallback' }
    expect(layout.cardSegments(plainOnly)).toEqual([
      { type: 'text', value: 'Plain fallback' },
    ])
    expect(layout.cardSegments({ path: 'empty.md', plainPreview: '' })).toEqual([])
  } finally {
    wrapper.unmount()
  }
})
