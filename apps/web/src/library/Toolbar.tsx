import { ResourceSelect, documentOptions } from '../components/ui/resource-picker'
import { useRef, useState } from 'react'
import type { Editor } from '@tiptap/core'
import {
  Bold,
  Italic,
  Underline,
  List,
  ListOrdered,
  ListChecks,
  Heading2,
  Heading3,
  Code2,
  Quote,
  Paperclip,
  Link,
  Table,
  Unlink,
  ChevronsUpDown,
  Undo,
  Redo,
} from 'lucide-react'
import { api, Modal, type Catalog, url } from './common'
import { Button as Btn } from '../components/ui/button'
import { safeHref } from '../../../api/src/blocks'
import { preview } from './interchange'
import { ReadBody } from './Reader'
export function Toolbar({
  e,
  c,
  id,
  fail,
}: {
  e: Editor
  c: Catalog
  id: string
  fail: (v: string) => void
}) {
  const [mode, set] = useState(''),
    [text, change] = useState(''),
    [html, format] = useState(false),
    [error, report] = useState('')
  const [result, show] = useState<ReturnType<typeof preview>>(),
    [busy, wait] = useState(false)
  const ref = useRef<HTMLInputElement>(null)
  function close() {
    show(undefined)
    change('')
    report('')
    set('')
  }
  const chain = () => e.chain().focus()
  const buttons: [string, any, () => any, string?][] = [
    ['Undo', Undo, () => chain().undo().run()],
    ['Redo', Redo, () => chain().redo().run()],
    ['Heading 2', Heading2, () => chain().toggleHeading({ level: 2 }).run()],
    ['Heading 3', Heading3, () => chain().toggleHeading({ level: 3 }).run()],
    ['Bold', Bold, () => chain().toggleBold().run(), 'bold'],
    ['Italic', Italic, () => chain().toggleItalic().run(), 'italic'],
    ['Underline', Underline, () => chain().toggleUnderline().run(), 'underline'],
    ['Bullet list', List, () => chain().toggleBulletList().run(), 'bulletList'],
    ['Numbered list', ListOrdered, () => chain().toggleOrderedList().run(), 'orderedList'],
    ['Checklist', ListChecks, () => chain().toggleTaskList().run(), 'taskList'],
    ['Quote', Quote, () => chain().toggleBlockquote().run(), 'blockquote'],
    ['Code block', Code2, () => chain().toggleCodeBlock().run(), 'codeBlock'],
    [
      'Collapsible section',
      ChevronsUpDown,
      () =>
        chain()
          .insertContent({
            type: 'details',
            attrs: { open: true },
            content: [
              { type: 'detailsSummary', content: [{ type: 'text', text: 'Section' }] },
              { type: 'detailsContent', content: [{ type: 'paragraph' }] },
            ],
          })
          .run(),
    ],
    ['Insert table', Table, () => chain().insertTable({ rows: 3, cols: 2 }).run()],
    ['Insert link', Link, () => set('Insert link'), 'link'],
    ['Remove link', Unlink, () => chain().extendMarkRange('link').unsetLink().run()],
    ['Attach file', Paperclip, () => ref.current?.click()],
  ]
  async function attach(file: File) {
    wait(true)
    fail('')
    try {
      if (file.size > 8388608) throw Error('Choose a file up to 8 MiB.')
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result).split(',')[1])
        reader.onerror = () => reject(Error('Cannot read file'))
        reader.readAsDataURL(file)
      })
      const attrs = await api('upload', {
        id,
        name: file.name,
        mime: file.type === 'audio/x-wav' ? 'audio/wav' : file.type,
        data,
      })
      chain()
        .insertContent([{ type: 'media', attrs }, { type: 'paragraph' }])
        .run()
    } catch (err) {
      fail((err as Error).message)
    } finally {
      wait(false)
    }
  }
  return (
    <>
      <div className="tools" role="group" aria-label="Formatting">
        {buttons.map(([name, Icon, action, mark]) => (
          <button
            key={name}
            type="button"
            title={name}
            aria-label={name}
            aria-pressed={mark ? e.isActive(mark) : undefined}
            onMouseDown={(evt) => evt.preventDefault()}
            onClick={action}
            disabled={busy}
          >
            <Icon />
          </button>
        ))}
        <input
          hidden
          ref={ref}
          aria-label="Upload attachment"
          type="file"
          accept="image/png,image/jpeg,application/pdf,audio/mpeg,audio/ogg,audio/wav"
          onChange={(ev) => {
            const f = ev.target.files?.[0]
            if (f) attach(f)
            ev.target.value = ''
          }}
        />
        <button onClick={() => set('Import content')}>Import</button>
        {e.isActive('table') && (
          <>
            <button onClick={() => chain().addRowAfter().run()}>+ Row</button>
            <button onClick={() => chain().addColumnAfter().run()}>+ Column</button>
            <button onClick={() => chain().deleteTable().run()}>Remove table</button>
          </>
        )}
      </div>
      {busy && <p role="status">Uploading privately…</p>}
      {mode && (
        <Modal title={mode} close={close}>
          {mode === 'Insert link' ? (
            <form
              onSubmit={(ev) => {
                ev.preventDefault()
                const data = new FormData(ev.currentTarget)
                const doc = c.docs.find((x) => x.id === data.get('doc')),
                  href = doc ? url({ doc: doc.id }) : String(data.get('href'))
                if (!safeHref(href))
                  return report('Choose a document or enter an HTTP or HTTPS address.')
                if (e.state.selection.empty)
                  chain()
                    .insertContent({
                      type: 'text',
                      text: doc?.title || href,
                      marks: [{ type: 'link', attrs: { href } }],
                    })
                    .run()
                else chain().setLink({ href }).run()
                close()
              }}
            >
              <LinkDocumentPicker docs={c.docs} />
              <label>
                Or web address
                <input name="href" placeholder="https://" />
              </label>
              <Btn>Insert</Btn>
            </form>
          ) : result ? (
            <>
              <p>
                {result.removed} unsupported elements or attributes removed. Layout and styling may
                change. Private attachments require the original document. Check the preview before
                replacing your draft.
              </p>
              <div className="sample">
                <ReadBody body={result.body} />
              </div>
              <div className="actions">
                <Btn
                  onClick={() => {
                    e.commands.setContent(result.body)
                    close()
                  }}
                >
                  Replace draft
                </Btn>
                <Btn variant="outline" onClick={() => show(undefined)}>
                  Back
                </Btn>
              </div>
            </>
          ) : (
            <form
              onSubmit={(ev) => {
                ev.preventDefault()
                try {
                  show(preview(text, html))
                  report('')
                } catch (e) {
                  report((e as Error).message)
                }
              }}
            >
              <label>
                Format
                <select
                  value={html ? 'HTML' : 'Markdown'}
                  onChange={(ev) => format(ev.target.value === 'HTML')}
                >
                  <option>Markdown</option>
                  <option>HTML</option>
                </select>
              </label>
              <label>
                Open a file
                <input
                  type="file"
                  accept=".md,.html,.htm,.txt"
                  onChange={async (ev) => {
                    const file = ev.target.files?.[0]
                    if (file) {
                      if (file.size > 2000000) return report('Input too large.')
                      format(/\.html?$/i.test(file.name))
                      change(await file.text())
                    }
                  }}
                />
              </label>
              <label>
                Source
                <textarea rows={7} value={text} onChange={(ev) => change(ev.target.value)} />
              </label>
              <Btn>Preview import</Btn>
            </form>
          )}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </Modal>
      )}
    </>
  )
}
function LinkDocumentPicker({ docs }: { docs: Parameters<typeof documentOptions>[0] }) {
  const [id, select] = useState('')
  return (
    <ResourceSelect
      name="doc"
      label="Library document"
      options={documentOptions(docs)}
      value={id}
      onChange={select}
    />
  )
}
