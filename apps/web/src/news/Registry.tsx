import { FittedRows } from './FittedRows'
import { Search, Plus, RefreshCw, Settings2, ChartNoAxesColumn, ArrowUpRight } from 'lucide-react'
import { useState } from 'react'
import {
  Button,
  External,
  NewsPanel,
  PanelClose,
  type Run,
  navigate,
  stamp,
  fold,
  useNews,
  auto,
  type Source,
  type Stats,
} from './shared'

function Counts({ r }: { r: Stats }) {
  return (
    <div className="flow newsRunCounts">
      <p>
        {r.fetched} received · {r.normalized} normalized · {r.deduped} repeated · {r.matched} matched ·{' '}
        {r.excluded} excluded · {r.undated} undated · {r.invalid} invalid or beyond limit
      </p>
      <small>
        {r.detail} · {r.requests} requests{' '}
        {r.oldest && ' · ' + stamp(r.oldest) + ' to ' + stamp(r.newest)}
      </small>
    </div>
  )
}
import { hint } from './Setup'
function Status({ value }: { value: string }) {
  return <span className="checkState" data-state={value}>{value}</span>
}

function SourceRow({ src }: { src: Source }) {
  const { open, busy, save } = useNews()
  const c = src.config,
    r = src.last_result
  const removed = src.status === 'Removed',
    paused = src.status === 'Paused'
  const collect = (mode: string) =>
    save('collect', { id: src.id, mode }, 'Check started. Follow it in Coverage.')
  const change = (action: string) =>
    save('source', { id: src.id, version: src.version, action }, 'Source updated.')
  const schedule = auto(c) ? 'Every ' + c.minutes + ' min' : 'Manual links only'
  return (
    <section className="ledgerRow">
      <div className="entryName">
        <h3>{c.name}</h3>
        <small>{c.kind === 'Feed' ? 'RSS / Atom' : c.kind} · {c.scope}</small>
      </div>
      <Status value={src.busy ? 'Checking' : src.status} />
      <div><strong>{c.topic}</strong><small>{schedule}</small></div>
      <div className="checkTime">
        {r ? <><strong>{src.stale ? 'Overdue · ' : ''}{stamp(r.checked)}</strong>
          <small>{r.status} · {r.matched} of {r.fetched} matched</small></> :
          <span>{hint(src) || 'No checks yet'}</span>}
      </div>
      <div className="ledgerActions">
        {!removed && <button className="link" onClick={() => open({ type: 'source', src })}>
          {src.status === 'Setup needed' ? 'Set up' : 'Edit'}
        </button>}
        <NewsPanel title={c.name} label={'Manage ' + c.name} trigger={<><Settings2 />Manage</>}>
          <h3>Collection and access</h3>
          <p>{c.topic} · {c.scope} · {c.mode} · v{src.version}</p>
          <p>{schedule}{auto(c) && (c.excerpt ? ' · Short descriptions' : ' · Metadata only')}
            {c.thumbnails && ' · Credited thumbnails'}</p>
          {hint(src) && <p>{hint(src)}</p>}
          {src.due && <p>Next check {stamp(src.due)}</p>}
          {!removed && <div className="actions">
          {src.status === 'Active' && (
            <PanelClose asChild><Button
              variant="outline"
              size="sm"
              disabled={busy || src.busy}
              onClick={() => collect('Refresh')}
            >
              Refresh
            </Button></PanelClose>
          )}
          {['Active', 'Manual', 'Paused'].includes(src.status) && (
            <PanelClose asChild><button
              className="link"
              disabled={busy || src.busy}
              onClick={() => change(paused ? 'resume' : 'pause')}
            >
              {paused ? 'Resume' : 'Pause'}
            </button></PanelClose>
          )}
          {!paused && (
            <PanelClose asChild><button className="link" onClick={() => open({ type: 'capture', src })}>
              Add reference
            </button></PanelClose>
          )}
          </div>}
        <div className="flow">
          <External href={c.home}>Publisher</External>
          {c.terms && <External href={c.terms}>Feed guidance</External>}
          <p>
            {auto(c)
              ? 'Recent window only. Coverage before the oldest entry is unknown.'
              : 'No scheduled collection. Confirm a permitted endpoint before enabling.'}{' '}
            No paid requests.
          </p>
          {c.kind === 'Research' && <p>Research only · preprints are unreviewed.</p>}
          {r && <Counts r={r} />}
          <p>
            Include · {c.mode === 'ALL' ? 'All' : c.include || 'No matches'}
            <br />
            Exclude · {c.exclude || 'None'}
          </p>
          {!removed && (
            <div className="actions">
              <PanelClose asChild><button className="link" disabled={busy} onClick={() => open({ type: 'remove', src })}>
                Remove from future checks
              </button></PanelClose>
              {src.status === 'Active' && (
                <PanelClose asChild><button className="link" disabled={busy || src.busy} onClick={() => collect('Catch up')}>
                  Recheck full feed window
                </button></PanelClose>
              )}
              {src.status === 'Active' && c.playlist && (
                <PanelClose asChild><button
                  className="link"
                  disabled={busy || src.busy}
                  onClick={() => open({ type: 'playlist', src })}
                >
                  {src.more ? 'Continue uploads' : 'Check uploads'}
                </button></PanelClose>
              )}
            </div>
          )}
        </div>
        </NewsPanel>
      </div>
    </section>
  )
}

