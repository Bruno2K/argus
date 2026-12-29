// Shared by the API validator and both reader and writer. Keep this file browser-safe.
import { Node } from '@tiptap/core'
import { StarterKit } from '@tiptap/starter-kit'
import { TableKit } from '@tiptap/extension-table'
import { Details, DetailsSummary, DetailsContent } from '@tiptap/extension-details'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import { UniqueID } from '@tiptap/extension-unique-id'
export const tracked = [
  'paragraph',
  'heading',
  'codeBlock',
  'blockquote',
  'bulletList',
  'orderedList',
  'listItem',
  'taskList',
  'taskItem',
  'table',
  'tableRow',
  'tableHeader',
  'tableCell',
  'details',
  'detailsSummary',
  'detailsContent',
  'media',
  'horizontalRule',
]
export const safeHref = (url: string) =>
  typeof url === 'string' &&
  /^(https?:\/\/[^\s<>]+|#\/documents\?doc=[a-f0-9-]{36}(&rev=\d+)?(&anchor=[a-f0-9-]{36})?)$/i.test(url)
const Media = Node.create({
  name: 'media',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes() {
    return Object.fromEntries(
      ['file', 'name', 'mime'].map((k) => [
        k,
        {
          default: '',
          parseHTML: (e: HTMLElement) => e.getAttribute('data-' + k),
          renderHTML: (a: any) => ({ ['data-' + k]: a[k] }),
        },
      ])
    )
  },
  parseHTML() {
    return [{ tag: 'figure[data-file]' }]
  },
  renderHTML({ node, HTMLAttributes }) {
    const { file, name, mime } = node.attrs,
      src = '/api/library/files/' + encodeURIComponent(file)
    const download = ['a', { href: src, download: name }, name]
    return [
      'figure',
      HTMLAttributes,
      ...(mime.startsWith('image/')
        ? [['img', { src, alt: name }]]
        : mime.startsWith('audio/')
          ? [['audio', { src, controls: '', preload: 'none' }]]
          : []),
      ['figcaption', {}, download],
    ] as any
  },
})
export function extensions(editable = false) {
  return [
    StarterKit.configure({
      link: {
        openOnClick: !editable,
        autolink: false,
        linkOnPaste: false,
        isAllowedUri: safeHref,
        HTMLAttributes: { target: null, rel: 'noopener noreferrer nofollow' },
      },
    }),
    TaskList,
    TaskItem.configure({ nested: true }),
    TableKit,
    Details.configure({ persist: true }),
    DetailsSummary,
    DetailsContent,
    Media,
    UniqueID.configure({ types: tracked, updateDocument: editable }),
  ]
}
