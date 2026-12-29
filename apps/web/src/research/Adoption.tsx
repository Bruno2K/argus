import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Button } from '../components/ui/button'
import { workspaceRequest } from '../library/common'
type Page = {
  path: string
  origin: string
  title: string
  modified: string
  target: string
  links: string[]
  media: string[]
  broken: string[]
  external: string[]
  unsupported: string[]
  duplicates: string[]
}
type Preview = {
  batch: string
  format: string
  pages: Page[]
  blocked: boolean
  rehearsal: boolean
  excluded: string[]
}
type Inventory = {
  collections: {
    name: string
    id: string
    documents: number
    media: number
    first: string
    last: string
  }[]
  batches: { batch: string; action: string }[]
  rehearsal: boolean
}
const encode = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).split(',')[1])
    reader.onerror = () => reject(Error('File could not be read'))
    reader.readAsDataURL(file)
  })
async function sampleOf(files: File[], format: string) {
  if (!files.length || files.length > 100 || files.reduce((n, f) => n + f.size, 0) > 7000000)
    throw Error('Choose 1–100 files up to 7 MB total.')
  return {
    format,
    files: await Promise.all(
      files.map(async (f) => {
        const path = f.webkitRelativePath || f.name
        return {
          path,
          modified: new Date(f.lastModified).toISOString(),
          ...(/\.md$/i.test(path)
            ? { text: await f.text() }
            : /\.(png|jpe?g|pdf|mp3|wav|ogg)$/i.test(path)
              ? { data: await encode(f) }
              : {}),
        }
      })
    ),
  }
}
export default function Adoption() {
  const inventory = useQuery({
    queryKey: ['research', 'inventory'],
    queryFn: () => workspaceRequest<Inventory>('research/inventory', {}),
  })
  const [view, set] = useState<{ sample: object; preview: Preview }>(),
    [message, show] = useState(''),
    [busy, wait] = useState(false)
  const p = view?.preview
  async function run(fn: () => Promise<void>) {
    wait(true)
    show('')
    try {
      await fn()
    } catch (e) {
      show((e as Error).message)
    } finally {
      wait(false)
    }
  }
  return (
    <fieldset disabled={busy}>
      <h1>Import preview</h1>
      <p>
        Choose only an approved local sample. Unzip Notion’s Markdown export first. Preview reads
        selected files locally and leaves the library unchanged. No external links are fetched.
      </p>
      <form
        onChange={() => {
          set(undefined)
          show('')
        }}
        onSubmit={(e) => {
          e.preventDefault()
          const form = new FormData(e.currentTarget)
          void run(async () => {
            const sample = await sampleOf(form.getAll('files') as File[], String(form.get('format')))
            set({ sample, preview: await workspaceRequest<Preview>('research/preview', sample) })
          })
        }}
      >
        <div className="pair">
          <label>
            Format
            <select name="format">
              <option>Markdown</option>
              <option>Notion</option>
            </select>
          </label>
          <label>
            Sample folder
            <input name="files" type="file" multiple required {...{ webkitdirectory: '' }} />
          </label>
        </div>
        <Button>Preview folder</Button>
      </form>
      {message && <p role="status">{message}</p>}
      {p && (
        <section>
          <h2>
            {p.format} · {p.pages.length} pages
          </h2>
          <p>
            {p.blocked ? 'Resolve differences before import.' : 'No detected conflicts.'}{' '}
            {p.rehearsal ? 'Isolated rehearsal' : 'Preview only on this installation.'}
          </p>
          {p.excluded.length > 0 && <p>Excluded files · {p.excluded.join(', ')}</p>}
          {p.pages.map((x) => (
            <div className="record" key={x.path}>
              <strong>{x.title}</strong>
              <small>
                {x.origin} · {x.modified}
              </small>
              <p>
                {x.path} → {x.target}
              </p>
              {Object.entries({
                'Page links': x.links,
                'External links': x.external,
                Media: x.media,
                'Broken links': x.broken,
                Unsupported: x.unsupported,
                'Duplicate candidates': x.duplicates,
              }).map(([name, items]) =>
                items.length ? (
                  <p key={name}>
                    {name} · {items.join(', ')}
                  </p>
                ) : null
              )}
            </div>
          ))}
          {p.rehearsal && !p.blocked && (
            <Button
              onClick={() =>
                run(async () => {
                  await workspaceRequest('research/import', { sample: view?.sample, batch: p.batch })
                  show('Rehearsal batch recorded.')
                  await inventory.refetch()
                })
              }
            >
              Import sample
            </Button>
          )}
        </section>
      )}
      {inventory.error && <p role="alert">{inventory.error.message}</p>}
      {inventory.data?.rehearsal &&
        inventory.data.batches
          .filter(
            (x) =>
              x.action === 'import' &&
              !inventory.data?.batches.some((y) => y.batch === x.batch && y.action === 'undo')
          )
          .map((x) => (
            <Button
              key={x.batch}
              variant="outline"
              onClick={() =>
                run(async () => {
                  const result = await workspaceRequest<{
                    archived: string[]
                    conflicts: { path: string; reason: string }[]
                  }>('research/undo', { batch: x.batch })
                  show(
                    'Archived ' +
                      result.archived.length +
                      '. Preserved for review · ' +
                      result.conflicts.map((c) => c.path + ' — ' + c.reason).join(', ')
                  )
                  await inventory.refetch()
                })
              }
            >
              Undo sample {x.batch.slice(0, 8)}
            </Button>
          ))}
      <section>
        <h2>Collection inventory</h2>
        <p>
          Active documents and files. Shared records can appear in several collections. No cutover
          authorized.
        </p>
        {inventory.data?.collections.map((x) => (
          <div className="record" key={x.id}>
            <strong>{x.name}</strong>
            <small>
              {x.documents} documents · {x.media} files{' '}
              {x.first && '· ' + x.first.slice(0, 10) + ' – ' + x.last.slice(0, 10)}
            </small>
          </div>
        ))}
      </section>
    </fieldset>
  )
}
