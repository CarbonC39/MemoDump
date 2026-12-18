import { Tokenizer } from 'marked'

const CJK_RE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u3000-\u303F\uFF00-\uFFEF]/u
const HAS_BLANK_LINE_RE = /\n[ \t]*\n/
const WHITESPACE_RE = /\s/

function isCjk(char) {
  return Boolean(char) && CJK_RE.test(char)
}

/**
 * Find the first valid closing `delim` in `maskedSrc` starting after the opening `delim`.
 * Skips masked regions (codespans, links, HTML, escapes) and delimiters adjacent to
 * inner whitespace or extra delimiter characters.
 */
function findClosingDelimiter(src, maskedSrc, delim) {
  const len = delim.length
  const char = delim[0]
  const offset = maskedSrc.length - src.length
  const maskedRest = maskedSrc.slice(offset + len)

  let pos = 1
  while (pos < maskedRest.length) {
    const idx = maskedRest.indexOf(delim, pos)
    if (idx === -1) return -1

    const prevMasked = maskedRest[idx - 1]
    const nextMasked = maskedRest[idx + len]
    const prevRaw = src[len + idx - 1]

    if (prevMasked !== char && nextMasked !== char && !WHITESPACE_RE.test(prevRaw)) {
      const text = src.slice(len, len + idx)
      if (!HAS_BLANK_LINE_RE.test(text)) {
        return idx
      }
    }
    pos = idx + 1
  }
  return -1
}

/**
 * Marked inline tokenizer overrides for CJK text:
 * - Only parses double-tilde `~~...~~` as strikethrough (never single `~` like `10~20`).
 * - Relaxes CommonMark flanking for `~~...~~`, `**...**`, and `*...*` when CJK characters
 *   or CJK punctuation are adjacent to the delimiters without spaces.
 */
export const cjkInlineExtension = {
  tokenizer: {
    del(src, maskedSrc, prevChar = '') {
      if (prevChar === '~' || !src.startsWith('~~') || src.startsWith('~~~')) return undefined
      const offset = maskedSrc.length - src.length
      if (offset > 0 && maskedSrc[offset - 1] === '~') return undefined
      if (!src[2] || WHITESPACE_RE.test(src[2])) return undefined

      const closeIdx = findClosingDelimiter(src, maskedSrc, '~~')
      if (closeIdx === -1) return undefined

      const raw = src.slice(0, 2 + closeIdx + 2)
      const text = src.slice(2, 2 + closeIdx)
      return {
        type: 'del',
        raw,
        text,
        tokens: this.lexer.inlineTokens(text),
      }
    },

    emStrong(src, maskedSrc, prevChar = '') {
      const standard = Tokenizer.prototype.emStrong.call(this, src, maskedSrc, prevChar)
      if (standard) return standard

      let delim
      if (src.startsWith('**') && !src.startsWith('***')) {
        delim = '**'
      } else if (src.startsWith('*') && !src.startsWith('**')) {
        delim = '*'
      } else {
        return undefined
      }

      const len = delim.length
      const offset = maskedSrc.length - src.length
      if (prevChar === '*' || (offset > 0 && maskedSrc[offset - 1] === '*')) return undefined

      const firstInner = src[len]
      if (!firstInner || WHITESPACE_RE.test(firstInner)) return undefined

      const closeIdx = findClosingDelimiter(src, maskedSrc, delim)
      if (closeIdx === -1) return undefined

      const text = src.slice(len, len + closeIdx)
      const lastInner = text[text.length - 1]
      const afterChar = src[len + closeIdx + len] || ''

      if (!isCjk(prevChar) && !isCjk(afterChar) && !isCjk(firstInner) && !isCjk(lastInner)) {
        return undefined
      }

      const raw = src.slice(0, len + closeIdx + len)
      return {
        type: len === 2 ? 'strong' : 'em',
        raw,
        text,
        tokens: this.lexer.inlineTokens(text),
      }
    },
  },
}

/** Apply CJK-friendly inline Markdown delimiter rules to a `Marked` instance. */
export function applyCjkMarkdownRules(markedInstance) {
  return markedInstance.use(cjkInlineExtension)
}
