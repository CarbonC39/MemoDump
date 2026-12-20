<template>
  <NodeViewWrapper class="code-block-wrapper">
    <select
      class="code-lang-select"
      contenteditable="false"
      :aria-label="t('editor.codeLanguage')"
      :value="normalizeCodeLanguage(props.node.attrs.language)"
      @change="props.updateAttributes({ language: $event.target.value || null })"
    >
      <option v-for="language in CODE_LANGUAGES" :key="language.value" :value="language.value">
        {{ language.label }}
      </option>
    </select>
    <pre><NodeViewContent as="code" /></pre>
  </NodeViewWrapper>
</template>

<script setup>
import { NodeViewContent, NodeViewWrapper, nodeViewProps } from '@tiptap/vue-3'
import { useI18n } from '../i18n'
import { CODE_LANGUAGES, normalizeCodeLanguage } from '../editor/tiptapCodeLanguages'

const props = defineProps(nodeViewProps)
const { t } = useI18n()
</script>

<style scoped>
.code-block-wrapper {
  position: relative;
  margin: 0.6em 0;
}
.code-block-wrapper pre {
  margin: 0;
  padding-top: 28px;
}
.code-lang-select {
  position: absolute;
  top: 6px;
  right: 8px;
  z-index: 1;
  font-family: inherit;
  font-size: 11.5px;
  color: var(--text-muted);
  background: transparent;
  border: none;
  border-radius: 4px;
  padding: 2px 6px;
  cursor: pointer;
  opacity: 0.7;
  transition: opacity 0.15s, background 0.15s, color 0.15s;
}
.code-lang-select:hover,
.code-lang-select:focus {
  opacity: 1;
  background: var(--bg-card);
  color: var(--text);
  outline: none;
}

@media (max-width: 768px) {
  .code-block-wrapper pre {
    padding-top: 38px;
  }
}
</style>
