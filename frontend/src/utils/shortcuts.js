const MAC_MODIFIERS = {
  Mod: '⌘',
  Ctrl: '⌃',
  Alt: '⌥',
  Shift: '⇧',
}

const OTHER_MODIFIERS = {
  Mod: 'Ctrl',
  Ctrl: 'Ctrl',
  Alt: 'Alt',
  Shift: 'Shift',
}

export function isMac() {
  if (typeof navigator === 'undefined') return false
  const platform = navigator.platform || navigator.userAgentData?.platform || ''
  if (/mac|iphone|ipad|ipod/i.test(platform)) return true
  const ua = navigator.userAgent || ''
  return /macintosh|mac os x/i.test(ua)
}

export function formatShortcut(combo) {
  if (!combo) return ''
  const mac = isMac()
  const parts = combo.split('+').map(part => part.trim()).filter(Boolean)
  if (mac) {
    return parts.map(part => MAC_MODIFIERS[part] || part).join('')
  }
  return parts.map(part => OTHER_MODIFIERS[part] || part).join('+')
}

export function withShortcut(label, combo) {
  const formatted = formatShortcut(combo)
  return formatted ? `${label} (${formatted})` : label
}
