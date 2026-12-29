import { useState } from 'react'
import { BookOpen, FolderOpen, Link2, Settings2 } from 'lucide-react'
import { DocumentPicker, ThreadPicker } from '../library/Filing'
import { url } from '../library/common'
import { useP, Window, Button, type Project } from './shared'

export function Brief({ project, sources }: { project: Project; sources: Set<string> }) {
  const { d, busy, save, fail } = useP()
  const [edit, setEdit] = useState<string | null>(null)
  const folder = d.folders.find((f) => f.project === project.id)!
  const current = folder.threads.find((t) => t.docs.includes(edit || ''))
  const active = d.docs.find((doc) => doc.id === edit)
  const available = d.docs.filter((doc) => !project.docs.includes(doc.id))
  const pinned = available.filter((doc) => sources.has(doc.id))
  const close = () => {
    fail('')
    setEdit(null)
  }
  const change = (thread?: string, id = edit) =>
    save('brief', { project: project.id, id, from: current?.id, thread }, close)
  return (
    <>
      <div className="bar briefTools">
        <a className="link" href={url({ folder: folder.topic })}>
          <FolderOpen /> Project folder · {project.docs.length}
        </a>
        <Button variant="outline" size="sm" onClick={() => setEdit('')}>
          <Link2 /> Link document
        </Button>
      </div>
      {folder.threads.map((t) => {
        const docs = d.docs
          .filter((doc) => t.docs.includes(doc.id))
          .sort((a, b) => a.title.localeCompare(b.title, 'pt-BR', { numeric: true }))
        return (
          docs.length > 0 && (
            <details
              className="projectDocuments"
              key={t.id}
              open={project.docs.length <= 8 || undefined}
            >
              <summary>
                {t.name} <span className="pill">{docs.length}</span>
              </summary>
              {docs.map((doc) => (
                <div className="briefRow" key={doc.id}>
                  <a className="link" href={url({ doc: doc.id, folder: t.id })}>
                    <BookOpen /> {doc.title}
                  </a>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={'Manage link for ' + doc.title}
                    title="Move or unlink document"
                    onClick={() => setEdit(doc.id)}
                  >
                    <Settings2 />
                  </Button>
                </div>
              ))}
            </details>
          )
        )
      })}
      {pinned.length > 0 && (
        <details className="projectDocuments">
          <summary>
            Plan sources <span className="pill">{pinned.length}</span>
          </summary>
          {pinned.map((doc) => (
            <a className="link" key={doc.id} href={url({ doc: doc.id })}>
              <BookOpen /> {doc.title}
            </a>
          ))}
        </details>
      )}
      {edit !== null && (
        <Window title={edit ? 'Manage document link' : 'Link document'} onClose={close}>
          {edit && (!active || !current) ? (
            <p>This link is no longer available.</p>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                const data = new FormData(e.currentTarget)
                change(String(data.get('thread')), edit || String(data.get('id')))
              }}
            >
              {active ? <b>{active.title}</b> : <DocumentPicker docs={available} />}
              <ThreadPicker threads={folder.threads} current={current?.id} />
              <p>
                {active
                  ? 'Unlink removes this document from the project brief and folder. Other links and the original stay in your library.'
                  : 'The same document will appear in this brief and the selected project thread.'}
              </p>
              <div className="actions">
                <Button disabled={busy}>{active ? 'Save placement' : 'Link document'}</Button>
                {active && (
                  <Button variant="outline" type="button" disabled={busy} onClick={() => change()}>
                    Unlink from project
                  </Button>
                )}
              </div>
            </form>
          )}
        </Window>
      )}
    </>
  )
}
