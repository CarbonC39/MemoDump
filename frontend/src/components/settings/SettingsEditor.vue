<template>
  <!-- Preview card -->
  <div class="preview-card">
    <div class="preview-card-header">
      <span>{{ t('settings.preview') }}</span>
      <button class="btn btn-icon btn-ghost preview-toggle" @click="previewMode = previewMode === 'wysiwyg' ? 'raw' : 'wysiwyg'" :title="previewMode === 'wysiwyg' ? t('editor.switchToRaw') : t('editor.switchToRich')">
        <span class="material-icons-outlined" style="font-size:16px">{{ previewMode === 'wysiwyg' ? 'code' : 'visibility' }}</span>
      </button>
    </div>

    <!-- WYSIWYG mode: uses editor-native .milkdown .editor class for font/size/line-height -->
    <div v-if="previewMode === 'wysiwyg'" class="preview-editor milkdown">
      <div class="editor">
        <template v-for="(line, i) in previewLines" :key="i">
          <p v-if="line.type === 'text'">{{ line.content }}</p>
          <p v-else-if="line.type === 'strong'"><strong>{{ line.content }}</strong></p>
          <p v-else-if="line.type === 'em'"><em>{{ line.content }}</em></p>
          <p v-else-if="line.type === 'code'"><code>{{ line.content }}</code></p>
          <h3 v-else-if="line.type === 'h3'">{{ line.content }}</h3>
        </template>
      </div>
    </div>

    <!-- Raw mode: uses editor-native raw styling -->
    <div v-else class="preview-raw">
      function hello() {<br/>
      &nbsp;&nbsp;return "Hello, world!";<br/>
      }<br/>
      const msg = "Plain text"
    </div>
  </div>

  <slot />

  <div class="settings-section">
    <h3>{{ t('settings.editorSection') }}</h3>

    <div class="setting-row">
      <span class="setting-row-label label-with-tip">
        <label for="auto-save-enabled">{{ t('settings.autoSave') }}</label>
        <InfoTooltip :text="t('settings.autoSaveHint')" :label="t('settings.autoSave')" />
      </span>
      <input id="auto-save-enabled" type="checkbox" class="input-checkbox"
             :checked="autoSaveEnabled" @change="changeAutoSave($event.target.checked)" />
    </div>

    <div class="setting-row">
      <span class="setting-row-label">{{ t('settings.editorWysiwygFontSize') }}</span>
      <div class="number-input-group">
        <input
          type="number"
          class="input input-number"
          v-model.number="local.editorWysiwygFontSize"
          :min="12" :max="32" :step="1"
          @blur="clamp('editorWysiwygFontSize', 12, 32)"
          @change="onSettingChange"
        />
        <span class="unit">px</span>
      </div>
    </div>

    <div class="setting-row">
      <span class="setting-row-label">{{ t('settings.editorRawFontSize') }}</span>
      <div class="number-input-group">
        <input
          type="number"
          class="input input-number"
          v-model.number="local.editorRawFontSize"
          :min="12" :max="32" :step="1"
          @blur="clamp('editorRawFontSize', 12, 32)"
          @change="onSettingChange"
        />
        <span class="unit">px</span>
      </div>
    </div>

    <div class="setting-row">
      <span class="setting-row-label">{{ t('settings.fontPreset') }}</span>
      <select class="input input-select" v-model="local.editorProportional.mode" @change="onSettingChange">
        <option value="system">{{ t('settings.fontPresetSystem') }}</option>
        <option value="serif">{{ t('settings.fontPresetSerif') }}</option>
        <option value="sans">{{ t('settings.fontPresetSans') }}</option>
        <option value="custom">{{ t('settings.custom') }}</option>
      </select>
    </div>
    <div class="setting-row" v-if="local.editorProportional.mode === 'custom'">
      <span class="setting-row-label">{{ t('settings.fontCustomStack') }}</span>
      <input type="text" class="input input-select" v-model="local.editorProportional.custom"
             :placeholder="t('settings.fontCustomStackHint')" @input="onSettingChange" />
    </div>

    <div class="setting-row">
      <span class="setting-row-label">{{ t('settings.monospaceFont') }}</span>
      <select class="input input-select" v-model="local.editorMonospace.mode" @change="onSettingChange">
        <option value="preset">{{ t('settings.fontPresetMono') }}</option>
        <option value="custom">{{ t('settings.custom') }}</option>
      </select>
    </div>
    <div class="setting-row" v-if="local.editorMonospace.mode === 'custom'">
      <span class="setting-row-label">{{ t('settings.fontCustomStack') }}</span>
      <input type="text" class="input input-select" v-model="local.editorMonospace.custom"
             :placeholder="t('settings.fontCustomStackHint')" @input="onSettingChange" />
    </div>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { useI18n } from '../../i18n'
