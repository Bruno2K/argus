import DOMPurify from 'dompurify'
import { marked } from 'marked'
import Turndown from 'turndown'
import { generateJSON, type Editor, type JSONContent } from '@tiptap/core'
import { extensions, safeHref, tracked } from '../../../api/src/blocks'
export type Body = JSONContent
export function identify(body: Body) {
  const ids = new Set()
  function walk(b: Body) {
    if (tracked.includes(b.type!)) {
      b.attrs ??= {}
      if (!b.attrs.id || ids.has(b.attrs.id)) b.attrs.id = crypto.randomUUID()
      ids.add(b.attrs.id)
    }
    b.content?.forEach(walk)
  }
  walk(body)
  return body
}
const tags =
  'p br strong b i em s del strike u a h1 h2 h3 h4 h5 h6 ul ol li pre code blockquote hr table thead tbody tfoot th tr td details summary div figure span'.split(
    ' '
  )
const attrs =
  'data-file data-name data-mime data-id data-type data-checked data-details-content href start open colspan rowspan class'.split(
    ' '
  )
export function preview(text: string, html: boolean) {
  if (!text.trim() || text.length > 1500000)
    throw Error('Choose nonempty content up to 1.5 million characters.')
  const input = html ? text : marked.parse(text, { async: false })
  // The template remains inert even before sanitization. Remove URL-bearing media first.
  const template = document.createElement('template')
  template.innerHTML = input
  const root = template.content
  let removed = 0
  root
    .querySelectorAll(
      'script,style,object,iframe,form,svg,math,template,img,audio,video,source,link,base'
    )
    .forEach((el) => {
      if (!el.closest('figure[data-file]')) removed++
      el.remove()
    })
  root.querySelectorAll('figure').forEach((el) => {
    if (!/^[a-f0-9-]{36}$/.test(el.getAttribute('data-file') ?? '')) {
      removed++
      el.remove()
    } else el.replaceChildren()
  })
  root.querySelectorAll('li').forEach((el) => {
    const cb = el.querySelector(':scope > input[type=checkbox],:scope > p > input[type=checkbox]')
    if (cb) {
      el.parentElement!.dataset.type = 'taskList'
      el.dataset.type = 'taskItem'
      el.dataset.checked = String(cb.hasAttribute('checked'))
      cb.remove()
    }
  })
  root.querySelectorAll('*').forEach((el) => {
    if (!tags.includes(el.tagName.toLowerCase())) removed++
    const href = el.getAttribute('href')
    if (href && !safeHref(href)) {
      el.removeAttribute('href')
      removed++
    }
    for (const key of el.getAttributeNames()) {
      if (
        !attrs.includes(key) ||
        (key === 'data-id' && !/^[a-f0-9-]{36}$/.test(el.getAttribute(key)!))
      ) {
        el.removeAttribute(key)
        removed++
      }
    }
  })
  const clean = DOMPurify.sanitize(template.innerHTML, {
    ALLOWED_TAGS: tags,
    ALLOWED_ATTR: attrs,
    ALLOW_DATA_ATTR: false,
  })
  const body = identify(generateJSON(clean, extensions()))
  if (
    !body.content?.length ||
    !body.content.some((x) => x.content?.length || x.type === 'media' || x.type === 'horizontalRule')
  )
    throw Error('No supported content found. The draft was left intact.')
  return { body, removed }
}
export function exportDoc(editor: Editor, html: boolean) {
  const source = editor.getHTML()
  const md = new Turndown({ headingStyle: 'atx', codeBlockStyle: 'fenced', bulletListMarker: '-' })
  md.addRule('structured', {
    filter: (n) =>
      ['TABLE', 'FIGURE', 'DETAILS', 'U', 'S', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6'].includes(
        n.nodeName
      ) || n.getAttribute('data-type') === 'taskList',
    replacement: (_, n) => '\n\n' + (n as HTMLElement).outerHTML + '\n\n',
  })
  const blob = new Blob([html ? source : md.turndown(source)], {
    type: html ? 'text/html' : 'text/markdown',
  })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = 'Argus-document.' + (html ? 'html' : 'md')
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
