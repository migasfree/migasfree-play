import { describe, it, expect } from 'vitest'
import {
  sanitizeHtml,
  htmlToPlainText,
  sanitizeMarkdownPlugin,
} from 'src/utils/sanitizeHtml'

describe('sanitizeHtml', () => {
  it('preserves safe formatting tags and safe inline colors', () => {
    const input =
      '<p>Hello <b>world</b><br><span style="color: #00ff00; font-weight: bold">OK</span></p>'
    const output = sanitizeHtml(input)

    expect(output).toContain('<b>world</b>')
    expect(output).toContain('<br>')
    expect(output).toContain('color: #00ff00')
    expect(output).toContain('font-weight: bold')
  })

  it('strips dangerous elements and all event handlers / unsafe styles', () => {
    const payload =
      '<script>alert(1)</script>' +
      '<img src="x" onerror="alert(2)">' +
      '<svg onload="alert(3)"><circle /></svg>' +
      '<iframe src="javascript:alert(4)"></iframe>' +
      '<span style="color: red; background-image: url(javascript:alert(5))" onclick="alert(6)">Text</span>'

    const output = sanitizeHtml(payload)

    expect(output).not.toContain('<script')
    expect(output).not.toContain('alert(1)')
    expect(output).not.toContain('onerror')
    expect(output).not.toContain('<img')
    expect(output).not.toContain('<svg')
    expect(output).not.toContain('<iframe')
    expect(output).not.toContain('onclick')
    expect(output).not.toContain('background-image')
    expect(output).toContain('<span style="color: red">Text</span>')
  })

  it('supports legacy execution mode restricting to formatting tags', () => {
    const input =
      '<h1>Title</h1><span style="color: green">Done</span><br /><script>evil()</script>'
    const output = sanitizeHtml(input, { legacy: true })

    expect(output).not.toContain('<h1>')
    expect(output).not.toContain('<script>')
    expect(output).toContain('Title')
    expect(output).toContain('<span style="color: green">Done</span>')
    expect(output).toContain('<br>')
  })

  it('converts sanitized HTML to plain text preserving newlines from <br>', () => {
    expect(htmlToPlainText('Line 1<br><span>Line 2 &amp; more</span>')).toBe(
      'Line 1\nLine 2 & more',
    )
  })

  it('sanitizeMarkdownPlugin wraps md.render and sanitizes rendered HTML', () => {
    const md = {
      render: (src) =>
        `<p><strong>${src}</strong></p><img src=x onerror=alert(1)>`,
    }
    sanitizeMarkdownPlugin(md)

    const out = md.render('Safe')
    expect(out).toBe('<p><strong>Safe</strong></p>')
  })
})