import { useAppSettings } from '../../composables/useAppSettings.js'
import { autoSaveEnabled } from '../../composables/useEditorSettings.js'
import InfoTooltip from '../InfoTooltip.vue'

const { t, locale } = useI18n()
const { local, clamp, onSettingChange, changeAutoSave } = useAppSettings()

const previewMode = ref('wysiwyg')

// Preview sample text: tied to UI language.
const PREVIEW_SAMPLES = {
  latin: {
    paragraphs: [
      'The quick brown fox jumps over the lazy dog.',
      ['strong', 'Bold text'], ['em', 'italic text'],
      ['code', 'Inline code sample'],
      'Jazz, jive, and waltz — every dance tells a story.',
    ],
    heading: 'Sample heading',
  },
  sc: {
    paragraphs: [
      '敏捷的棕色狐狸跳过了懒狗。',
      ['strong', '粗体文字'], ['em', '斜体文字'],
      ['code', '内联代码示例'],
      '中文排版注重字间距与行高的和谐。',
    ],
    heading: '示例标题',
  },
}

const activePreviewLang = computed(() => locale.value === 'zh-CN' ? 'sc' : 'latin')

const previewLines = computed(() => {
  const base = PREVIEW_SAMPLES[activePreviewLang.value]
  if (!base) return [{ type: 'text', content: 'The quick brown fox jumps over the lazy dog.' }]
  const lines = []
  for (const item of base.paragraphs) {
    if (typeof item === 'string') {
      lines.push({ type: 'text', content: item })
    } else if (Array.isArray(item)) {
      lines.push({ type: item[0], content: item[1] })
    }
  }
  lines.push({ type: 'h3', content: base.heading })
  return lines
})
</script>

<style scoped>
/* ---- Preview card (matches waterfall card & settings-section style) ---- */
.preview-card {
  background: var(--bg-card);
  border: 1px solid var(--border-subtle);
  border-radius: var(--radius-md);
  padding: 18px 20px;
  box-shadow: var(--shadow-card);
}

.preview-card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
  font-weight: 600;
  color: var(--text-muted);
  text-transform: uppercase;
  letter-spacing: 0.5px;
  margin-bottom: 12px;
}

.preview-toggle {
  width: 24px;
  height: 24px;
  color: var(--text-muted);
}
.preview-toggle:hover {
  color: var(--primary-dark);
}

/* WYSIWYG preview — uses global .milkdown .editor styles via CSS cascade */
.preview-editor.milkdown .editor {
  /* Inherits font-family/size/line-height/color from global style.css */
  padding: 0;
  outline: none;
  background: transparent;
}

/* Raw preview — matches raw editor styling */
.preview-raw {
  font-family: var(--editor-font-monospace);
  font-size: var(--editor-raw-font-size);
  line-height: 1.7;
  color: var(--text);
  white-space: pre-wrap;
}

.label-with-tip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
</style>

<style scoped src="../settings-controls.css"></style>
