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

function collectPreviewTokens(node, output, includeRich) {
  if (includeRich) {
    if (node.type === 'image' || node.type === 'imageReference') {
      output.push({ type: 'image' })
      return
    }
    if (node.type === 'code') {
      output.push({ type: 'code', lang: (node.lang || '').trim() })
      output.push('\n')
      return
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

  for (const child of node.children || []) collectPreviewTokens(child, output, includeRich)
  if (previewBlockNodes.has(node.type)) output.push('\n')
}

function normalizePreviewWhitespace(text) {
  return text
    .replace(/[ \t\r]+/g, ' ')                // collapse horizontal whitespace
    .replace(/ *\n */g, '\n')                 // trim around line boundaries
    .replace(/\n+/g, '\n')                    // collapse multiple blank lines
}

/**
 * Extract normalized inline preview segments from Markdown for waterfall cards.
 * Returns objects of type 'text' ({ type: 'text', value }), 'image' ({ type: 'image' }),
 * or 'code' ({ type: 'code', lang }).
 */
export function extractCardPreviewSegments(markdown) {
  if (!markdown) return []
  const tokens = []
  collectPreviewTokens(previewParser.parse(markdown), tokens, true)

  const segments = []
  for (const token of tokens) {
    if (typeof token === 'string') {
      const prev = segments[segments.length - 1]
      if (prev?.type === 'text') {
        prev.value += token
      } else {
        segments.push({ type: 'text', value: token })
      }
    } else {
      segments.push(token)
    }
  }

  for (const seg of segments) {
    if (seg.type === 'text') {
      seg.value = normalizePreviewWhitespace(seg.value)
    }
  }

  if (segments[0]?.type === 'text') {
    segments[0].value = segments[0].value.trimStart()
    if (!segments[0].value) segments.shift()
  }
  const last = segments[segments.length - 1]
  if (last?.type === 'text') {
    last.value = last.value.trimEnd()
    if (!last.value) segments.pop()
  }

  return segments.filter(seg => seg.type !== 'text' || seg.value.length > 0)
}

/**
 * Convert Markdown into the visible plain text used by note previews.
 * Parsing first means plain angle-bracket text is not confused with HTML.
 */
export function stripMarkdown(text) {
  if (!text) return ''
  const output = []
  collectPreviewTokens(previewParser.parse(text), output, false)
  return normalizePreviewWhitespace(output.join('')).trim()
}

/**
 * Check if a note name is a timestamp (e.g., "2025-01-15_123456")
 */
export function isTimestampName(name) {
  return /^\d{4}-\d{2}-\d{2}_\d{6}/.test(name)
}

export function extractCardPreview(markdown, locale = 'zh-CN') {
  const chinese = /^zh(?:-|$)/i.test(locale)
  const imageLabel = chinese ? '[图片]' : '[Image]'
  const codeLabel = chinese ? '[代码块]' : '[Code]'
  const text = extractCardPreviewSegments(markdown)
    .map((seg) => {
      if (seg.type === 'image') return imageLabel
      if (seg.type === 'code') return seg.lang ? `[${seg.lang}]` : codeLabel
      return seg.value
    })
    .join('')
  return { text, hints: [] }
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
