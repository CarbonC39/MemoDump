// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createApp, defineComponent, h, nextTick } from 'vue'
import {
  DEFAULT_SIDEBAR_WIDTH,
  MAX_SIDEBAR_WIDTH,
  MIN_SIDEBAR_WIDTH,
  MIN_CONTENT_WIDTH,
  SIDEBAR_WIDTH_KEY,
  useSidebarWidth,
} from './useSidebarWidth'

let app
let state

function mountWidth() {
  app = createApp(defineComponent({
    setup() {
      state = useSidebarWidth()
      return () => h('div')
    },
  }))
  app.mount(document.createElement('div'))
  return state
}

beforeEach(() => {
  localStorage.clear()
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1280 })
})

afterEach(() => {
  app?.unmount()
  app = null
  vi.restoreAllMocks()
})

describe('useSidebarWidth', () => {
  it('allows a narrow expanded width of 160px and keeps 140px as its minimum', () => {
    const width = mountWidth()

    expect(MIN_SIDEBAR_WIDTH).toBe(140)
    width.setWidth(160)
    expect(width.width.value).toBe(160)
    expect(localStorage.getItem(SIDEBAR_WIDTH_KEY)).toBe('160')

    width.setWidth(1)
    expect(width.width.value).toBe(140)
  })

  it('defaults to 240px and persists a clamped expanded width', () => {
    const width = mountWidth()
    expect(width.width.value).toBe(DEFAULT_SIDEBAR_WIDTH)

    width.setWidth(999)
    expect(width.width.value).toBe(MAX_SIDEBAR_WIDTH)
    expect(localStorage.getItem(SIDEBAR_WIDTH_KEY)).toBe(String(MAX_SIDEBAR_WIDTH))

    width.setWidth(1)
    expect(width.width.value).toBe(MIN_SIDEBAR_WIDTH)
  })

  it('restores a valid preference and clamps invalid or out-of-range values', () => {
    localStorage.setItem(SIDEBAR_WIDTH_KEY, '390')
    expect(mountWidth().width.value).toBe(390)
    app.unmount()
    app = null

    localStorage.setItem(SIDEBAR_WIDTH_KEY, '900')
    expect(mountWidth().width.value).toBe(MAX_SIDEBAR_WIDTH)
    app.unmount()
    app = null

    localStorage.setItem(SIDEBAR_WIDTH_KEY, 'not-a-number')
    expect(mountWidth().width.value).toBe(DEFAULT_SIDEBAR_WIDTH)
  })

  it('clamps the displayed width on a narrow viewport without replacing preference', async () => {
    localStorage.setItem(SIDEBAR_WIDTH_KEY, '400')
    const width = mountWidth()
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: MIN_CONTENT_WIDTH + 250 })
    window.dispatchEvent(new Event('resize'))
    await nextTick()

    expect(width.maxWidth.value).toBe(250)
    expect(width.width.value).toBe(250)
    expect(localStorage.getItem(SIDEBAR_WIDTH_KEY)).toBe('400')
  })

  it('tolerates localStorage read and write failures', () => {
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('blocked') })
    expect(mountWidth().width.value).toBe(DEFAULT_SIDEBAR_WIDTH)
    get.mockRestore()

    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked') })
    expect(() => state.setWidth(300)).not.toThrow()
    expect(state.width.value).toBe(300)
  })
})
