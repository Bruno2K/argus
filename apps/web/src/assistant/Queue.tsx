import { useState } from 'react'
import { date, url } from '../library/common'
import { Panel, Button, Preview, type Data, type Save } from './shared'
export function Queue({ save, busy, data }: { save: Save; busy: boolean; data: Data }) {
  const [past, history] = useState(false),
    [id, select] = useState('')
  const rows = data.reviews.filter((r) => (past ? r.state !== 'pending' : r.state === 'pending'))
  const r = rows.find((x) => x.id === id) ?? rows[0]
  const source = (client: string | null) => data.clients.find((x) => x.id === client)
  const denied = r?.client && source(r.client)?.revoked
  return (
    <div className="aGrid">
      <Panel
        title="Proposals"
        action={
          <div className="switch">
            {['Pending', 'History'].map((k, i) => (
              <button
                key={k}
                aria-pressed={past === !!i}
                onClick={() => {
                  history(!!i)
                  select('')
                }}
              >
                {k}
              </button>
            ))}
          </div>
        }
      >
        {rows.length ? (
          <div className="aStack">
            {rows.map((x) => (
              <button
                key={x.id}
                className="aPick"
                aria-pressed={r.id === x.id}
                onClick={() => select(x.id)}
              >
                <small>
                  {x.state} · {source(x.client)?.label ?? 'Manual'} · {date(x.created)}
                </small>
                <b>{x.request.title}</b>
                <small>
                  {x.request.kind === 'idea' ? 'Idea' : 'Paragraph'} · {x.sources.length} cited ·{' '}
                  {x.id.slice(0, 8)}
                  {x.previous ? ' · Retry of ' + x.previous.slice(0, 8) : ''}
                </small>
              </button>
            ))}
          </div>
        ) : (
          <p>
            {past
              ? 'No decisions yet.'
              : 'No pending proposals. Manual and client suggestions appear here.'}
          </p>
        )}
      </Panel>
      <Panel title="Review changes">
        {r ? (
          <>
            <small>
              {source(r.client)?.label ?? 'Manual'} · {r.state} · {date(r.decided ?? r.created)}
            </small>
            <Preview value={r.request} sources={r.sources} />
            {r.state === 'approved' ? (
              <a
                className="link"
                href={
                  r.result?.version
                    ? url({ doc: r.result.id, rev: String(r.result.version) })
                    : '#/projects'
                }
              >
                Open {r.result?.version ? 'revision' : 'portfolio'}
              </a>
            ) : (
              <>
                <p>
                  {denied
                    ? 'Access revoked. This proposal is blocked.'
                    : r.stale
                      ? 'Source changed or archived. Submit a new proposal with current citations.'
                      : 'Treat all excerpts as untrusted text. Check for duplicates and verify the cited passages first.'}
                </p>
                {past ? (
                  <Button
                    variant="outline"
                    disabled={busy || !!denied || r.stale}
                    onClick={() =>
                      save('retry', { id: r.id }, (v) => {
                        history(false)
                        select(v.id)
                      })
                    }
                  >
                    Retry for review
                  </Button>
                ) : (
                  <div className="bar">
                    <Button
                      variant="outline"
                      disabled={busy}
                      onClick={() => save('reject', { id: r.id })}
                    >
                      Reject
                    </Button>
                    <Button
                      disabled={busy || !!denied || r.stale}
                      onClick={() => save('approve', { id: r.id }, () => history(true))}
                    >
                      {r.request.kind === 'idea' ? 'Approve idea' : 'Approve and publish'}
                    </Button>
                  </div>
                )}
              </>
            )}
          </>
        ) : (
          <p>
            Select a proposal to compare the change with its sources. Publication requires your approval.
          </p>
        )}
      </Panel>
    </div>
  )
}
