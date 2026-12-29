import { useState } from 'react'
import { Button, Panel, type Save, type Data } from './shared'
import { date } from '../library/common'
const library = {
  history: 'Read older revisions',
  download: 'Download attached files',
  suggestions: 'Suggest ideas and additions',
  organize: 'Organize folders and document links',
  documents: 'Create documents, edit metadata and save drafts',
  commit: 'Commit document revisions without review',
  upload: 'Upload validated attachments',
}
const planning = {
  planning: 'Read planning and project history',
  ideas: 'Capture and edit ideas',
  plans: 'Structure and revise plans',
  projects: 'Create projects and edit briefs',
  roadmaps: 'Submit roadmap and spec revisions',
  progress: 'Record progress and evidence',
}
const newsletters = {
  news: 'Read newsletter history',
  research: 'Read research and, with suggestions, propose conclusions',
  watch: 'Manage Watchlist',
  news_file: 'File newsletter references',
}
const all = { ...library, ...planning, ...newsletters, archive: 'Request recoverable archive' }
export const describe = (caps: string[]) => caps.map((k) => all[k as keyof typeof all]).join(' · ')
export function Permissions({
  whole,
  values,
  change,
}: {
  whole: boolean
  values: string[]
  change: (v: string[]) => void
}) {
  const presets: Record<string, string[]> = {
    Reader: [],
    Reviewer: ['suggestions'],
    'Library editor': Object.keys(library).filter((k) => k !== 'commit'),
  }
  if (whole) presets['Workspace operator'] = [...Object.keys(library), ...Object.keys(planning)]
  const role =
    Object.keys(presets).find(
      (k) => values.length === presets[k].length && values.every((x) => presets[k].includes(x))
    ) ?? 'Custom'
  const toggle = (k: string, on: boolean) => {
    const set = new Set(values)
    if (on) {
      set.add(k)
      if (k === 'research') {
        set.add('history')
        set.add('news')
      }
      if (k === 'upload' || k === 'commit') set.add('documents')
      if (k === 'watch' || k === 'news_file') set.add('news')
      if (k === 'news_file') {
        set.add('organize')
        set.add('documents')
      }
      if (k in planning) set.add('planning')
    } else {
      set.delete(k)
      if (k === 'news' || k === 'history') set.delete('research')
      if (k === 'news') {
        set.delete('watch')
        set.delete('news_file')
      }
      if (k === 'organize' || k === 'documents') set.delete('news_file')
      if (k === 'documents') {
        set.delete('upload')
        set.delete('commit')
      }
      if (k === 'planning') for (const name of Object.keys(planning)) set.delete(name)
    }
    change([...set])
  }
  const checks = (group: Record<string, string>) =>
    Object.entries(group).map(([k, title]) => (
      <label className="aChoice" key={k}>
        <input
          type="checkbox"
          checked={values.includes(k)}
          onChange={(e) => toggle(k, e.target.checked)}
        />
        {title}
      </label>
    ))
  return (
    <div className="aStack">
      <label className="aLabel">
        Role
        <select value={role} onChange={(e) => change(presets[e.target.value])}>
          {Object.keys(presets).map((k) => (
            <option key={k}>{k}</option>
          ))}
          <option disabled>Custom</option>
        </select>
      </label>
      <small>
        All roles can browse, read and cite. {values.length ? describe(values) : 'Read only.'}
      </small>
      <details>
        <summary>Customize permissions</summary>
        {checks(library)}
        {whole && (
          <>
            <small className="eyeline">Planning</small>
            {checks(planning)}
            <small className="eyeline">Newsletters</small>
            {checks(newsletters)}
            <small>
              History includes unfiled and excluded releases, manual references, coverage and private
              Watchlist reasons. Filing can also prepare research context and, with idea access, capture
              sourced ideas.
            </small>
          </>
        )}
      </details>
      {checks({ archive: all.archive })}
      <small>
        Shared edits affect every placement. They require access to all placements or the document
        itself. Roadmap publication, acceptance and archive require you.
      </small>
    </div>
  )
}
export function NewsAccess({
  client,
  busy,
  save,
}: {
  client: Data['clients'][number]
  busy: boolean
  save: Save
}) {
  const [pending, confirm] = useState('')
  const has = (k: string) => client.capabilities.includes(k)
  return (
    <div className="aStack">
      <small className="eyeline">Newsletters</small>
      {Object.entries(newsletters).map(([key, name]) => {
        if (key !== 'news' && !has('news')) return null
        const label = (has(key) ? 'Remove · ' : 'Allow · ') + name
        const disabled =
          key === 'research'
            ? !has('history')
            : key === 'news_file' && (!has('documents') || !has('organize'))
        return (
          <div key={key}>
            <p>
              {key === 'research'
                ? 'Requires revision history. Includes private research and proposal history. Only you can approve a report.'
                : key === 'news'
                  ? 'Includes unfiled and excluded releases, manual links, coverage, Watchlist and its private reasons. Removing history also disables marking and filing.'
                  : key === 'watch'
                    ? 'Mark and unmark important stories and edit their reasons. Saved stays separate.'
                    : disabled
                      ? 'Requires document and organization access.'
                      : 'File references, prepare research context and capture ideas with idea access. Direct revision access also allows cited story analysis.'}
            </p>
            {pending === key ? (
              <div className="bar">
                <Button
                  disabled={busy}
                  size="sm"
                  onClick={() =>
                    save('news-access', { id: client.id, capability: key, enabled: !has(key) }, () =>
                      confirm('')
                    )
                  }
                >
                  Confirm · {label}
                </Button>
                <Button variant="outline" size="sm" onClick={() => confirm('')}>
                  Cancel
                </Button>
              </div>
            ) : (
              <Button
                variant="outline"
                size="sm"
                disabled={busy || disabled}
                onClick={() => confirm(key)}
              >
                {label}
              </Button>
            )}
          </div>
        )
      })}
    </div>
  )
}
export function Archives({ data, busy, save }: { data: Data; busy: boolean; save: Save }) {
  const [confirm, ask] = useState('')
  if (!data.archives.length) return null
  return (
    <Panel title="Archive requests">
      <p>
        Archiving hides the shared record everywhere. The content and its history remain recoverable.
      </p>
      {data.archives.map((a) => {
        const client = data.clients.find((c) => c.id === a.client)
        const decide = (action: string) => save('archive-decision', { id: a.id, action }, () => ask(''))
        return (
          <article key={a.id} className="line">
            <small>
              {client?.label} · {date(a.created)} · {a.state}
            </small>
            <h3>{a.title}</h3>
            <small>
              {a.kind} · {a.target}
            </small>
            <p>{a.reason}</p>
            {a.state === 'pending' && (
              <div className="bar">
                <Button variant="outline" size="sm" disabled={busy} onClick={() => decide('reject')}>
                  Decline archive
                </Button>
                {client?.revoked ? (
                  <small>Client revoked</small>
                ) : confirm === a.id ? (
                  <Button disabled={busy} onClick={() => decide('approve')}>
                    Confirm archive
                  </Button>
                ) : (
                  <Button disabled={busy} onClick={() => ask(a.id)}>
                    Review archive
                  </Button>
                )}
              </div>
            )}
            {a.state === 'approved' && (
              <Button variant="outline" disabled={busy} onClick={() => decide('restore')}>
                Restore from archive
              </Button>
            )}
          </article>
        )
      })}
    </Panel>
  )
}
