import { SourceThumbnail } from './Thumbnail'
import { pictureFeed } from '../../../api/src/news/model'
import { Setup } from './Setup'
import { useState } from 'react'
import {
  auto,
  Button,
  defaults,
  Field,
  Pick,
  post,
  Sheet,
  useNews,
  type Entry,
  type Form,
  type Policy,
  type Release,
  type Source,
} from './shared'

function SourceEditor({ src }: { src?: Source }) {
  const { busy, save, open } = useNews()
  const [c, set] = useState<Policy>(src?.config ?? { ...defaults, kind: 'Feed', mode: 'ALL' })
  const [checking, wait] = useState(false)
  const [sample, show] = useState<{
    message: string
    rows: (Release & { reason: string; matched: boolean })[]
  }>()
  function change(values: Partial<Policy>) {
    set({
      ...c,
      ...values,
      ...(values.access === false || values.kind || values.endpoint
        ? { thumbnails: false, pagePreviews: false, previewImageOrigin: '', rapid: false }
        : {}),
    })
    show(undefined)
  }
  const text = (
    k: 'name' | 'home' | 'topic' | 'scope' | 'zone' | 'endpoint' | 'terms' | 'include' | 'exclude' | 'previewImageOrigin',
    label: string,
    placeholder?: string
  ) => <Field label={label} value={c[k] || ''} set={(v) => change({ [k]: v })} placeholder={placeholder} />
  const toggle = (k: 'rapid' | 'access' | 'thumbnails' | 'playlist' | 'excerpt' | 'pagePreviews', label: string) => (
    <label className="newsCheck">
      <input
        type="checkbox"
        checked={!!c[k]}
        onChange={(e) =>
          change({
            [k]: e.target.checked,
            ...(k === 'playlist' ? { cap: e.target.checked ? 2 : 0 } : {}),
          })
        }
      />
      {label}
    </label>
  )
  async function preview() {
    wait(true)
    show(undefined)
    try {
      show(await post('preview', { config: c }))
    } catch (e) {
      show({ message: (e as Error).message, rows: [] })
    } finally {
      wait(false)
    }
  }
  return (
    <Sheet title={src ? 'Edit source' : 'Add source'} footer={
        <div className="actions">
          <Button variant="outline" disabled={checking || busy} onClick={() => open()}>Cancel</Button>
          {auto(c) && (
            <Button variant="outline" disabled={checking || busy} onClick={preview}>
              {checking ? 'Checking…' : 'Preview feed'}
            </Button>
          )}
          <Button
            disabled={checking || busy}
            onClick={() =>
              save(
                'source',
                { id: src?.id, version: src?.version, config: c },
                auto(c) ? 'Policy saved. Validation is queued.' : 'Source saved.'
              )
            }
          >
            Save source
          </Button>
        </div>
      }>
      <p>
        Policy v{(src?.version ?? 0) + 1} · Changes apply to future checks. Previous editions stay
        available.
      </p>
      <fieldset disabled={checking || busy} className="flow">
        {src && <Setup src={src} change={change} />}
        <div className="pair">
          {text('name', 'Source name')}
          {src?.config.endpoint && src.status !== 'Setup needed' ? (
            <p>Adapter · {c.kind}</p>
          ) : (
            <Pick
              label="Adapter"
              options={['Feed', 'Podcast', 'YouTube', 'Manual', 'Candidate', 'Research', 'Email', 'X']}
              value={c.kind}
              set={(kind) =>
                change({
                  kind: kind as Policy['kind'],
                  access: false,
                  excerpt: false,
                  endpoint: '',
                  playlist: false,
                  cap: 0,
                  mode: kind === 'YouTube' ? 'ALL' : c.mode,
                })
              }
            />
          )}
          {text('home', 'Publisher URL', 'https://…')}
          {text('scope', 'Channel or section')}
          {text('topic', 'Newsletters topic')}
          {text('zone', 'Filing time zone')}
        </div>
        <h3 className="newsFormSection">Collection and access</h3>
        {auto(c) ? (
          <>
            {text(
              'endpoint',
              c.kind === 'YouTube' ? 'YouTube channel feed' : 'RSS or Atom URL',
              c.kind === 'YouTube'
                ? 'https://www.youtube.com/feeds/videos.xml?channel_id=UC…'
                : 'https://…'
            )}
            <div className="pair">
              {text('terms', 'Publisher terms or feed guidance URL')}
              <Field
                type="number"
                label="Check every 5–1440 minutes"
                value={String(c.minutes)}
                set={(v) => change({ minutes: Number(v) })}
              />
            </div>
            {c.minutes < 30 &&
              toggle('rapid', 'The publisher explicitly permits this shorter interval.')}
            {c.kind === 'Feed' &&
              c.access &&
              c.endpoint === pictureFeed &&
              toggle(
                'thumbnails',
                'Show credited RSS thumbnails for personal reading only. Applies to future checks.'
              )}
            {toggle('access', 'I have permission to fetch public metadata at no charge.')}
            {c.kind === 'Feed' && c.access && (
              <fieldset className="publisherPreviewSettings">
                <legend>Publisher link previews</legend>
                {toggle('pagePreviews', 'The publisher allows Argus to read article preview images.')}
                {c.pagePreviews && <>
                  <p>Uses the Publisher URL above. Add the image host only if the publisher serves previews from a separate domain.</p>
                  {text('previewImageOrigin', 'Image host (optional)', 'https://images.publisher.com')}
                </>}
              </fieldset>
            )}
            {toggle(
              'excerpt',
              'Terms allow saving short publisher descriptions (320 characters maximum).'
            )}
            {c.kind === 'YouTube' && (
              <>
                {toggle(
                  'playlist',
                  'Allow manual uploads reconciliation with my separate local API key.'
                )}
                {c.playlist && (
                  <Field
                    label="Quota units per manual batch (2–5)"
                    type="number"
                    value={String(c.cap)}
                    set={(v) => change({ cap: Number(v) })}
                  />
                )}
              </>
            )}
          </>
        ) : (
          <p className="call">
            Manual links only. No email access, paid calls, scraping or preprint processing. Spending
            limit $0.
          </p>
        )}
        <div className="pair">
          <Pick
            label="Selection"
            value={c.mode}
            options={['ALL', 'MATCH']}
            set={(v) => change({ mode: v as Policy['mode'] })}
          />
          {text('include', 'Include any', 'software, category=AI, language:pt')}
        </div>
        {text('exclude', 'Always exclude', 'sponsored, title~webinar')}
        <small>
          Separate phrases with commas. Match whole words, ignoring case and accents. For title,
          category, tags, section, author, language or description use = for exact, : for words and ~ for
          contains. MATCH with no includes selects nothing.
        </small>
      </fieldset>
      {sample && (
        <div role="status">
          <b>{sample.message}</b>
          <div className="newsSample">
            {sample.rows.map((r, i) => (
              <div className="line" key={i}>
                <SourceThumbnail publisher={c.name} />
                <p>{r.title || 'Untitled'}</p>
                <small>
                  {r.matched ? 'Include' : 'Skip'} · {r.reason} · {r.published || 'Undated'}
                </small>
              </div>
            ))}
          </div>
        </div>
      )}
    </Sheet>
  )
}
function Manual({ src, entry }: { src?: Source; entry?: Entry }) {
  const { d, save, busy } = useNews()
  const [id, pick] = useState(src?.id || entry?.source || '')
  const [value, set] = useState(() => ({
    url: entry?.data.url || '',
    title: entry?.data.title || '',
    published: entry?.data.published || '',
    author: entry?.data.author || '',
    category: entry?.data.category || '',
    tags: entry?.data.tags || '',
    language: entry?.data.language || '',
    description: entry?.data.description || '',
  }))
  return (
    <Sheet title={entry ? 'Revise reference' : 'Add reference'} cancelable footer={
      <Button
        disabled={!id || busy || !value.url}
        onClick={() =>
          save(
            'capture',
            { source: id, observation: entry?.id, data: value },
            'Reference recorded. See All releases for the selection decision.'
          )
        }
      >
        Record reference
      </Button>
    }>
      <p>Owner-supplied metadata only. No page is fetched. Keep notes brief and omit secrets.</p>
      {!entry && (
        <Pick
          label="Source"
          value={id}
          set={pick}
          placeholder="Select a source"
          options={d.sources
            .filter((s) => !['Paused', 'Removed'].includes(s.status))
            .map((s) => [s.id, s.config.name])}
        />
      )}
      <div className="pair">
        {(Object.keys(value) as (keyof typeof value)[]).map((k) => (
          <Field
            key={k}
            label={
              k === 'url'
                ? 'Public HTTPS URL'
                : k === 'published'
                  ? 'Publication date with time zone'
                  : k[0].toUpperCase() + k.slice(1)
            }
            placeholder={k === 'published' ? '2026-12-26T09:00:00-03:00' : undefined}
            value={value[k]}
            set={(v) => set({ ...value, [k]: v })}
          />
        ))}
      </div>
    </Sheet>
  )
}
export function Editor({ form: f }: { form: Exclude<Form, { type: 'story' | 'combine' }> }) {
  const { d, save, busy } = useNews()
  const [note, set] = useState(f.type === 'zone' ? d.settings.zone : '')
  if (f.type === 'source') return <SourceEditor src={f.src} />
  if (f.type === 'capture') return <Manual src={f.src} entry={f.entry} />
  if (f.type === 'idea')
    return (
      <Sheet title="Capture idea" cancelable footer={
      <Button
          disabled={!note.trim() || busy}
          onClick={() =>
            save('act', { id: f.entry!.id, action: 'idea', note }, 'Idea captured with its source.')
          }
        >
          Save idea
        </Button>
    }>
        <p>{f.entry!.data.title}</p>
        <Field label="Why this matters" long value={note} set={set} />
        <small>Creates one linked library reference and pins its original revision.</small>
    </Sheet>
    )
  if (f.type === 'zone')
    return (
      <Sheet title="Edition calendar">
        <Field label="IANA time zone" value={note} set={set} />
        <p>The daily edition covers the previous local date. Earlier issues keep their original zone.</p>
        <Button disabled={busy} onClick={() => save('zone', { zone: note }, 'Calendar saved.')}>
          Save time zone
        </Button>
      </Sheet>
    )
  const remove = f.type === 'remove'
  return (
    <Sheet title={remove ? 'Remove source?' : 'Reconcile YouTube uploads?'}>
      <h3>{f.src!.config.name}</h3>
      <p>
        {remove
          ? 'Stop future checks. Existing releases, editions and references stay in your library.'
          : 'This manual batch uses up to ' +
            f.src!.config.cap +
            ' quota units via your separately configured key. No purchases.'}
      </p>
      <Button
        disabled={busy}
        onClick={() =>
          remove
            ? save(
                'source',
                { id: f.src!.id, version: f.src!.version, action: 'remove' },
                'Source removed.'
              )
            : save('collect', { id: f.src!.id, mode: 'Playlist' }, 'Playlist check started.')
        }
      >
        {remove ? 'Confirm removal' : 'Use authorized quota'}
      </Button>
    </Sheet>
  )
}
