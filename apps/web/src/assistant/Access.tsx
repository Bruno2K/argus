import { ResourceChecks } from '../components/ui/resource-picker'
import { Permissions, describe, NewsAccess } from './Permissions'
import { useState } from 'react'
import { KeyRound } from 'lucide-react'
import { date, path, trail, type Catalog } from '../library/common'
import { Panel, Button, choices, type Client, type Data, type Save } from './shared'

export function Access({ save, busy, c, data }: { save: Save; busy: boolean; c: Catalog; data: Data }) {
  const [label, name] = useState(''),
    [whole, setWhole] = useState(false),
    [caps, grant] = useState<string[]>([])
  const [kind, setKind] = useState('document'),
    [selected, choose] = useState<string[]>([]),
    [token, reveal] = useState('')
  const [shown, toggle] = useState(false)
  const resources = [
    ...c.docs.map((d) => ({ kind: 'document', id: d.id, label: d.title + ' · v' + d.head })),
    ...c.nodes
      .filter((n) => path(c, n.id).every((x) => !x.archived))
      .map((n) => ({ kind: n.kind, id: n.id, label: trail(c, n.id) })),
  ]
  const display = (id: string) =>
    (resources.find((x) => x.id === id)?.label ?? 'Unavailable') + ' · ' + id.slice(0, 8)
  const documents = selected.filter((id) => c.docs.some((x) => x.id === id)),
    folders = selected.filter((id) => !documents.includes(id))
  function issue() {
    save('issue', { label, permission: 'read', whole, capabilities: caps, documents, folders }, (r) => {
      toggle(false)
      reveal(r.token!)
      name('')
      grant([])
      setWhole(false)
      choose([])
    })
  }
  return (
    <div className="aGrid">
      <Panel title="Issue access" action={<KeyRound />}>
        {token ? (
          <>
            <p role="status">
              Shown once. On Windows run scripts/Argus-Daxter.ps1 -Enroll and use the masked prompt.
              Never paste into chat, code or logs.
            </p>
            <label className="aLabel">
              Client secret
              <input
                type={shown ? 'text' : 'password'}
                spellCheck={false}
                autoComplete="off"
                readOnly
                onFocus={(e) => e.target.select()}
                value={token}
              />
            </label>
            <div className="bar">
              <Button variant="outline" onClick={() => toggle(!shown)}>
                {shown ? 'Hide secret' : 'Show secret'}
              </Button>
              <Button onClick={() => reveal('')}>Dismiss secret</Button>
            </div>
          </>
        ) : (
          <>
            <p>
              Use a separate credential for each local client. Folders include future active descendants.
              Document access excludes its other locations.
            </p>
            <label className="aLabel">
              Client name
              <input
                maxLength={160}
                value={label}
                onChange={(e) => name(e.target.value)}
                placeholder="Identify the device or application"
              />
            </label>
            <label className="aLabel">
              Access scope
              <select
                value={whole ? 'workspace' : 'selected'}
                onChange={(e) => {
                  setWhole(e.target.value === 'workspace')
                  choose([])
                  grant([])
                }}
              >
                <option value="selected">Selected resources</option>
                <option value="workspace">Entire workspace</option>
              </select>
            </label>
            {whole ? (
              <p className="call">
                Includes current and future collections, topics, threads and active documents, including
                unfiled documents. Choose Workspace operator to manage planning too.
              </p>
            ) : (
              <>
                <div className="aSearch">
                  <label className="aLabel">
                    Scope
                    <select value={kind} onChange={(e) => setKind(e.target.value)}>
                      <option value="document">Documents</option>
                      <option value="area">Collections</option>
                      <option value="topic">Topics</option>
                      <option value="thread">Threads</option>
                    </select>
                  </label>
                </div>
                <ResourceChecks
                  label="Resources"
                  values={selected}
                  onChange={choose}
                  key={kind}
                  options={resources.map((x) => ({ id: x.id, label: x.label, hidden: x.kind !== kind }))}
                />
                <small>
                  {documents.length} documents · {folders.length} folders
                </small>
              </>
            )}
            <Permissions whole={whole} values={caps} change={grant} />
            <Button disabled={busy || (!whole && !selected.length) || !label.trim()} onClick={issue}>
              Issue credential
            </Button>
          </>
        )}
      </Panel>
      <div className="aStack">
        <Panel title="Clients">
          {!data.clients.length && <p>No credentials issued. Only you can access this workspace.</p>}
          {data.clients.map((x) => (
            <div key={x.id} className="line">
              <div className="bar">
                <b>
                  {x.label} · {x.id.slice(0, 8)}
                </b>
                {x.revoked ? (
                  <small>Revoked · {date(x.revoked)}</small>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => save('revoke', { id: x.id }, () => reveal(''))}
                  >
                    Revoke
                  </Button>
                )}
              </div>
              <small>
                {x.whole ? 'Entire workspace' : 'Selected resources'} · {date(x.created)}
              </small>
              <details>
                <summary>Permissions and scope</summary>
                <p>
                  {choices[x.permission]} · {describe(x.capabilities)}
                </p>
                {x.whole && !x.revoked && <NewsAccess client={x} busy={busy || !!token} save={save} />}
                {!x.revoked && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy || !!token}
                    onClick={() =>
                      save('rotate', { id: x.id }, (r) => {
                        toggle(false)
                        reveal(r.token!)
                        window.scrollTo(0, 0)
                      })
                    }
                  >
                    Rotate credential
                  </Button>
                )}
                {[...x.documents, ...x.folders].map((i) => (
                  <p key={i}>{display(i)}</p>
                ))}
              </details>
            </div>
          ))}
        </Panel>
        <Panel title="Recent activity">
          {!data.events.length && <p>Access decisions will appear here. Credentials are excluded.</p>}
          <div className="aScroll">
            {data.events.map((x) => (
              <div key={x.id} className="line">
                <b>
                  {data.clients.find((i) => i.id === x.client)?.label ?? 'Manual'} · {x.action}
                </b>
                <small>
                  {x.allowed ? 'Allowed' : 'Denied'} · {date(x.created)} · {x.client?.slice(0, 8)}
                </small>
              </div>
            ))}
          </div>
        </Panel>
      </div>
    </div>
  )
}
