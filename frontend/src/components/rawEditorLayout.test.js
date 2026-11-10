// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { fitTextareaToContent } from './rawEditorLayout'

afterEach(() => { document.body.replaceChildren(); vi.restoreAllMocks() })

function textarea({ height = '120px', contentHeight = 480, boxSizing = 'border-box' } = {}) {
  const element = document.createElement('textarea')
  element.id = 'editor'
  element.name = 'content'
  element.value = 'long text'
  element.style.height = height
  document.body.appendChild(element)
  vi.spyOn(element, 'getBoundingClientRect').mockReturnValue({ width: 600 })
  vi.spyOn(window, 'getComputedStyle').mockReturnValue({
    width: '600px', boxSizing,
    borderTopWidth: '1px', borderBottomWidth: '1px', paddingTop: '16px', paddingBottom: '16px',
  })
  vi.spyOn(HTMLTextAreaElement.prototype, 'scrollHeight', 'get').mockImplementation(function () {
    expect(element.style.height).toBe(height)
    expect(this).not.toBe(element)
    expect(this.value).toBe(element.value)
    expect(this.getAttribute('aria-hidden')).toBe('true')
    expect(this.id).toBe('')
    expect(this.name).toBe('')
    return contentHeight
  })
  return element
}

describe('fitTextareaToContent', () => {
  it('measures without collapsing the live editor and removes the mirror', () => {
    const element = textarea()
    element.setSelectionRange(2, 5)
    fitTextareaToContent(element)
    expect(element.style.height).toBe('482px')
    expect(element.selectionStart).toBe(2)
    expect(element.selectionEnd).toBe(5)
    expect(document.querySelectorAll('textarea')).toHaveLength(1)
  })

  it('shrinks after deletion without an intermediate zero height', () => {
    const element = textarea({ height: '2000px', contentHeight: 150 })
    fitTextareaToContent(element)
    expect(element.style.height).toBe('152px')
  })

  it('subtracts padding for content-box sizing', () => {
    const element = textarea({ boxSizing: 'content-box' })
    fitTextareaToContent(element)
    expect(element.style.height).toBe('448px')
  })

  it('leaves hidden editors alone until their width can be measured', () => {
    const element = textarea()
    element.getBoundingClientRect.mockReturnValue({ width: 0 })
    fitTextareaToContent(element)
    expect(element.style.height).toBe('120px')
    expect(document.querySelectorAll('textarea')).toHaveLength(1)
  })

  it('accepts an unavailable textarea during mode transitions', () => {
    expect(() => fitTextareaToContent(null)).not.toThrow()
  })
})
