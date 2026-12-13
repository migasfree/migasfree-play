const BLOCKED_CONTAINERS = new Set([
  'script',
  'style',
  'iframe',
  'frame',
  'frameset',
  'object',
  'embed',
  'applet',
  'base',
  'link',
  'meta',
  'svg',
  'math',
  'template',
  'noscript',
  'form',
  'input',
  'button',
  'select',
  'textarea',
  'title',
])

const MARKDOWN_ALLOWED_TAGS = new Set([
  'p',
  'br',
  'hr',
  'b',
  'strong',
  'i',
  'em',
  'u',
  's',
  'del',
  'code',
  'pre',
  'blockquote',
  'ul',
  'ol',
  'li',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
  'span',
  'div',
])

const LEGACY_ALLOWED_TAGS = new Set([
  'br',
  'span',
  'b',
  'strong',
  'i',
  'em',
  'code',
  'pre',
  'p',
  'div',
])

const SAFE_COLOR_RE =
  /^(?:#[0-9a-fA-F]{3,8}|[a-zA-Z]{1,32}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(?:\s*,\s*(?:0|1|0?\.\d+))?\s*\))$/
const SAFE_CLASS_RE = /^[a-zA-Z0-9_\-\s]+$/

const sanitizeStyle = (rawStyle) => {
  if (!rawStyle) return ''
  const safeParts = []

  for (const decl of rawStyle.split(';')) {
    const colonIdx = decl.indexOf(':')
    if (colonIdx === -1) continue
    const prop = decl.slice(0, colonIdx).trim().toLowerCase()
    const val = decl.slice(colonIdx + 1).trim()

    if (
      (prop === 'color' || prop === 'background-color') &&
      SAFE_COLOR_RE.test(val)
    ) {
      safeParts.push(`${prop}: ${val}`)
    } else if (
      prop === 'font-weight' &&
      /^(?:normal|bold|bolder|lighter|[1-9]00)$/.test(val)
    ) {
      safeParts.push(`${prop}: ${val}`)
    }
  }

  return safeParts.join('; ')
}

const sanitizeNode = (node, doc, allowedTags) => {
  if (node.nodeType === Node.TEXT_NODE) {
    return doc.createTextNode(node.textContent || '')
  }

  if (node.nodeType !== Node.ELEMENT_NODE) {
    return null
  }

  const tag = node.tagName.toLowerCase()
  if (BLOCKED_CONTAINERS.has(tag)) {
    return null
  }

  const fragment = doc.createDocumentFragment()
  for (const child of node.childNodes) {
    const cleanChild = sanitizeNode(child, doc, allowedTags)
    if (cleanChild) {
      fragment.appendChild(cleanChild)
    }
  }

  if (!allowedTags.has(tag)) {
    return fragment
  }

  const cleanEl = doc.createElement(tag)

  const classAttr = node.getAttribute('class')
  if (classAttr && SAFE_CLASS_RE.test(classAttr)) {
    cleanEl.setAttribute('class', classAttr.trim())
  }

  const styleAttr = node.getAttribute('style')
  if (styleAttr) {
    const safeStyle = sanitizeStyle(styleAttr)
    if (safeStyle) {
      cleanEl.setAttribute('style', safeStyle)
    }
  }

  cleanEl.appendChild(fragment)
  return cleanEl
}

/**
 * Sanitizes HTML strings using an explicit DOMParser tag/attribute allowlist.
 * Preserves safe formatting tags while stripping active content and unsafe attributes.
 * @param {string} html - Raw HTML input.
 * @param {Object} [options]
 * @param {boolean} [options.legacy=false] - Restrict to legacy execution-log formatting tags.
 * @returns {string} Sanitized HTML string.
 */
export function sanitizeHtml(html, { legacy = false } = {}) {
  if (typeof html !== 'string' || !html) return ''

  const allowedTags = legacy ? LEGACY_ALLOWED_TAGS : MARKDOWN_ALLOWED_TAGS
  const parser = new DOMParser()
  const parsed = parser.parseFromString(html, 'text/html')

  const container = parsed.createElement('div')
  for (const child of parsed.body.childNodes) {
    const cleanChild = sanitizeNode(child, parsed, allowedTags)
    if (cleanChild) {
      container.appendChild(cleanChild)
    }
  }

  return container.innerHTML
}

/**
 * Extracts plain text from sanitized HTML, converting <br> tags into newlines.
 * @param {string} html - Sanitized HTML string.
 * @returns {string} Plain text representation.
 */
export function htmlToPlainText(html) {
  if (typeof html !== 'string' || !html) return ''
  const parser = new DOMParser()
  const parsed = parser.parseFromString(
    html.replace(/<br\s*\/?>/gi, '\n'),
    'text/html',
  )
  return parsed.body.textContent || ''
}

/**
 * markdown-it plugin that sanitizes rendered HTML output (including raw HTML blocks/inline).
 */
export function sanitizeMarkdownPlugin(md) {
  const originalRender = md.render.bind(md)
  md.render = (src, env) => sanitizeHtml(originalRender(src, env))
}
