import { unified } from 'unified'
import remarkParse from 'remark-parse'
import remarkGfm from 'remark-gfm'

const previewParser = unified().use(remarkParse).use(remarkGfm)
const previewBlockNodes = new Set([
  'paragraph', 'heading', 'blockquote', 'list', 'listItem', 'table', 'tableRow',
  'code', 'html', 'thematicBreak',
])
const ignoredPreviewNodes = new Set([
  'code', 'html', 'image', 'imageReference', 'definition', 'thematicBreak',
])

function collectPreviewText(node, output, preview) {
  if (preview) {
    if (node.type === 'image' || node.type === 'imageReference') preview.images++
    if (node.type === 'code') {
      preview.codes++
      preview.firstCode ??= node
    }
    if (node.type === 'listItem' && typeof node.checked === 'boolean') {
      output.push(node.checked ? '☑ ' : '☐ ')
    }
  }
  if (node.type === 'text' || node.type === 'inlineCode') {
    output.push(node.value || '')
    return
  }
  if (node.type === 'break') {
    output.push('\n')
    return
  }
  if (ignoredPreviewNodes.has(node.type)) {
    if (previewBlockNodes.has(node.type)) output.push('\n')
    return
  }

  for (const child of node.children || []) collectPreviewText(child, output, preview)
  if (previewBlockNodes.has(node.type)) output.push('\n')
}

/**
 * Convert Markdown into the visible plain text used by note previews.
 * Parsing first means plain angle-bracket text is not confused with HTML.
 */
export function stripMarkdown(text) {
  return previewText(text)
}

function previewText(text, preview) {
  if (!text) return ''
  const output = []
  collectPreviewText(previewParser.parse(text), output, preview)
  return output.join('')
    .replace(/[ \t\r]+/g, ' ')                // collapse horizontal whitespace
    .replace(/ *\n */g, '\n')                 // trim around line boundaries
    .replace(/\n+/g, '\n')                    // collapse multiple blank lines
    .trim()
}

/**
 * Check if a note name is a timestamp (e.g., "2025-01-15_123456")
 */
export function isTimestampName(name) {
  return /^\d{4}-\d{2}-\d{2}_\d{6}/.test(name)
}

export function extractCardPreview(markdown) {
  const preview = { images: 0, codes: 0, firstCode: null }
  let text = previewText(markdown, preview)
  const hints = []
  if (preview.images) hints.push({ type: 'image', count: preview.images })
  if (preview.codes) {
    hints.push({ type: 'code', count: preview.codes, lang: preview.firstCode.lang || '' })
    text ||= preview.firstCode.value.split('\n').map(line => line.trim())
      .filter(Boolean).slice(0, 3).join('\n').slice(0, 180).trimEnd()
  }
  return { text, hints }
}

export function formatRelativeTime(modTime, locale = 'zh-CN') {
  if (!Number.isFinite(modTime) || !modTime) return ''
  // Both current APIs use milliseconds. Also accept Unix seconds.
  const date = new Date(Math.abs(modTime) < 1e11 ? modTime * 1000 : modTime)
  if (Number.isNaN(date.getTime())) return ''
  const now = new Date()
  const minutes = Math.floor((now - date) / 60_000)
  const chinese = /^zh(?:-|$)/i.test(locale)
  const yesterday = new Date(now)
  yesterday.setDate(yesterday.getDate() - 1)
  if (minutes >= 0 && date.toDateString() === yesterday.toDateString()) {
    return chinese ? '昨天' : 'Yesterday'
  }
  if (minutes < 1) return chinese ? '刚刚' : 'Just now'
  if (minutes < 60) return chinese ? `${minutes} 分钟前` : `${minutes}m ago`
  if (minutes < 1440) {
    const hours = Math.floor(minutes / 60)
    return chinese ? `${hours} 小时前` : `${hours}h ago`
  }
  return `${date.getMonth() + 1}/${date.getDate()}`
}