function RunRow({ run }: { run: Run }) {
  const r = run.result
  const counted = !!run.finished && typeof r.fetched === 'number'
  return (
    <section className="ledgerRow">
      <div className="entryName"><h3>{run.name}</h3><small>v{run.version} · {run.mode}</small></div>
      <Status value={r.status || 'Running'} />
      <div className="checkTime">{stamp(run.started)}</div>
      <div className="runNumbers">
        {[['Received', r.fetched], ['Matched', r.matched], ['Excluded', r.excluded]].map(([key,value]) =>
          <span key={key}><small>{key}</small>{counted ? value : '—'}</span>)}
      </div>
      <div className="ledgerActions">
        {run.finished && !!r.normalized && <a className="link" href={navigate('run', run.id)}>Review <ArrowUpRight /></a>}
        <NewsPanel title={run.name} label={'Run details for ' + run.name} trigger={<><ChartNoAxesColumn />Details</>}>
          <p>{run.mode} · v{run.version} · {r.status || 'Running'}</p>
          <p>Started {stamp(run.started)}{run.finished && ' · Finished ' + stamp(run.finished)}</p>
          {counted ? <Counts r={r} /> : <p>{r.detail}</p>}
        </NewsPanel>
      </div>
    </section>
  )
}
export function Registry({ coverage = false, refresh }: { coverage?: boolean; refresh: () => void }) {
  const { d, open } = useNews()
  const [q, set] = useState(''),
    [status, filter] = useState(''),
    [index, move] = useState(0)
  const list = coverage ? d.runs : d.sources
  const states = Array.from(
    new Set(list.map((x) => ('config' in x ? x.status : x.result.status || 'Running')))
  )
  const rows = list.filter((x) => {
    const label =
      'config' in x
        ? [x.config.name, x.config.topic, x.config.kind, x.config.scope, hint(x)].join(' ')
        : x.name
    const state = 'config' in x ? x.status : x.result.status || 'Running'
    return fold(label).includes(fold(q)) && (!status || state === status)
  })
  const anchor = Math.min(index, rows.length - 1)
  const offset = Math.floor(anchor / 10) * 10
  return (
    <>
      <div className="ledgerHeader"><div>
        <h1>{coverage ? 'Collection runs' : 'Source registry'}</h1>
        <small>
          {coverage
            ? 'Latest ' + d.runs.length + ' runs · ' +
              d.network.feed +
              ' feed requests · ' +
              d.network.playlist +
              ' API requests since restart'
            : d.sources.filter((x) => x.status === 'Active').length +
              ' active · ' +
              d.sources.length +
              ' registered · $0 spending limit'}
        </small>
        </div>
        <div className="actions">
          <Button size="icon" variant="outline" aria-label="Refresh view" onClick={refresh}><RefreshCw /></Button>
          <Button variant="outline" onClick={() => open({ type: 'capture' })}>Add reference</Button>
          <Button onClick={() => open({ type: 'source' })}><Plus />Add source</Button>
        </div>
      </div>
      <div className="deskSearch">
        <div className="queryBox">
          <Search aria-hidden="true" />
          <input
            type="search"
            aria-label="Search sources"
            placeholder="Search sources…"
            value={q}
            onChange={(e) => {
              set(e.target.value)
              move(0)
            }}
          />
        </div>
        <select
          aria-label="Filter status"
          value={status}
          onChange={(e) => {
            filter(e.target.value)
            move(0)
          }}
        >
          <option value="">All statuses</option>
          {states.map((k) => (
            <option key={k}>{k}</option>
          ))}
        </select>
        {(q || status) && <button className="link" onClick={() => {set('');filter('');move(0)}}>Clear filters</button>}
        <small role="status">{rows.length} {coverage ? 'runs' : 'sources'}</small>
      </div>
      {!rows.length && <div className="nothing">No matching {coverage ? 'runs' : 'sources'}.</div>}
      {!!rows.length && <div className="newsLedger" data-runs={coverage}>
        <div className="ledgerLabels" aria-hidden="true">
          <span>{coverage ? 'Source' : 'Publisher or channel'}</span><span>Status</span>
          <span>{coverage ? 'Started' : 'Topic / schedule'}</span>
          {coverage ? <div className="runNumbers"><span>Received</span><span>Matched</span><span>Excluded</span></div> : <span>Last check</span>}
          <span>Actions</span>
        </div>
        <FittedRows anchor={anchor} offset={offset} total={rows.length} move={move}
          rows={rows.slice(offset, offset + 10).map((x) =>
          'config' in x ? <SourceRow key={x.id} src={x} /> : <RunRow key={x.id} run={x} />
        )} />
      </div>}
    </>
  )
}
