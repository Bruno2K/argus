import { DocumentPicker, ThreadPicker } from './Filing'
import { Reader } from './Reader'
import { useState, type FormEvent, useEffect } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Plus,
  Folder,
  FolderOpen,
  ChevronRight,
  ArrowUp,
  ArrowDown,
  FileText,
  Inbox,
  PenLine,
  Star,
  NotebookPen,
  Layers,
  Archive,
  Bookmark,
  Search,
  SlidersHorizontal,
} from 'lucide-react'
import { Button as Btn } from '../components/ui/button'
import {
  api,
  date,
  Modal,
  path,
  tagList,
  trail,
  Threads,
  url,
  useRoute,
  route,
  type Catalog,
  type Doc,
  type NodeRow,
  type Route,
} from './common'
import './library.css'

export function Library({ workspace }: { workspace: string }) {
  const r = useRoute(),
    client = useQueryClient()
  const catalog = useQuery({
    queryKey: ['library', workspace],
    queryFn: () => api<Catalog>(),
    staleTime: 0,
  })
  const [modal, setModal] = useState(''),
    [error, fail] = useState(''),
    [busy, wait] = useState(false)
  const open = (mode = '') => {
    fail('')
    setModal(mode)
  }
  const refresh = () => client.invalidateQueries({ queryKey: ['library', workspace] })
  async function run(op: string, data: object, after?: (id: string) => void) {
    if (busy) return
    fail('')
    wait(true)
    try {
      const res = await api(op, data)
      await refresh()
      client.removeQueries({ queryKey: ['planning', workspace] })
      open()
      after?.(res.id)
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  if (catalog.error)
    return (
      <div className="empty">
        <p role="alert">{catalog.error.message}</p>
        <Btn onClick={() => catalog.refetch()}>Retry</Btn>
      </div>
    )
  if (!catalog.data) return <p role="status">Loading documents…</p>
  const c = catalog.data
  const chain = path(c, r.folder),
    n = chain.at(-1),
    d = c.docs.find((a) => a.id === r.doc)
  const folder = (id = '') => url({ folder: id })
  const inbox = r.folder === 'inbox',
    archive = r.folder === 'archive'
  const type = !n ? 'area' : n.kind === 'area' ? 'topic' : 'thread'
  const root = n?.system_key === 'Projects'
  const threads = n?.project
    ? c.nodes.filter((item) => item.kind === 'thread' && item.project === n.project)
    : []
  const filed = new Set(
    c.memberships.filter((m) => threads.some((t) => t.id === m.thread)).map((m) => m.document)
  )
  const back = { ...r, doc: '', rev: '', anchor: '', selected: r.doc }
  const noun = (k?: string) => (k === 'area' ? 'collection' : k)
  const edit = modal === 'Edit ' + noun(n?.kind)
  const files = d ? c.memberships.filter((m) => m.document === d.id) : []
  const warn = error && (
    <p role="alert" className="error">
      {error}
    </p>
  )
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>
    if (modal === 'Link document')
      return run('file', { id: data.id, thread: data.thread || n?.id, project: n?.project })
    if (modal === 'Capture note' || modal === 'New page')
      return run(
        'create',
        {
          ...data,
          kind: modal === 'Capture note' ? 'Note' : 'Page',
          tags: tagList(data.tags),
          thread: n?.kind === 'thread' ? n.id : data.thread,
        },
        (id) => route({ ...r, doc: id })
      )
    if (modal === 'Edit tags') return run('tag', { id: d?.id, tags: tagList(data.tags) })
    if (modal === 'Link to thread') return run('file', { id: d?.id, thread: data.thread })
    return run(
      edit ? 'change-node' : 'add-node',
      { kind: type, parent: n?.id, ...(edit ? { parent: n?.parent, id: n?.id } : {}), ...data },
      (id) => route({ folder: id })
    )
  }
  const sidebar = d && (
    <aside className="context">
      <div className="eyebrow">{d.kind} · Captured</div>
      <p>{date(d.captured)}</p>
      <div className="between">
        <b>Tags</b>
        <button onClick={() => open('Edit tags')}>Edit tags</button>
      </div>
      <div className="chips">
        {d.tags.map((t) => (
          <a key={t} href={url({ tag: t })}>
            #{t}
          </a>
        ))}
        {!d.tags.length && <small>No tags</small>}
      </div>
      <div className="between">
        <b>Filed in</b>
      </div>
      {!files.length && <p>Inbox · Unfiled</p>}
      {files.map((m) => (
        <div className="filing" key={m.thread}>
          <a href={folder(m.thread)}>{trail(c, m.thread)}</a>
          <div className="actions">
            {d.kind === 'Page' &&
              (m.featured ? (
                <small>★ Primary page</small>
              ) : (
                <button onClick={() => run('primary', { id: d.id, thread: m.thread })}>
                  Make primary
                </button>
              ))}
            {path(c, m.thread)[1]?.project ? (
              <button onClick={() => open('Unlink ' + m.thread)}>Unlink from project</button>
            ) : (
              <button onClick={() => run('unlink', { id: d.id, thread: m.thread })}>Unlink</button>
            )}
          </div>
        </div>
      ))}
      <Btn variant="outline" size="sm" onClick={() => open('Link to thread')}>
        <Plus />
        Link to thread
      </Btn>
      <div>
        <button onClick={() => open('Archive document')}>Archive document</button>
      </div>
    </aside>
  )
  const archiveButton = d && (
    <button onClick={() => run('archive', { id: d.id, archived: true }, () => route())}>
      Confirm archive
    </button>
  )
  const unavailable = (r.doc && !d) || (r.folder && !inbox && !archive && !n)
  if (unavailable)
    return (
      <div className="empty">
        <h2>Location unavailable</h2>
        <a className="lnk" href={folder()}>
          Return to Documents
        </a>
      </div>
    )
  const children = c.nodes.filter(
    (ch) => ch.parent === (n?.id ?? null) && ch.archived === archive && !inbox
  )
  const documentCount = (thread: string) => {
    const count = c.memberships.filter((m) => m.thread === thread).length
    return count + (count === 1 ? ' document' : ' documents')
  }
  const areas = c.nodes.filter((a) => a.kind === 'area' && !a.archived)
  return (
    <div className={d ? "lib libraryReader" : "lib libraryBrowser"}>
      {!modal && warn}
      {r.findBack?.startsWith('#/search?') && (
        <a className="back" href={r.findBack}>
          ← Back to search results
        </a>
      )}
      {d ? (
        <>
          <a className="back" href={url(back)}>
            ← Back to {n?.name || (inbox ? 'Inbox' : 'documents')}
          </a>
          <Reader {...{ d, c, r }} aside={sidebar} />
        </>
      ) : (
        <>
          <div className="between wrap">
            <h1>{n?.name ?? 'Documents'}</h1>
            <div className="actions">
              {root ? (
                <Btn asChild>
                  <a href="#/projects?mode=project">
                    <Plus />
                    New project
                  </a>
                </Btn>
              ) : (
                <>
                  {n?.project && (
                    <Btn variant="outline" onClick={() => open('Link document')}>
                      Link document
                    </Btn>
                  )}
                  <Btn variant="outline" onClick={() => open('Capture note')}>
                    <NotebookPen />
                    Capture note
                  </Btn>
                  <Btn onClick={() => open('New page')}>
                    <Plus />
                    New page
                  </Btn>
                </>
              )}
            </div>
          </div>
          <div className="shelf-tabs">
            {[
              ['', 'Library', Layers],
              ['inbox', 'Inbox', Inbox],
              ['archive', 'Archived', Archive],
            ].map(([id, name, Icon]: any) => (
              <a
                key={id}
                href={folder(id)}
                aria-current={(id === '' ? !archive && !inbox : r.folder === id) ? 'page' : undefined}
              >
                <Icon />
                {name}
              </a>
            ))}
          </div>
          {!!n && (
            <div className="trailbar">
              <a href={folder()}>Library</a>
              {chain.map((t) => (
                <span key={t.id}>
                  <ChevronRight />
                  <a href={folder(t.id)}>{t.name}</a>
                </span>
              ))}
            </div>
          )}
          <div className={!archive && !inbox ? 'libraryBrowse' : 'librarySingle'}>
          <div className="collectionPane">
          {!inbox && (
            <div className="between wrap sectionbar">
              <h2>{archive ? 'Archived collections' : n?.kind === 'thread' ? 'Thread details' : n?.kind === 'topic' ? 'Threads' : n ? 'Topics' : 'Collections'}</h2>
              <div className="actions">
                {n?.project && (
                  <a className="lnk" href={'#/projects?project=' + n.project}>
                    Open project →
                  </a>
                )}
                {n && !n.system_key && !n.project && (
                  <Btn variant="ghost" size="sm" onClick={() => open('Edit ' + noun(n.kind))}>
                    <PenLine />
                    Edit {noun(n.kind)}
                  </Btn>
                )}
                {n?.kind !== 'thread' && !archive && !root && !n?.project && (
                  <Btn variant="outline" size="sm" onClick={() => open('New ' + noun(type))}>
                    <Plus />
                    New {noun(type)}
                  </Btn>
                )}
              </div>
            </div>
          )}
          {n?.kind === 'thread' ? (
            <div className="primary">
              {chain[0]?.system_key === 'Research' && (
                <a className="lnk" href={'#/research?thread=' + n.id}>
                  Open thread reports →{' '}
                </a>
              )}
              {c.memberships.some((m) => m.thread === n.id && m.featured)
                ? '★ Primary page listed first'
                : 'No primary page yet. Create or link a page, then choose Make primary.'}
            </div>
          ) : (
            !inbox && (
              <div className="shelves">
                {children.map((t) => (
                  <div key={t.id} className="shelf">
                    <a href={folder(t.id)}>
                      {t.kind === 'thread' ? <Bookmark /> : t.system_key ? <FolderOpen /> : <Folder />}
                      <div>
                        <b>{t.name}</b>
                        <small>
                          {t.project
                            ? t.kind === 'topic'
                              ? 'Project · ' + t.project.slice(0, 8)
                              : documentCount(t.id)
                            : t.kind === 'thread'
                              ? t.day
                              : t.system_key
                                ? 'Built in'
                                : t.kind === 'area'
                                  ? 'Personal collection'
                                  : 'Topic'}
                        </small>
                      </div>
                    </a>
                    {t.kind === 'area' &&
                      (archive ? (
                        <button onClick={() => run('change-node', { id: t.id, archived: false })}>
                          Restore
                        </button>
                      ) : (
                        <div className="arrows">
                          {[-1, 1].map((i) => (
                            <button
                              key={i}
                              disabled={!areas[areas.indexOf(t) + i]}
                              aria-label={'Move ' + t.name + (i < 0 ? ' up' : ' down')}
                              onClick={() => run('change-node', { id: t.id, direction: i })}
                            >
                              {i < 0 ? <ArrowUp /> : <ArrowDown />}
                            </button>
                          ))}
                        </div>
                      ))}
                  </div>
                ))}
                {!children.length && (
                  <p>
                    {archive
                      ? 'No archived collections.'
                      : root
                        ? 'Create a project to see its documents here.'
                        : 'Add a ' + noun(type) + ' to start organizing this space.'}
                  </p>
                )}
              </div>
            )
          )}
          </div>
          <div className="documentPane">
          {archive && (
            <>
              <h2 className="sectionbar">Archived documents</h2>
              {c.archived.map((a) => (
                <div key={a.id} className="between filing">
                  <span>{a.title}</span>
                  <Btn variant="outline" onClick={() => run('archive', { id: a.id, archived: false })}>
                    Restore document
                  </Btn>
                </div>
              ))}
            </>
          )}
          {!archive && <Listing c={c} r={r} n={n} />}
          </div>
          </div>
        </>
      )}
      {modal.startsWith('Unlink ') ? (
        <Modal title="Unlink from project" close={() => open()}>
          <p>
            Remove this document from {trail(c, modal.slice(7))} and its project brief? Other links and
            the original stay in your library.
          </p>
          <div className="actions controls">
            <Btn disabled={busy} onClick={() => run('unlink', { id: d?.id, thread: modal.slice(7) })}>
              Confirm unlink
            </Btn>
            <Btn variant="outline" onClick={() => open()}>
              Cancel
            </Btn>
          </div>
          {warn}
        </Modal>
      ) : modal === 'Archive document' ? (
        <Modal title={modal} close={() => open()}>
          <p>This hides the document and its connections. You can restore it from Archived.</p>
          <div className="actions controls">
            {archiveButton}
            <Btn variant="outline" onClick={() => open()}>
              Cancel
            </Btn>
          </div>
        </Modal>
      ) : (
        modal && (
          <Modal title={modal} close={() => open()}>
            <form onSubmit={submit}>
              {modal === 'Link document' ? (
                <>
                  <DocumentPicker docs={c.docs.filter((doc) => !filed.has(doc.id))} />
                  {n?.kind === 'topic' && <ThreadPicker threads={threads} />}
                  <p>This also links the document to the project brief.</p>
                </>
              ) : modal === 'Link to thread' ? (
                <>
                  <p>Link this document without copying it.</p>
                  <Threads
                    catalog={c}
                    skip={files.flatMap((m) => {
                      const project = path(c, m.thread)[1]?.project
                      return project
                        ? c.nodes.filter((x) => x.project === project).map((x) => x.id)
                        : [m.thread]
                    })}
                  />
                  <small>
                    Project threads also link to the brief. To change a project thread, use the brief.
                  </small>
                </>
              ) : modal === 'New page' || modal === 'Capture note' || modal === 'Edit tags' ? (
                <>
                  {modal !== 'Edit tags' && (
                    <>
                      <label>
                        Title
                        <input name="title" required maxLength={180} />
                      </label>
                      <label>
                        {modal === 'New page' ? 'Opening paragraph' : 'Note'}
                        <textarea name="plain" maxLength={50000} rows={4} />
                      </label>
                    </>
                  )}
                  <label>
                    Tags · comma separated
                    <input name="tags" defaultValue={d?.tags.join(', ')} />
                  </label>
                  {modal !== 'Edit tags' && n?.project && n.kind === 'topic' && (
                    <ThreadPicker threads={threads} />
                  )}
                  {modal !== 'Edit tags' && (
                    <small>
                      {n?.project
                        ? 'Also linked to the project brief.'
                        : n?.kind === 'thread'
                          ? 'Filed in ' + n.name
                          : 'Saved to your inbox until filed in a thread.'}
                    </small>
                  )}
                </>
              ) : (
                <>
                  <label>
                    Name
                    <input required name="name" maxLength={120} defaultValue={edit ? n?.name : ''} />
                  </label>
                  {(edit ? n?.kind : type) === 'thread' && (
                    <label>
                      Thread date
                      <input
                        name="day"
                        type="date"
                        defaultValue={
                          edit
                            ? n?.day
                            : new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
                                .toISOString()
                                .slice(0, 10)
                        }
                      />
                    </label>
                  )}
                  {edit && n?.parent && (
                    <label>
                      Move to
                      <select name="parent" defaultValue={n.parent}>
                        {c.nodes
                          .filter(
                            (a) =>
                              a.kind === (n.kind === 'thread' ? 'topic' : 'area') &&
                              !a.project &&
                              a.system_key !== 'Projects' &&
                              !path(c, a.id)[0].archived
                          )
                          .map((a) => (
                            <option key={a.id} value={a.id}>
                              {trail(c, a.id)}
                            </option>
                          ))}
                      </select>
                    </label>
                  )}
                  {edit && n?.kind === 'area' && (
                    <Btn
                      type="button"
                      variant="outline"
                      onClick={() =>
                        run('change-node', { id: n.id, archived: !n.archived }, () => route())
                      }
                    >
                      {n.archived ? 'Restore collection' : 'Archive collection'}
                    </Btn>
                  )}
                </>
              )}
              {warn}
              <div className="actions">
                <Btn disabled={busy}>
                  {edit || modal === 'Edit tags'
                    ? 'Save changes'
                    : modal === 'Link to thread' || modal === 'Link document'
                      ? 'Link document'
                      : 'Create'}
                </Btn>
                <Btn variant="ghost" type="button" onClick={() => open()}>
                  Cancel
                </Btn>
              </div>
            </form>
          </Modal>
        )
      )}
    </div>
  )
}

function Listing({ c, r, n }: { c: Catalog; r: Route; n?: NodeRow }) {
  const params = new URLSearchParams(r)
  params.delete('selected')
  params.delete('page')
  const search = useQuery({
    queryKey: ['library', 'search', params.toString()],
    queryFn: () =>
      api<{ id: string; heading: string; excerpt: string; anchor: string }[]>('search?' + params),
    enabled: !!r.q,
    staleTime: 0,
    retry: false,
  })
  const hits = new Map(search.data?.map((m) => [m.id, m]))
  const results = c.docs.filter((d) => {
    const links = c.memberships.filter((m) => m.document === d.id)
    return (
      (!n || links.some((m) => path(c, m.thread).some((x) => x.id === n.id))) &&
      (r.folder !== 'inbox' || !links.length) &&
      (!r.q || hits.has(d.id)) &&
      (!r.tag || d.tags.includes(r.tag)) &&
      (!r.kind || r.kind === d.kind) &&
      (!r.from ||
        new Date(d.captured).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }) >= r.from) &&
      (!r.to ||
        new Date(d.captured).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }) <= r.to)
    )
  })
  const primary = (d: Doc) =>
    c.memberships.some((m) => m.thread === n?.id && m.document === d.id && m.featured)
  results.sort((a, b) => Number(primary(b)) - Number(primary(a)))
  const page = Math.min(
    Math.max(Math.floor(Number(r.page)) || 1, 1),
    Math.max(1, Math.ceil(results.length / 12))
  )
  useEffect(() => {
    if (r.selected) document.getElementById('entry-' + r.selected)?.focus()
    else document.getElementById('document-results')?.scrollTo({ top: 0 })
  }, [r.selected, results.length, r.q, r.page, r.kind, r.tag, r.from, r.to])
  return (
    <section id="document-list" aria-labelledby="document-list-heading">
      <div className="between sectionbar">
        <h2 id="document-list-heading">
          {r.folder === 'inbox'
            ? 'Inbox'
            : n
              ? 'In this ' + (n.kind === 'area' ? 'collection' : n.kind)
              : 'All documents'}
        </h2>
        <small>{!search.isFetching && !search.error && results.length + ' items'}</small>
      </div>
      <form
        key={JSON.stringify(r)}
        className="filters"
        onSubmit={(e) => {
          e.preventDefault()
          route({ folder: r.folder, ...(Object.fromEntries(new FormData(e.currentTarget)) as Route) })
        }}
      >
        <div className="inputwrap">
          <Search />
          <input
            name="q"
            aria-label="Search library"
            defaultValue={r.q}
            placeholder="Search documents…"
          />
        </div>
        <select name="kind" aria-label="Type" defaultValue={r.kind}>
          <option value="">All types</option>
          <option>Page</option>
          <option>Note</option>
        </select>
        <select name="tag" aria-label="Tag" defaultValue={r.tag}>
          <option value="">All tags</option>
          {[...new Set(c.docs.flatMap((d) => d.tags))].sort().map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
        <details className="dates" open={!!(r.from || r.to)}>
          <summary>Captured</summary>
          <label>
            From
            <input type="date" name="from" defaultValue={r.from} />
          </label>
          <label>
            Through
            <input type="date" name="to" defaultValue={r.to} />
          </label>
        </details>
        <Btn variant="outline">
          <SlidersHorizontal />
          Apply
        </Btn>
        {(r.q || r.kind || r.tag || r.from || r.to) && (
          <a className="lnk" href={url({ folder: r.folder })}>
            Clear
          </a>
        )}
      </form>
      {search.error && <p role="alert">{search.error.message}</p>}
      <div className="entries" id="document-results" role="region" aria-labelledby="document-list-heading" tabIndex={0}>
        {results.slice((page - 1) * 12, page * 12).map((d) => (
          <a
            id={'entry-' + d.id}
            key={d.id}
            onClick={(event) => {
              if (!event.metaKey && !event.ctrlKey && !event.shiftKey)
                history.replaceState(null, '', url({ ...r, selected: d.id }))
            }}
            href={url({ ...r, doc: d.id, anchor: hits.get(d.id)?.anchor || '' })}
            className={r.selected === d.id ? 'selected' : ''}
          >
            <span className="glyph">
              {primary(d) ? <Star /> : d.kind === 'Page' ? <FileText /> : <NotebookPen />}
            </span>
            <div>
              <b>{d.title}</b>
              <small>
                {d.kind} · {date(d.captured)}
              </small>
              {hits.has(d.id) && (
                <p className="excerpt">
                  <strong>{hits.get(d.id)?.heading}</strong> ·{' '}
                  {hits
                    .get(d.id)
                    ?.excerpt.split(/[⟦⟧]/)
                    .map((part, index) => (index % 2 ? <mark key={index}>{part}</mark> : part))}
                </p>
              )}
            </div>
            <div className="chips">
              {d.tags.map((t) => (
                <span key={t}>#{t}</span>
              ))}
            </div>
            <ChevronRight />
          </a>
        ))}
        {search.isFetching ? (
          <p className="blank" role="status">
            Searching…
          </p>
        ) : (
          !search.error &&
          !results.length && (
            <div className="blank" role="status">
              <FileText />
              <p>
                {r.q || r.tag || r.kind
                  ? 'No matches. Adjust the filters.'
                  : r.folder === 'inbox'
                    ? 'No unfiled documents.'
                    : n?.system_key === 'Projects'
                      ? 'Project documents will appear here.'
                      : 'Create a page or capture a note to get started.'}
              </p>
            </div>
          )
        )}
      </div>
      {results.length > 12 && (
        <nav className="between documentPager" aria-label="Documents pages">
          <Btn
            variant="outline"
            disabled={page === 1}
            onClick={() => route({ ...r, page: String(page - 1) })}
          >
            Previous
          </Btn>
          <small>
            Page {page} of {Math.ceil(results.length / 12)}
          </small>
          <Btn
            variant="outline"
            disabled={page * 12 >= results.length}
            onClick={() => route({ ...r, page: String(page + 1) })}
          >
            Next
          </Btn>
        </nav>
      )}
    </section>
  )
}
