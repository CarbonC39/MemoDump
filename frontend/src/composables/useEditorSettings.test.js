// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'

async function loadSettings() {
  vi.resetModules()
  return import('./useEditorSettings.js')
}

describe('editor settings', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  it('defaults automatic saving to enabled and exposes it before panel mount', async () => {
    const settings = await loadSettings()
    expect(settings.autoSaveEnabled.value).toBe(true)
  })

  it('keeps an explicit disabled value from older memodump_settings records', async () => {
    localStorage.setItem('memodump_settings', JSON.stringify({ editorRawFontSize: 18, autoSaveEnabled: false }))
    const settings = await loadSettings()
    expect(settings.autoSaveEnabled.value).toBe(false)
    settings.setAutoSaveEnabled(false)
    expect(JSON.parse(localStorage.getItem('memodump_settings'))).toEqual({ editorRawFontSize: 18, autoSaveEnabled: false })
  })

  it('merges the preference into existing settings without dropping other fields', async () => {
    localStorage.setItem('memodump_settings', JSON.stringify({ editorProportional: { mode: 'serif' }, language: 'zh-CN' }))
    const settings = await loadSettings()
    settings.setAutoSaveEnabled(false)
    expect(JSON.parse(localStorage.getItem('memodump_settings'))).toEqual({
      editorProportional: { mode: 'serif' }, language: 'zh-CN', autoSaveEnabled: false,
    })
  })
})
