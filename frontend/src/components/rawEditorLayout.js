export function fitTextareaToContent(element) {
  if (!element?.parentElement || element.getBoundingClientRect().width === 0) return
  const style = element.ownerDocument.defaultView.getComputedStyle(element)
  const mirror = element.cloneNode(false)
  mirror.removeAttribute('id')
  mirror.removeAttribute('name')
  mirror.setAttribute('aria-hidden', 'true')
  mirror.tabIndex = -1
  mirror.value = element.value
  Object.assign(mirror.style, {
    position: 'fixed', left: '-100000px', top: '0',
    visibility: 'hidden', pointerEvents: 'none', display: 'block',
    flex: 'none', width: style.width, height: '0px',
    minHeight: '0px', maxHeight: 'none', overflow: 'hidden',
  })

  // A zero-height live editor temporarily shrinks the page's scroll range.
  // Measure a sibling with the same inherited/scoped styles instead.
  element.parentElement.appendChild(mirror)
  try {
    const px = value => Number.parseFloat(value) || 0
    const height = style.boxSizing === 'border-box'
      ? mirror.scrollHeight + px(style.borderTopWidth) + px(style.borderBottomWidth)
      : mirror.scrollHeight - px(style.paddingTop) - px(style.paddingBottom)
    element.style.height = `${Math.ceil(height)}px`
  } finally {
    mirror.remove()
  }
}
