// @vitest-environment happy-dom
import { nextTick, reactive, ref } from 'vue'
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import { useI18n } from '../i18n'
import { useCardLayout } from '../composables/useCardLayout'
import NoteWaterfall from './NoteWaterfall.vue'

function mountWaterfall(notes, customLayout) {
  const layoutHost = mount({
    components: { NoteWaterfall },
    setup() {
      const layout = customLayout || useCardLayout()
      return { layout }
    },
    provide() {
      return { layout: this.layout }
    },
    template: '<NoteWaterfall :notes="notes" />',
    props: ['notes'],
  }, {
    props: { notes },
  })
  return layoutHost
}

describe('NoteWaterfall', () => {
  it('renders non-copyable inline image and code chips with localized data-labels and updates on locale switch', async () => {
    const { locale } = useI18n()
    const prevLocale = locale.value
    locale.value = 'en'

    const notes = [
      {
        path: 'a.md',
        name: 'a',
        hasCustomName: false,
        preview: 'See ![pic](a.png) here\n\n```js\nconst x = 1\n```\n\n```\nplain\n```',
        plainPreview: 'See here',
      },
      {
        path: 'empty.md',
        name: 'empty',
        hasCustomName: false,
        preview: '',
        plainPreview: '',
      },
    ]

    const wrapper = mountWaterfall(notes)
    try {
      const previews = wrapper.findAll('.card-preview')
      expect(previews).toHaveLength(2)

      const first = previews[0]
      const imageChip = first.find('.preview-chip--image')
      const codeChips = first.findAll('.preview-chip--code')

      expect(imageChip.exists()).toBe(true)
      expect(imageChip.attributes('data-label')).toBe('Image')
      expect(imageChip.attributes('aria-label')).toBe('Image')
      expect(imageChip.element.textContent).toBe('')
      expect(imageChip.find('svg.app-icon').exists()).toBe(true)

      expect(codeChips).toHaveLength(2)
      expect(codeChips[0].attributes('data-label')).toBe('js')
      expect(codeChips[0].attributes('aria-label')).toBe('js')
      expect(codeChips[0].element.textContent).toBe('')
      expect(codeChips[1].attributes('data-label')).toBe('Code')
      expect(codeChips[1].attributes('aria-label')).toBe('Code')
      expect(codeChips[1].element.textContent).toBe('')

      // Copyable text contains only prose, never chip labels
      expect(first.element.textContent).toBe('See  here\n\n')

      // Live locale switch updates chip data-labels immediately
      locale.value = 'zh-CN'
      await nextTick()

      expect(imageChip.attributes('data-label')).toBe('图片')
      expect(imageChip.attributes('aria-label')).toBe('图片')
      expect(codeChips[0].attributes('data-label')).toBe('js')
      expect(codeChips[1].attributes('data-label')).toBe('代码块')
      expect(codeChips[1].attributes('aria-label')).toBe('代码块')

      expect(previews[1].find('.card-empty').exists()).toBe(true)
    } finally {
      locale.value = prevLocale
      wrapper.unmount()
    }
  })

  it('falls back gracefully when injected layout does not provide cardSegments', () => {
    const { locale } = useI18n()
    const prevLocale = locale.value
    locale.value = 'en'

    const mockLayout = {
      expandedCards: ref(new Set()),
      overlongStates: reactive({}),
      toggleExpand: () => {},
      splitIntoColumns: notes => [notes],
      vCheckOverflow: {},
      vMeasureCard: {},
      cardText: note => note.plainPreview || '',
    }

    const wrapper = mountWaterfall([
      {
        path: 'mock.md',
        name: 'mock',
        hasCustomName: false,
        preview: 'Before ![a](a.png) after',
        plainPreview: 'Before after',
      },
    ], mockLayout)

    try {
      const chip = wrapper.find('.preview-chip--image')
      expect(chip.exists()).toBe(true)
      expect(chip.attributes('data-label')).toBe('Image')
      expect(chip.element.textContent).toBe('')
      expect(wrapper.find('.card-preview').element.textContent).toBe('Before  after')
    } finally {
      locale.value = prevLocale
      wrapper.unmount()
    }
  })
})
