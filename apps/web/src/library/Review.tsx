import { ResourceSelect, documentOptions } from '../components/ui/resource-picker'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { diffLines } from 'diff'
import { api, Modal, url, date, type Route, type Catalog } from './common'
import { Button as Btn } from '../components/ui/button'
import type { Detail, Draft } from './Reader'
import type { Body } from './interchange'
import { ReadBody } from './Reader'
function describe(node: Body): string {
  if (node.type === 'heading')
    return 'Heading ' + node.attrs?.level + ' · ' + (node.content ?? []).map(describe).join('')
  const attributes = Object.entries(node.attrs || {})
    .filter(([k, v]) => k !== 'id' && v !== null)
    .map(([k, v]) => k + '=' + v)
    .join(' ')
  const marks = node.marks?.map((m) => m.type + (m.attrs?.href ? ' ' + m.attrs.href : '')).join(', ')
  return (
    (marks ? '[' + marks + '] ' : '') +
    (node.text ??
      '[' +
        node.type +
        (attributes ? ' ' + attributes : '') +
        '] ' +
        (node.content ?? []).map(describe).join(''))
  )
}
function changes(a: Body, b: Body) {
  const lines = (x: Body) => x.content!.map(describe).join('\n')
  return (
    <div className="compare">
      {diffLines(lines(a), lines(b), { maxEditLength: 2000 })?.map((part, i) => {
        if (!part.added && !part.removed) return null
        return (
          <div key={i} className={part.added ? 'insert' : 'remove'}>
            {part.added ? '＋ ' : '− '}
            {part.value}
          </div>
        )
      }) ?? <p>Large change. Inspect both copies below.</p>}
      {lines(a) === lines(b) && <p>No text or formatting changes.</p>}
    </div>
  )
}
function useVersion(id: string, v: number) {
  return useQuery({
    queryKey: ['reading', id, String(v)],
    queryFn: () => api<Detail>('doc/' + id + '?rev=' + v),
    staleTime: 0,
    retry: false,
  })
}
export function Review({
  info,
  r,
  item,
  close,
  finish,
  edit,
}: {
  info: Detail
  r: Route
  item?: Draft
  close: () => void
  finish: () => Promise<void>
  edit: (a: Draft) => void
}) {
  const { history, head, rev } = info
  const [a, left] = useState(item ? head : Math.max(1, rev.version - 1)),
    [b, right] = useState(rev.version)
  const old = useVersion(r.doc, a),
    next = useVersion(r.doc, b)
  const before = old.data?.rev.body,
    after = item?.body ?? next.data?.rev.body
  const [error, fail] = useState(''),
    [busy, set] = useState(false),
    [restore, confirm] = useState(false)
  const stale = item && item.base !== head,
    proposal = item?.state === 'proposed'
  const ready = before && after && !old.isFetching && !next.isFetching
  async function run(op: string) {
    set(true)
    try {
      const res = await api(op, {
        id: r.doc,
        draft: item?.id,
        seq: item?.seq,
        base: item?.base ?? head,
        reviewed: head,
        version: b,
      })
      if (op === 'rebase') {
        close()
        edit(res)
      } else await finish()
    } catch (err) {
      fail((err as Error).message)
    } finally {
      set(false)
    }
  }
  const choose = (v: number, set: (n: number) => void, name: string) => (
    <label>
      {name}
      <select
        value={v}
        onChange={(e) => {
          confirm(false)
          set(+e.target.value)
        }}
      >
        {history.map((h) => (
          <option value={h.version} key={h.id}>
            v{h.version} · {h.label}
          </option>
        ))}
      </select>
    </label>
  )
  return (
    <Modal
      title={item ? (proposal ? 'Review proposal' : 'Review draft') : 'Version history'}
      close={close}
    >
      {!item && (
        <div className="versions">
          {history.map((h) => (
            <a
              key={h.id}
              className="filing"
              href={url({ ...r, rev: String(h.version), anchor: '' })}
              onClick={close}
            >
              <b>
                v{h.version} · {h.label}
              </b>
              <small>
                {h.author} · {date(h.created)}
              </small>
            </a>
          ))}
        </div>
      )}
      {item && (
        <p>
          {item.label || 'Draft'} · Base v{item.base} · {date(item.saved)}
        </p>
      )}
      {stale && (
        <p className="notice">
          The latest version is v{head}. Compare changes, then open a new draft based on v{head}. It
          starts with your proposed text. Merge newer edits manually. The original stays available.
        </p>
      )}
      <div className="pair">
        {choose(a, left, 'Compare from')}
        {item ? <b>{item.label || 'Draft'}</b> : choose(b, right, 'Compare to')}
      </div>
      {ready ? (
        <>
          {changes(before, after)}
          <details className="toc">
            <summary>Read both copies</summary>
            <b>From v{a}</b>
            <ReadBody body={before} />
            <b>{item ? 'Suggested text' : 'To v' + b}</b>
            <ReadBody body={after} />
          </details>
          <div className="actions">
            {stale && (
              <Btn disabled={busy || a !== head} onClick={() => run('rebase')}>
                Review as new draft
              </Btn>
            )}
            {proposal && (
              <>
                <Btn disabled={busy || !!stale || a !== head} onClick={() => run('approve')}>
                  Approve proposal
                </Btn>
                <Btn disabled={busy} variant="outline" onClick={() => run('reject')}>
                  Reject proposal
                </Btn>
              </>
            )}
            {!item && b !== head && (
              <Btn disabled={busy} onClick={() => (restore ? run('restore') : confirm(true))}>
                {restore ? 'Confirm new version' : 'Restore v' + b + ' as new'}
              </Btn>
            )}
          </div>
        </>
      ) : (
        <p>{old.error || next.error ? 'Version unavailable.' : 'Loading comparison…'}</p>
      )}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </Modal>
  )
}
export type Relation = {
  id: string
  document: string
  title: string
  incoming: boolean
  kind: string
  version?: number
  anchor?: string
}
export function Relations({
  c,
  r,
  links,
  refresh,
}: {
  c: Catalog
  r: Route
  links: Relation[]
  refresh: () => Promise<void>
}) {
  const [mode, open] = useState(false),
    [target, select] = useState(''),
    [kind, type] = useState('References'),
    [error, fail] = useState('')
  const [version, choose] = useState(0)
  const pin = kind === 'Cites'
  const targetDoc = useQuery({
    queryKey: ['reading', target, 'pin', version],
    enabled: pin && !!target,
    queryFn: () => api<Detail>('doc/' + target + (version ? '?rev=' + version : '')),
  })
  const data = targetDoc.data
  async function run(op: string, b: object) {
    try {
      await api(op, { ...b, id: r.doc })
      await refresh()
      open(false)
      fail('')
    } catch (e) {
      fail((e as Error).message)
    }
  }
  return (
    <aside className="context">
      <div className="between">
        <b>Connections</b>
        <button onClick={() => open(true)}>Add link</button>
      </div>
      {!links.length && <small>No linked documents</small>}
      {links.map((l) => (
        <div className="filing" key={l.id}>
          <small>
            {l.incoming ? 'Backlink · ' : ''}
            {l.kind}
            {l.version ? ' · v' + l.version : ''}
          </small>
          <a
            href={url({
              doc: l.document,
              rev: l.version ? String(l.version) : '',
              anchor: l.anchor ?? '',
            })}
          >
            {l.title}
          </a>
          {!l.incoming && (
            <div>
              <button onClick={() => run('unrelate', { link: l.id })}>Remove link</button>
            </div>
          )}
        </div>
      ))}
      {!mode && error && <p role="alert">{error}</p>}
      {mode && (
        <Modal title="Connect documents" close={() => open(false)}>
          <form
            onSubmit={(ev) => {
              ev.preventDefault()
              run('relate', {
                target,
                kind,
                version: data?.rev.version,
                anchor: new FormData(ev.currentTarget).get('anchor'),
              })
            }}
          >
            <label>
              Relationship
              <select value={kind} onChange={(ev) => type(ev.target.value)}>
                {['References', 'Cites', 'Expands', 'Related'].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            <ResourceSelect
              label="Target document"
              value={target}
              required
              onChange={(id) => {
                select(id)
                choose(0)
              }}
              options={documentOptions(c.docs.filter((d) => d.id !== r.doc))}
              placeholder="Choose a target"
            />
            <p>
              {pin ? 'Pin a section in a specific version.' : 'Follow the latest published version.'}
            </p>
            {pin &&
              target &&
              (data ? (
                <>
                  <label>
                    Target version
                    <select value={data.rev.version} onChange={(e) => choose(+e.target.value)}>
                      {data.history.map((h) => (
                        <option key={h.version} value={h.version}>
                          v{h.version} · {h.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Section
                    <select name="anchor" required>
                      {data.rev.body.content
                        ?.filter((x, i) => i === 0 || x.type === 'heading')
                        .map((x, i) => (
                          <option key={x.attrs!.id} value={x.attrs!.id}>
                            {x.type === 'heading'
                              ? x.content?.map((v) => v.text).join('') || 'Section ' + i
                              : 'Introduction'}
                          </option>
                        ))}
                    </select>
                  </label>
                </>
              ) : (
                <p>Loading target…</p>
              ))}
            <Btn disabled={pin && !data}>Save link</Btn>
            {error && <p role="alert">{error}</p>}
          </form>
        </Modal>
      )}
    </aside>
  )
}
