import { reactive } from 'vue'
import { autoSaveEnabled, setAutoSaveEnabled } from './useEditorSettings.js'

// --- CSS font stacks keyed by preset name ---
const FONT_STACKS = {
  system: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, 'PingFang SC', 'Microsoft YaHei', sans-serif",
  serif: "Georgia, 'Times New Roman', 'Noto Serif CJK SC', 'Songti SC', 'SimSun', serif",
  sans: "'Helvetica Neue', Arial, 'PingFang SC', 'Microsoft YaHei', sans-serif",
  mono: "'JetBrains Mono', 'Fira Code', 'SF Mono', Consolas, Menlo, monospace",
}

// --- Defaults ---
const DEFAULTS = Object.freeze({
  autoSaveEnabled: true,
  defaultHome: 'all',
  showCardTimestamp: false,
  appFontSize: 14,
  editorWysiwygFontSize: 16,
  editorRawFontSize: 15,
  editorProportional: { mode: 'system', custom: '' },
  editorMonospace: { mode: 'preset', custom: '' },
  customCss: '',
})

// --- Load settings from localStorage ---
function loadSettings() {
  try {
    const raw = localStorage.getItem('memodump_settings')
    if (raw) {
      const parsed = JSON.parse(raw)
      return deepMerge(JSON.parse(JSON.stringify(DEFAULTS)), parsed)
    }
  } catch (e) { console.warn('Failed to load font settings:', e) }
  return JSON.parse(JSON.stringify(DEFAULTS))
}

function isPlainObject(val) {
  return val !== null && typeof val === 'object' && !Array.isArray(val)
}

function deepMerge(target, source) {
  if (!isPlainObject(source)) return { ...target }
  const result = {}
  for (const key of Object.keys(target)) {
    if (source[key] === undefined) {
      result[key] = target[key]
    } else if (isPlainObject(target[key])) {
      result[key] = isPlainObject(source[key])
        ? deepMerge(target[key], source[key])
        : { ...target[key] }
    } else {
      result[key] = source[key]
    }
  }
  return result
}

// --- Reactive local state ---
const local = reactive(loadSettings())

function getDefaultHome() {
  return local.defaultHome === 'new' ? 'new' : DEFAULTS.defaultHome
}

function setDefaultHome(value) {
  if (value !== 'all' && value !== 'new') return
  local.defaultHome = value
  saveSettings()
}

function changeAutoSave(value) {
  setAutoSaveEnabled(value)
  local.autoSaveEnabled = autoSaveEnabled.value
  saveSettings()
}

// --- Apply CSS variables to #app-settings <style> ---
// Batched into one :root { … } block written to #app-settings.textContent so
// user CSS in #app-custom can override app-set variables by source order.
function applySettings() {
  try {
    const s = local
    const decls = []
    decls.push(`--app-zoom: ${((s.appFontSize || 14) / 14).toFixed(2)}`)
    decls.push(`--editor-wysiwyg-font-size: ${(s.editorWysiwygFontSize || 16)}px`)
    decls.push(`--editor-raw-font-size: ${(s.editorRawFontSize || 15)}px`)

    const ep = s.editorProportional
    if (ep) {
      const stack = (ep.mode === 'custom' && ep.custom) ? ep.custom : (FONT_STACKS[ep.mode] || FONT_STACKS.system)
      decls.push(`--editor-font-proportional: ${stack}`)
    }
    const em = s.editorMonospace
    if (em) {
      let stack
      if (em.mode === 'custom' && em.custom) {
        const trimmed = em.custom.trim()
        // Accept full font-family; only append , monospace if no generic fallback yet
        stack = /,\s*(serif|sans-serif|monospace|cursive|fantasy|system-ui|ui-sans-serif|ui-monospace)\s*$/i.test(trimmed)
          ? trimmed : trimmed + ', monospace'
      } else {
        stack = FONT_STACKS.mono
      }
      decls.push(`--editor-font-monospace: ${stack}`)
    }
    const el = document.getElementById('app-settings')
    if (el) el.textContent = `:root{\n${decls.join(';\n')};\n}`
  } catch (e) { console.warn('Failed to apply settings:', e) }
}

// --- Apply user custom CSS to #app-custom <style> ---
function applyCustomCss() {
  const el = document.getElementById('app-custom')
  if (el) el.textContent = local.customCss || ''
}

// Debounced save to localStorage for custom CSS (never auto-apply)
let cssTimer = null
function onCustomCssInput() {
  if (cssTimer) clearTimeout(cssTimer)
  cssTimer = setTimeout(() => {
    saveSettings()
  }, 300)
}

// --- Persist to localStorage ---
function saveSettings() {
  try {
    const raw = localStorage.getItem('memodump_settings')
    const existing = raw ? JSON.parse(raw) : {}
    localStorage.setItem('memodump_settings', JSON.stringify({ ...existing, ...local, autoSaveEnabled: autoSaveEnabled.value }))
  } catch (_) {}
}

// Called on every number/select change
function onSettingChange() {
  saveSettings()
  applySettings()
}

// --- Number input clamp on blur ---
function clamp(field, min, max) {
  if (local[field] < min) local[field] = min
  if (local[field] > max) local[field] = max
  saveSettings()
  applySettings()
}

// --- Reset ---
function resetToDefaults() {
  Object.assign(local, JSON.parse(JSON.stringify(DEFAULTS)))
  setAutoSaveEnabled(DEFAULTS.autoSaveEnabled)
  onSettingChange()
  applyCustomCss()
}

export function initAppSettings() {
  applySettings()
  applyCustomCss()
}

export function useAppSettings() {
  return {
    local, applyCustomCss, saveSettings, onSettingChange, clamp,
    resetToDefaults, changeAutoSave, onCustomCssInput, getDefaultHome, setDefaultHome,
  }
}
