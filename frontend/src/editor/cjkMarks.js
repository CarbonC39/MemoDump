import { markInputRule, markPasteRule } from '@tiptap/core'
import {
  Bold,
  underscoreInputRegex as boldUnderscoreInputRegex,
  underscorePasteRegex as boldUnderscorePasteRegex,
} from '@tiptap/extension-bold'
import {
  Italic,
  underscoreInputRegex as italicUnderscoreInputRegex,
  underscorePasteRegex as italicUnderscorePasteRegex,
} from '@tiptap/extension-italic'
import { Strike } from '@tiptap/extension-strike'

function isEscaped(text, index) {
  let backslashes = 0
  for (let i = index - 1; i >= 0 && text[i] === '\\'; i--) {
    backslashes++
  }
  return backslashes % 2 === 1
}

/**
 * Build function-based input/paste rule finders for symmetric delimiters (`~~`, `**`, `*`)
 * without requiring leading whitespace so CJK text like `中文**加粗**` converts in place.
 */
function createDelimiterFinders(delim) {
  const ch = delim[0]
  const esc = delim.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const innerPattern = `([^${ch}\\s](?:[^${ch}]*[^${ch}\\s])?)`
  const inputRegex = new RegExp(`${esc}${innerPattern}${esc}$`)
  const pasteRegex = new RegExp(`${esc}${innerPattern}${esc}`, 'g')

  const isBoundaryValid = (text, start, end, checkAfter) => {
    if (start > 0 && text[start - 1] === ch) return false
    if (isEscaped(text, start) || isEscaped(text, end - delim.length)) return false
    if (checkAfter && text[end] === ch) return false
    return true
  }

  return {
    inputFind(text) {
      const match = inputRegex.exec(text)
      if (!match) return null
      if (!isBoundaryValid(text, match.index, match.index + match[0].length, false)) return null
      return {
        index: match.index,
        text: match[0],
        replaceWith: match[1],
      }
    },
    pasteFind(text) {
      pasteRegex.lastIndex = 0
      const matches = []
      let match
      while ((match = pasteRegex.exec(text)) !== null) {
        if (!isBoundaryValid(text, match.index, match.index + match[0].length, true)) continue
        matches.push({
          index: match.index,
          text: match[0],
          replaceWith: match[1],
        })
      }
      return matches
    },
  }
}

const strikeFinders = createDelimiterFinders('~~')
const boldStarFinders = createDelimiterFinders('**')
const italicStarFinders = createDelimiterFinders('*')

/** Strike extension supporting `~~text~~` immediately after CJK characters without spaces. */
export const CjkStrike = Strike.extend({
  addInputRules() {
    return [markInputRule({ find: strikeFinders.inputFind, type: this.type })]
  },
  addPasteRules() {
    return [markPasteRule({ find: strikeFinders.pasteFind, type: this.type })]
  },
})

/** Bold extension supporting `**text**` immediately after CJK characters without spaces. */
export const CjkBold = Bold.extend({
  addInputRules() {
    return [
      markInputRule({ find: boldStarFinders.inputFind, type: this.type }),
      markInputRule({ find: boldUnderscoreInputRegex, type: this.type }),
    ]
  },
  addPasteRules() {
    return [
      markPasteRule({ find: boldStarFinders.pasteFind, type: this.type }),
      markPasteRule({ find: boldUnderscorePasteRegex, type: this.type }),
    ]
  },
})

/** Italic extension supporting `*text*` immediately after CJK characters without spaces. */
export const CjkItalic = Italic.extend({
  addInputRules() {
    return [
      markInputRule({ find: italicStarFinders.inputFind, type: this.type }),
      markInputRule({ find: italicUnderscoreInputRegex, type: this.type }),
    ]
  },
  addPasteRules() {
    return [
      markPasteRule({ find: italicStarFinders.pasteFind, type: this.type }),
      markPasteRule({ find: italicUnderscorePasteRegex, type: this.type }),
    ]
  },
})
