import { Review, Relations, type Relation } from './Review'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEditor, EditorContent } from '@tiptap/react'
import { PenLine, Download, Check, Save } from 'lucide-react'
import { Button as Btn } from '../components/ui/button'
import { extensions } from '../../../api/src/blocks'
import { api, date, Failure, Modal, route, url, type Catalog, type Doc, type Route } from './common'
import { Toolbar } from './Toolbar'
import { exportDoc, identify, type Body } from './interchange'
import './reader.css'
export type Revision = {
  id: string
  version: number
  label: string
  author: string
  created: string
  body: Body
  schema_version: number
  restored_from?: number
}
export type Draft = {
  id: string
  base: number
  seq: number
  body: Body
  state: string
  saved: string
  label: string
}
export type Detail = {
  rev: Revision
  head: number
  history: Revision[]
  drafts: Draft[]
  links: Relation[]
}
export function ReadBody({ body }: { body: Body }) {
  const editor = useEditor(
    { extensions: extensions(), content: body, editable: false, injectCSS: false },
    [body]
  )
  return <EditorContent className="prose" editor={editor} />
}
export function Reader({ d, c, r, aside }: { d: Doc; c: Catalog; r: Route; aside: ReactNode }) {
  const query = useQuery({
    queryKey: ['reading', d.id, r.rev],
    queryFn: () => api<Detail>('doc/' + d.id + (r.rev ? '?rev=' + encodeURIComponent(r.rev) : '')),
    refetchOnWindowFocus: false,
    staleTime: 0,
    retry: false,
  })
  if (query.error)
    return (
      <div className="blank">
        <p>Document or version unavailable.</p>
        <a className="lnk" href={url({ doc: d.id })}>
          Open latest
        </a>
      </div>
    )
  if (!query.data) return <p>Opening document…</p>
  if (query.data.rev.schema_version !== 1)
    return <p role="alert">Unknown document schema. Open this page with a compatible editor.</p>
  return <Document key={d.id + '-' + (r.rev || 'current')} info={query.data} {...{ d, c, r, aside }} />
}
function Document({
  d,
  c,
  r,
  aside,
  info,
}: {
  d: Doc
  c: Catalog
  r: Route
  aside: ReactNode
  info: Detail
}) {
  const client = useQueryClient(),
    { rev, head, drafts } = info
  const [draft, edit] = useState<Draft>(),
    [modal, show] = useState(''),
    [error, fail] = useState('')
  const editor = useEditor(
    { extensions: extensions(), content: rev.body, editable: false, injectCSS: false },
    [rev.id]
  )
  const article = useRef<HTMLElement>(null)
  const current = { ...r, rev: '', anchor: '' }
  async function refresh() {
    await Promise.all([
      client.invalidateQueries({ queryKey: ['reading', d.id] }),
      client.invalidateQueries({ queryKey: ['library'] }),
    ])
  }
  async function finish() {
    await refresh()
    edit(undefined)
    show('')
    route(current)
  }
  async function exportVersion(html: boolean) {
    try {
      const authorized = await api<Detail>('doc/' + d.id + '?rev=' + rev.version)
      if (!editor || authorized.rev.id !== rev.id) throw Error('Version unavailable.')
      exportDoc(editor, html)
    } catch (e) {
      fail((e as Error).message)
    } finally {
      show('')
    }
  }
  function begin(body = rev.body, base = rev.version) {
    edit({ id: crypto.randomUUID(), seq: 0, base, body, state: 'draft', label: '', saved: '' })
    show('')
  }
  useEffect(() => {
    article.current?.querySelectorAll('.found').forEach((x) => x.classList.remove('found'))
    if (!editor || !r.anchor || draft) return
    const t = setTimeout(() => {
      const el = [...(article.current?.querySelectorAll<HTMLElement>('[data-id]') ?? [])].find(
        (el) => el.dataset.id === r.anchor
      )
      if (el) {
        for (let p = el.parentElement; p; p = p.parentElement)
          if (p.dataset.type === 'details' && !p.classList.contains('is-open'))
            p.querySelector('button')?.click()
        el.scrollIntoView({ block: 'center' })
        el.classList.add('found')
      } else fail('This section has changed. Browse the current contents.')
    }, 90)
    return () => clearTimeout(t)
  }, [editor, r.anchor, draft])
  const headings = rev.body.content?.filter((n) => n.type === 'heading') ?? []
  const [review, compare] = useState<Draft>()
  const proposals = drafts.filter((a) => a.state === 'proposed')
  const pending = drafts.filter((a) => a.state === 'draft')
  return (
    <div className="work">
      <article ref={article}>
        <button
          className="lnk show-rail"
          onClick={() => document.querySelector<HTMLElement>('.rail')?.focus()}
        >
          Details & links ↓
        </button>
        <header className="documentMast">
        <div className="eyebrow">
          {draft
            ? 'Draft · Based on v' + draft.base
            : rev.version === head
              ? 'Published · v' + head
              : 'Historical · v' + rev.version}
        </div>
        <h1>{d.title}</h1>
        {!draft && <small>{rev.label} · {rev.author} · {date(rev.created)}</small>}
        </header>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        {draft ? (
          <Writer key={draft.id} {...{ draft, c, d, finish }} />
        ) : (
          <>
            <div className="actions controls">
              <a
                className="lnk"
                href={
                  '#/research?doc=' +
                  d.id +
                  '&rev=' +
                  rev.version +
                  (r.anchor ? '&anchor=' + encodeURIComponent(r.anchor) : '')
                }
              >
                Research {r.anchor ? 'passage' : 'document'}
              </a>
              {rev.version === head ? (
                <Btn onClick={() => begin()}>
                  <PenLine />
                  Edit
                </Btn>
              ) : (
                <a className="lnk" href={url(current)}>
                  Open latest
                </a>
              )}
              <Btn
                variant="outline"
                onClick={() => {
                  compare(undefined)
                  show('History')
                }}
              >
                History
              </Btn>
              <Btn variant="outline" onClick={() => begin()}>
                Fork v{rev.version}
              </Btn>
              <Btn variant="outline" onClick={() => show('Export')}>
                <Download />
                Export
              </Btn>
              <a
                className="lnk"
                href={
                  '#/projects?tab=Ideas&mode=idea&sourceReturn=' +
                  encodeURIComponent(location.hash) +
                  '&source=' +
                  d.id +
                  '&rev=' +
                  rev.version +
                  (r.anchor ? '&anchor=' + encodeURIComponent(r.anchor) : '')
                }
              >
                Capture idea
              </a>
            </div>
            {modal === 'History' && (
              <Review {...{ info, r, finish, edit }} item={review} close={() => show('')} />
            )}
            {!!proposals.length && (
              <div className="notice">
                <b>Proposals</b>
                {proposals.map((p) => (
                  <div className="between wrap" key={p.id}>
                    <span>
                      {p.label} · v{p.base}
                    </span>
                    <button
                      className="lnk"
                      onClick={() => {
                        compare(p)
                        show('History')
                      }}
                    >
                      Review proposal
                    </button>
                  </div>
                ))}
              </div>
            )}
            {!!pending.length && (
              <section className="notice">
                <b>Unpublished drafts</b>
                {pending.map((a) => (
                  <div className="between wrap" key={a.id}>
                    <small>
                      Base v{a.base} · {date(a.saved)}
                    </small>
                    <div className="actions">
                      <button className="lnk" onClick={() => edit(a)}>
                        Resume draft
                      </button>
                      <button
                        className="lnk"
                        onClick={() => {
                          compare(a)
                          show('History')
                        }}
                      >
                        Compare
                      </button>
                      <button
                        className="lnk"
                        onClick={async () => {
                          try {
                            await api('discard', { id: d.id, draft: a.id, base: a.base, seq: a.seq })
                            await refresh()
                          } catch (e) {
                            fail((e as Error).message)
                          }
                        }}
                      >
                        Discard
                      </button>
                    </div>
                  </div>
                ))}
              </section>
            )}
            {headings.length > 0 && (
              <details className="toc">
                <summary>On this page · {headings.length}</summary>
                {headings.map((h) => (
                  <a href={url({ ...r, anchor: h.attrs!.id })} key={h.attrs!.id}>
                    {h.content?.map((x) => x.text).join('') || 'Untitled section'}
                  </a>
                ))}
              </details>
            )}
            <EditorContent className="prose paper" editor={editor} />
            {modal === 'Export' && editor && (
              <Modal close={() => show('')} title="Export">
                <p>
                  Export v{rev.version} with private media references. Markdown uses inline HTML for
                  complex blocks. Styling may change and files require access to this library.
                </p>
                <div className="actions controls">
                  {[false, true].map((html) => (
                    <Btn key={String(html)} onClick={() => exportVersion(html)}>
                      {html ? 'HTML' : 'Markdown'}
                    </Btn>
                  ))}
                </div>
              </Modal>
            )}
          </>
        )}
      </article>
      <div className="rail" tabIndex={-1}>
        <button
          className="lnk show-rail"
          onClick={() => document.querySelector<HTMLElement>('.show-rail')?.focus()}
        >
          ↑ Back to document
        </button>
        {aside}
        {!draft && <Relations {...{ c, r, refresh }} links={info.links} />}
      </div>
    </div>
  )
}
function Writer({
  draft,
  c,
  d,
  finish,
}: {
  draft: Draft
  c: Catalog
  d: Doc
  finish: () => Promise<void>
}) {
  const [state, status] = useState(draft.seq ? 'Draft saved' : 'Ready'),
    [error, fail] = useState(''),
    [busy, wait] = useState(false),
    [modal, show] = useState('')
  const [conflict, stale] = useState(false)
  const draftId = useRef(draft.id)
  const [collision, collide] = useState(false)
  const seq = useRef(draft.seq),
    saved = useRef(draft.seq),
    timer = useRef<number>(0)
  const changes = useRef(draft.body),
    alive = useRef(true)
  const [_, render] = useState(0)
  const e = useEditor({
    extensions: extensions(true),
    content: draft.body,
    injectCSS: false,
    editorProps: { attributes: { 'aria-label': 'Document content', role: 'textbox' } },
    onSelectionUpdate() {
      render((i) => i + 1)
    },
    onUpdate({ editor }) {
      changes.current = identify(editor.getJSON())
      seq.current++
      status('Saving…')
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => void save(), 350)
    },
  })
  function ids() {
    return { id: d.id, draft: draftId.current, base: draft.base, seq: seq.current }
  }
  const inflight = useRef(new Map<number, Promise<boolean>>())
  function save(leaving = false): Promise<boolean> {
    if (seq.current === saved.current && saved.current) return Promise.resolve(true)
    if (!seq.current) seq.current++
    const n = seq.current
    if (inflight.current.has(n)) return inflight.current.get(n)!
    if (inflight.current.size)
      return Promise.all([...inflight.current.values()]).then(() => save(leaving))
    const payload = { ...ids(), schema: 1, body: changes.current, previous: saved.current }
    const task = api('save', payload, leaving && JSON.stringify(payload).length < 15500)
      .then((res) => {
        saved.current = Math.max(n, saved.current)
        if (n === seq.current && alive.current) {
          status('Draft saved')
          collide(false)
          fail('')
          stale(res.head !== draft.base)
        }
        return true
      })
      .catch((err) => {
        if (n === seq.current && alive.current) {
          status('Save failed')
          collide(err instanceof Failure && err.status === 409)
          fail(err.message)
        }
        return false
      })
      .finally(() => inflight.current.delete(n))
    inflight.current.set(n, task)
    return task
  }
  useEffect(() => {
    alive.current = true
    const flush = () => {
      clearTimeout(timer.current)
      if (seq.current !== saved.current) void save(true)
    }
    const leave = (ev: MouseEvent) => {
      const link = (ev.target as Element)?.closest?.('a')
      if (
        !link ||
        seq.current === saved.current ||
        link.target ||
        link.hasAttribute('download') ||
        link.origin !== location.origin
      )
        return
      ev.preventDefault()
      clearTimeout(timer.current)
      save().then((ok) => {
        if (ok && seq.current === saved.current) location.href = link.href
      })
    }
    document.addEventListener('click', leave, true)
    const warn = (ev: BeforeUnloadEvent) => {
      if (saved.current !== seq.current) {
        flush()
        ev.preventDefault()
        ev.returnValue = true
      }
    }
    window.addEventListener('pagehide', flush)
    window.addEventListener('beforeunload', warn)
    return () => {
      alive.current = false
      flush()
      document.removeEventListener('click', leave, true)
      window.removeEventListener('pagehide', flush)
      window.removeEventListener('beforeunload', warn)
    }
  }, [])
  async function submit(op: string, label = '') {
    wait(true)
    clearTimeout(timer.current)
    e?.setEditable(false, false)
    try {
      if (!(await save())) {
        show('')
        return
      }
      if (op) await api(op, { ...ids(), label })
      await finish()
    } catch (err) {
      show('')
      if (err instanceof Failure && err.status === 409 && err.message.startsWith('A newer version')) {
        fail('')
        stale(true)
      } else fail((err as Error).message)
    } finally {
      e?.setEditable(true, false)
      wait(false)
    }
  }
  if (!e) return <p>Opening editor…</p>
  return (
    <>
      <div className="actions controls">
        <Btn disabled={busy} onClick={() => show('Publish version')}>
          <Check />
          Publish
        </Btn>
        <Btn disabled={busy} variant="outline" onClick={() => show('Propose changes')}>
          Propose
        </Btn>
        <Btn disabled={busy} variant="outline" onClick={() => submit('')}>
          <Save />
          Save & close
        </Btn>
        <small role="status">{state}</small>
        {state === 'Save failed' && (
          <button className="lnk" onClick={() => save()}>
            Retry
          </button>
        )}
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
      {collision && (
        <button
          className="lnk"
          onClick={() => {
            draftId.current = crypto.randomUUID()
            saved.current = 0
            void save()
          }}
        >
          Save my edits separately
        </button>
      )}
      {conflict && (
        <div role="alert" className="notice">
          A newer version exists. Choose <b>Save &amp; close</b>, then <b>Compare</b> to review both
          copies.
        </div>
      )}
      <div className="paper writing">
        <Toolbar e={e} c={c} id={d.id} fail={fail} />
        <EditorContent className="prose" editor={e} />
      </div>
      <small>Private attachments · PNG, JPEG, PDF, MP3, WAV or Ogg up to 8 MiB each.</small>
      {modal && (
        <Modal title={modal} close={() => show('')}>
          <form
            onSubmit={(ev) => {
              ev.preventDefault()
              submit(
                modal === 'Propose changes' ? 'propose' : 'publish',
                String(new FormData(ev.currentTarget).get('label'))
              )
            }}
          >
            <label>
              Version name
              <input maxLength={120} name="label" placeholder={'Revision ' + (draft.base + 1)} />
            </label>
            <Btn disabled={busy}>
              {modal === 'Propose changes' ? 'Submit proposal' : 'Confirm publication'}
            </Btn>
          </form>
        </Modal>
      )}
    </>
  )
}
