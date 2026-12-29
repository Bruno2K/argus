import { FittedRows } from './FittedRows'
import { useState, useEffect, useRef } from 'react'
import {
  Star,
  CalendarDays,
  SlidersHorizontal, CircleAlert, Activity,
  Sunrise,
  Search,
  Bookmark,
  Library,
  BookOpen,
} from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { NewsPanel, PanelClose, Button, Field, navigate, Pages, post, useNews, type Edition, type Results } from './shared'
import { Selection, SelectTools } from './Watchlist'
import { stamp } from './shared'
import { EntryRow } from './Story'
import { useRoute } from '../library/common'
import './reader.css'

const modes = {
  all: 'All releases',
  excluded: 'Excluded',
  undated: 'Undated',
  research: 'Research context',
}
function Calendar({ edition }: { edition?: Edition }) {
  const { d, busy, save, open } = useNews()
  const [day, pick] = useState('')
  const [buildDate, setBuildDate] = useState(edition?.day ?? d.settings.yesterday)
  return (
    <NewsPanel title="Choose an edition" trigger={<><CalendarDays />Editions</>}>
      <div className="editionPicker">
        <label>Jump to a date
          <input type="date" value={day} onChange={e => pick(e.target.value)} />
        </label>
        <div className="issueDates">
          {d.editions.filter(row => !day || row.day === day).map(row =>
            <PanelClose asChild key={row.id}>
              <a href={navigate('edition', row.id)} aria-current={row.id === edition?.id ? 'page' : undefined}>
                <strong>{new Date(row.day + 'T12:00:00Z').toLocaleDateString('en-US', {
                  weekday:'short', month:'long', day:'numeric', year:'numeric', timeZone:'UTC'
                })}</strong>
                <small>{row.zone} · Revision {row.version} · {row.total} stories</small>
                {row.id === edition?.id && <span>Current</span>}
              </a>
            </PanelClose>
          )}
          {day && !d.editions.some(row => row.day === day) && <p>No saved edition for this date.</p>}
        </div>
        {day && <button className="link" onClick={() => pick('')}>Show all editions</button>}
      </div>
      <details>
        <summary>Reconcile a date or change time zone</summary>
        <p>
          Build from collected records in {d.settings.zone}. Late arrivals and changes create a new
          revision. Earlier issues are preserved.
        </p>
        <div className="actions">
          <Field label="Edition date" type="date" value={buildDate} set={setBuildDate} />
          <PanelClose asChild><Button
            disabled={busy || !buildDate || buildDate > d.settings.yesterday}
            onClick={() =>
              save(
                'build',
                { day: buildDate },
                'Edition checked.',
                (r) => (location.hash = navigate('edition', r.id))
              )
            }
          >
            Reconcile date
          </Button></PanelClose>
          <PanelClose asChild><button className="link" onClick={() => open({ type: 'zone' })}>
            Time zone
          </button></PanelClose>
        </div>
      </details>
    </NewsPanel>
  )
}

function Coverage({ rows }: { rows: NonNullable<Results['coverage']> }) {
  const problems = rows.some(
    (c) =>
      ![
        'Healthy',
        'Complete',
        'Window only',
        'No matches',
        'No releases observed',
        'Unchanged',
      ].includes(c.status)
  )
  const label = !rows.length
    ? 'No sources checked'
    : problems
      ? 'Partial coverage'
      : rows.some((c) => c.status === 'Window only')
        ? 'Recent feed windows'
        : 'Source coverage'
  return (
    <NewsPanel title="Edition coverage" trigger={<><Activity />{label}</>}>
      <div>
        <p>
          {!rows.length
            ? 'This edition has no source checks.'
            : problems
              ? 'Some sources were unavailable or covered only part of the day.'
              : 'This edition reflects the available source windows.'}
        </p>
        {rows.map((c) => (
          <p key={c.source}>
            <b>{c.name}</b> · v{c.version} · {c.status}
            <br />
            {c.matched} of {c.received} selected · {c.excluded} excluded
            {c.detail && <span> · {c.detail}</span>}
          </p>
        ))}
        <a className="link" href={navigate('coverage')}>
          See collection runs and selection logs
        </a>
      </div>
    </NewsPanel>
  )
}

function Masthead({
  tab,
  edition,
  searching,
  toggleSearch,
  applied,
  order,
  onOrder,
}: {
  order: string
  onOrder: (value: string) => void
  tab: string
  edition?: Edition
  searching: boolean
  toggleSearch: () => void
  applied: boolean
}) {
  const { d } = useNews()
  const daily = tab === 'edition'
  const date = edition && new Date(edition.day + 'T12:00:00Z')
  const issues = edition
    ? [...new Map(d.editions.filter((row) => row.zone === edition.zone).sort((a, b) => a.version - b.version).map((row) => [row.day, row])).values()]
        .sort((a, b) => a.day.localeCompare(b.day))
    : []
  const issueIndex = issues.findIndex((row) => row.day === edition?.day)
  const previous = issueIndex > 0 ? issues[issueIndex - 1] : undefined
  const next = issueIndex >= 0 ? issues[issueIndex + 1] : undefined
  const Icon = daily ? Sunrise : tab === 'saved' ? Bookmark : tab === 'watch' ? Star : Library
  return (
    <>
      <div className={daily ? 'mast dailyMast' : 'mast'}>
        <h1>
          {daily && date ? 'Daily Edition' : date
            ? date.toLocaleDateString('en-US', {
                weekday: 'long',
                month: 'long',
                day: 'numeric',
                timeZone: 'UTC',
              })
            : daily
              ? 'Preparing your edition'
              : tab === 'saved'
                ? 'Saved'
                : tab === 'watch'
                  ? 'Watchlist'
                  : tab === 'latest'
                    ? 'Latest'
                    : 'All releases'}
        </h1>
        <div className="mastLine">
          <span>
            <Icon aria-hidden="true" />
            {daily ? 'The Morning Edition' : 'Newsletters'}
            {date && ' · ' + date.getUTCFullYear()}
          </span>
          <div>
            {tab === 'latest' && (
              <select
                aria-label="Story order"
                value={order}
                onChange={(e) => {
                  onOrder(e.target.value)
                }}
              >
                <option value="relevance">Relevance (est.)</option>
                <option value="newest">Newest first</option>
              </select>
            )}
            {daily && <>
              <Calendar edition={edition} />
              <button className="deskButton" aria-expanded={searching} onClick={toggleSearch}>
                <Search />{searching ? 'Close search' : applied ? 'Edit search' : 'Search edition'}
              </button>
            </>}
          </div>
        </div>

        {daily && date && (
          <div className="editionNavigation">
            <time dateTime={edition?.day}>{date.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' })}</time>
            <nav aria-label="Adjacent editions">
              {previous && <a href={navigate('edition', previous.id)}>← Previous edition</a>}
              {next && <a href={navigate('edition', next.id)}>Next edition →</a>}
            </nav>
          </div>
        )}
      </div>

    </>
  )
}

function focusStory(id: string) {
  const element = document.getElementById('news-' + id)
  element?.focus({ preventScroll: true })
  element?.scrollIntoView({ block: 'center' })
}

export function Reader({ tab, id, workspace }: { tab: string; id?: string; workspace: string }) {
  const { d } = useNews()
  const edition =
    tab === 'edition'
      ? (d.editions.find((e) => e.id === id) ?? d.editions.find((e) => e.zone === d.settings.zone))
      : undefined
  const route = useRoute()
  const live = tab === 'latest'
  const snapshot =
    route.snapshot &&
    Number.isFinite(Date.parse(route.snapshot)) &&
    Date.parse(route.snapshot) <= Date.parse(d.clock.asOf)
      ? route.snapshot
      : d.clock.asOf
  const [asOf, setAsOf] = useState(snapshot)
  const [order, setOrder] = useState(route.order === 'newest' ? 'newest' : 'relevance')
  const updateReady =
    live &&
    ((d.clock.arrival && d.clock.arrival > asOf) ||
      Date.parse(d.clock.asOf) - Date.parse(asOf) >= 3600000)
  const [searching, showSearch] = useState(!!route.find)
  const [view, set] = useState(
    tab === 'all' && route.view && Object.hasOwn(modes, route.view) ? route.view : tab
  )
  const [page, setPage] = useState(Math.min(100000, Math.max(1, Math.floor(Number(route.page)) || 1))),
    [q, type] = useState(route.find?.slice(0, 180) || ''),
    [search, apply] = useState(q),
    [exact, toggle] = useState(route.exact === '1')
  const [source, choose] = useState(d.sources.some((s) => s.id === route.source) ? route.source : ''),
    [topic, filter] = useState(route.topic?.slice(0, 120) || '')
  const [options, update] = useState<Record<string, string | boolean>>(() => {
    const value: Record<string, string | boolean> = {}
    for (const k of ['from', 'to', 'platform', 'tag', 'state']) if (route[k]) value[k] = route[k]
    for (const k of ['saved', 'important']) if (route[k] === 'true') value[k] = true
    return value
  })
  const [anchor, setAnchor] = useState((page - 1) * 12)
  function move(n: number) {
    setPage(n)
    setAnchor((n - 1) * 12)
  }
  const option = (k: string, v: boolean | string) => {
    const copy = { ...options }
    if (v) copy[k] = v
    else delete copy[k]
    update(copy)
    move(1)
  }
  const advanced = Object.keys(options).length > 0
  const platform = (kind: string) => (kind === 'Feed' ? 'RSS / Atom' : kind)
  const platforms = [...new Set(d.sources.map((s) => platform(s.config.kind)))].sort()
  const args = {
    ...(live ? { order, asOf } : {}),
    ...options,
    view,
    id: edition?.id || id || undefined,
    page,
    q: search,
    source: source || undefined,
    topic: topic || undefined,
    exact,
  }
  const results = useQuery({
    queryKey: ['news', workspace, 'browse', args],
    queryFn: () => post<Results>('browse', args),
    enabled: tab !== 'edition' || !!edition,
    refetchInterval: tab === 'latest' && page === 1 ? 60000 : false,
    retry: false,
  })
  const r = results.data
  const returnStory = useRef(route.focus)
  useEffect(() => {
    if (r && returnStory.current) {
      const index = r.items.findIndex(group => group[0].id === returnStory.current)
      if (tab !== 'edition' && index >= 0) {
        setAnchor((page - 1) * 12 + index)
        const target = returnStory.current
        requestAnimationFrame(() => document.getElementById('news-' + target)?.focus({ preventScroll: true }))
      } else focusStory(returnStory.current)
      returnStory.current = ''
    }
  }, [r])
  const returnPath = (story: string) =>
    navigate(tab, edition?.id || id) +
    '&' +
    new URLSearchParams({
      view,
      page: String(page),
      find: search,
      exact: exact ? '1' : '0',
      source,
      topic,
      order,
      snapshot: asOf,
      ...Object.fromEntries(Object.entries(options).map(([key, value]) => [key, String(value)])),
      focus: story,
    })
  const [resume, jump] = useState(false)
  useEffect(() => {
    if (!resume || !r) return
    const target = r.items.find((a) => a[0].item === edition?.position)
    if (target) focusStory(target[0].id)
    jump(false)
  }, [resume, r, edition?.position])
  useEffect(() => {
    if (r && page > 1 && r.total <= (page - 1) * 12) move(1)
  }, [r, page])
  const topics = [...new Set(d.sources.map((x) => x.config.topic))].sort()
  const isArchive = tab === 'all'
  const filterCount = Object.keys(options).length + [source, topic, exact].filter(Boolean).length
  const resetFilters = () => {
    update({})
    toggle(false)
    choose('')
    filter('')
    move(1)
  }
  const filtered = advanced || !!(source || topic || exact || search)
  const archiveDetail = tab === 'history' || tab === 'run'
  const newspaper = live || tab === 'edition'
  const start = useRef<{ x: number; y: number } | null>(null)
  const turn = useRef(false)
  function changePage(n: number) {
    if (!r || n < 1 || n > Math.ceil(r.total / 12) || n === page) return
    turn.current = true
    move(n)
  }
  useEffect(() => {
    if (turn.current && r?.items.length) {
      turn.current = false
      const first = document.getElementById('news-' + r.items[0][0].id)
      first?.focus({ preventScroll: true })
      first?.scrollIntoView({ block: 'start' })
    }
  }, [r])
  const story = (group: Results['items'][number], lead: boolean, rail = false) => (
    <EntryRow
      key={group[0].id}
      rows={group}
      edition={edition}
      returnTo={returnPath(group[0].id)}
      compact={tab === 'saved' || isArchive || live}
      history={tab === 'history'}
      newspaper={newspaper}
      lead={lead} rail={rail}
    />
  )
  return (
    <Selection>
      <div className="reader" data-view={tab}>
        {!archiveDetail ? (
          <Masthead
            tab={tab}
            edition={edition}
            searching={searching}
            toggleSearch={() => showSearch(!searching)}
            applied={filtered}
            order={order}
            onOrder={(value) => {
              setOrder(value)
              move(1)
            }}
          />
        ) : tab === 'run' || tab === 'history' ? (
          <div className="bar">
            <h2>{tab === 'run' ? 'Selection log' : 'Observation history'}</h2>
            <a className="link" href={navigate(tab === 'run' ? 'coverage' : 'all')}>
              Back to {tab === 'run' ? 'coverage' : 'releases'}
            </a>
          </div>
        ) : null}
        {live && (
          <NewsPanel title="Latest coverage" trigger={<><Activity />Last 7 days · {r?.freshness?.partial ? 'Partial coverage' : 'Coverage'}</>}><div className="bar liveInfo">
            <small>Matching stories · Last 7 days including today · {d.settings.zone}</small>
            {r?.freshness && (
              <a className="link" href={navigate('coverage')}>
                {r.freshness.partial ? 'Partial coverage' : 'Recent windows'}
                {r.freshness.last ? ' · Checked ' + stamp(r.freshness.last) : ''}
                {r.freshness.next ? ' · Next ' + stamp(r.freshness.next) : ''}
              </a>
            )}
          </div></NewsPanel>
        )}
        {tab === 'watch' && (
          <p className="watchHint">
            Star stories to follow up. Save stories to read later.
          </p>
        )}
        {tab === 'edition' && !edition ? (
          <p>
            See{' '}
            <a className="link" href={navigate('all')}>
              All releases
            </a>{' '}
            while the first check completes.
          </p>
        ) : (
          <>
            {(tab !== 'edition' || searching) && (
              <form
                className={tab === 'edition' ? 'deskSearch editionSearch' : 'deskSearch'}
                onSubmit={(e) => {
                  e.preventDefault()
                  apply(q)
                  move(1)
                }}
              >
                {isArchive && (
                  <select
                    aria-label="Selection"
                    value={view}
                    onChange={(e) => {
                      set(e.target.value)
                      move(1)
                    }}
                  >
                    {Object.entries(modes).map(([k, v]) => (
                      <option value={k} key={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                )}
                {tab === 'edition' && <label htmlFor="editionQuery">Search this edition</label>}
                <div className="queryBox">
                  <input
                    id={edition ? 'editionQuery' : undefined}
                    autoFocus={!!edition}
                    aria-label={edition ? 'Search this edition' : 'Search metadata'}
                    onKeyDown={e => { if (edition && e.key === 'Escape') showSearch(false) }}
                    type="search"
                    value={q}
                    onChange={(e) => {
                      type(e.target.value)
                      if (!e.target.value) {
                        apply('')
                        move(1)
                      }
                    }}
                    placeholder={edition ? "Headline or keyword…" : "Search stories…"}
                  />
                  <button type="submit" aria-label="Search"><Search />{edition && <span>Search</span>}</button>
                </div>
                <NewsPanel title="Filter stories" trigger={<><SlidersHorizontal />Filters{filterCount ? ' · ' + filterCount : ''}</>}
                  footer={<>
                    <button type="button" className="link" onClick={resetFilters}>Reset filters</button>
                    <PanelClose asChild><Button type="button" onClick={() => {apply(q);move(1)}}>Show results</Button></PanelClose>
                  </>}>
                  <div className="filterFields">
                    <label className="newsCheck">
                      <input
                        type="checkbox"
                        checked={exact}
                        onChange={(e) => {
                          toggle(e.target.checked)
                          move(1)
                        }}
                      />
                      Exact phrase
                    </label>
                    <label>Publisher or channel<select
                      aria-label="Source filter"
                      value={source}
                      onChange={(e) => {
                        choose(e.target.value)
                        move(1)
                      }}
                    >
                      <option value="">All publishers &amp; channels</option>
                      {d.sources
                        .filter((s) => !options.platform || platform(s.config.kind) === options.platform)
                        .map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.config.name} · {s.config.scope}
                          </option>
                        ))}
                    </select></label>
                    <label>Topic<select
                      aria-label="Topic filter"
                      value={topic}
                      onChange={(e) => {
                        filter(e.target.value)
                        move(1)
                      }}
                    >
                      <option value="">All topics</option>
                      {topics.map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select></label>
                    <label>Platform<select
                      aria-label="Platform"
                      value={String(options.platform || '')}
                      onChange={(e) => {
                        option('platform', e.target.value)
                        choose('')
                      }}
                    >
                      <option value="">All platforms</option>
                      {platforms.map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select></label>
                    <label>Tag or category<select
                      aria-label="Tag or category"
                      value={String(options.tag || '')}
                      onChange={(e) => option('tag', e.target.value)}
                    >
                      <option value="">All tags &amp; categories</option>
                      {d.tags.map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select></label>
                    <label>Reading state<select
                      aria-label="Reading filter"
                      value={String(options.state || '')}
                      onChange={(e) => option('state', e.target.value)}
                    >
                      <option value="">Any reading state</option>
                      {['Unread', 'Read', 'Watched', 'Skipped'].map((t) => (
                        <option key={t}>{t}</option>
                      ))}
                    </select></label>
                    {tab !== 'edition' &&
                      (['from', 'to'] as const).map((k) => (
                        <label key={k}>
                          Published {k}
                          <input
                            type="date"
                            value={String(options[k] || '')}
                            onChange={(e) => option(k, e.target.value)}
                          />
                        </label>
                      ))}
                    {tab !== 'saved' && (
                      <label className="newsCheck">
                        <input
                          type="checkbox"
                          checked={!!options.saved}
                          onChange={(e) => option('saved', e.target.checked)}
                        />
                        Saved only
                      </label>
                    )}
                    {tab !== 'watch' && (
                      <label className="newsCheck">
                        <input
                          type="checkbox"
                          checked={!!options.important}
                          onChange={(e) => option('important', e.target.checked)}
                        />
                        Important only
                      </label>
                    )}
                  </div>
                </NewsPanel>
                {(q || filtered || view !== tab) && (
                  <button
                    className="link"
                    type="button"
                    onClick={() => {
                      apply('')
                      resetFilters()
                      set(tab)
                      type('')
                    }}
                  >
                    Clear filters
                  </button>
                )}
              </form>
            )}
            {r && (
              <div className="issueInfo">
                <div>
                  <span>
                    {r.total}{' '}
                    {tab === 'history' ? (r.total === 1 ? 'observation' : 'observations') : r.total === 1 ? 'release' : 'releases'} ·{' '}
                    {edition
                      ? 'Oldest first'
                      : tab === 'watch'
                        ? 'Recently marked'
                        : live
                          ? updateReady
                            ? ''
                            : 'As of ' +
                              new Date(asOf).toLocaleTimeString('en-US', {
                                hour: 'numeric',
                                minute: '2-digit',
                                timeZone: d.settings.zone,
                              })
                          : 'Newest first'}
                  </span>
                  {updateReady && (
                    <button
                      type="button"
                      className="link"
                      onClick={() => {
                        setAsOf(d.clock.asOf)
                        move(1)
                      }}
                    >
                      Update list
                    </button>
                  )}
                  {edition && edition.version > 1 && <span>Revision {edition.version}</span>}
                  {edition?.position && r.positionPage && (
                    <button
                      className="link"
                      onClick={() => {
                        const at = r.items.find((a) => a[0].item === edition.position)
                        if (at) focusStory(at[0].id)
                        else if (r.positionPage) {
                          move(r.positionPage)
                          jump(true)
                        }
                      }}
                    >
                      <BookOpen /> Continue reading
                    </button>
                  )}
                </div>
                {r.pending && (
                  <NewsPanel title="Snapshot changed" trigger={<><CircleAlert />Snapshot changed</>}>
                    <p>The current selection differs from this snapshot. Check revision history or reconcile this date to review later arrivals and edits.</p>
                  </NewsPanel>
                )}
                {edition && <select className="issueTopic" aria-label="Edition topic" value={topic} onChange={e => {filter(e.target.value); move(1)}}>
                  <option value="">All topics</option>
                  {topics.map(name => <option key={name}>{name}</option>)}
                </select>}
                {r.coverage && <Coverage rows={r.coverage} />}
                <SelectTools available={!!r.total} />
              </div>
            )}
            <SelectTools available={!!r?.total} sticky />
            {results.error ? (
              <p role="alert">{results.error.message}</p>
            ) : !r ? (
              <p role="status">Loading releases…</p>
            ) : !r.total ? (
              <div className="nothing">
                {filtered ? (
                  'No matching metadata.'
                ) : tab === 'edition' ? (
                  <>
                    No matching stories for this day. <a href={navigate('all')}>Browse all releases</a>{' '}
                    or <a href={navigate('coverage')}>check coverage</a>.
                  </>
                ) : tab === 'saved' ? (
                  'Save a release to find it here.'
                ) : tab === 'watch' ? (
                  <>
                    No important stories yet.{' '}
                    <a className="link" href={navigate('all')}>
                      Browse all releases
                    </a>
                  </>
                ) : (
                  'No releases in this view.'
                )}
              </div>
            ) : tab !== 'edition' ? (
              <FittedRows stream anchor={anchor} offset={(page - 1) * 12} total={r.total}
                rows={r.items.map(group => story(group, false))}
                move={index => {
                  setAnchor(index)
                  setPage(Math.floor(index / 12) + 1)
                }} />
            ) : (
              <>
                <div
                  className="pageStories newspaper" 
                  data-front={page === 1 && r.items.length > 1}
                  onTouchStart={(e) => {
                    const t = e.touches[0]
                    start.current =
                      e.touches.length === 1 &&
                      t.clientX > 32 &&
                      t.clientX < window.innerWidth - 32 &&
                      !(e.target as Element).closest('button,select,input,a')
                        ? { x: t.clientX, y: t.clientY }
                        : null
                  }}
                  onTouchCancel={() => {
                    start.current = null
                  }}
                  onTouchEnd={(e) => {
                    const from = start.current
                    start.current = null
                    if (!from || e.touches.length || window.getSelection()?.toString()) return
                    const dx = e.changedTouches[0].clientX - from.x
                    const dy = e.changedTouches[0].clientY - from.y
                    if (Math.abs(dx) > 82 && Math.abs(dy) < 36) changePage(page + (dx < 0 ? 1 : -1))
                  }}
                >
                  {tab === 'edition' && page === 1 && r.items.length > 1 ? (
                    <>
                      <section className="editionFront" aria-label="Front page">
                        {story(r.items[0], true)}
                        <section className="issueRail" aria-label="In this edition">
                          <h2>In this edition <small>Oldest first</small></h2>
                          {r.items.slice(1, 6).map(group => story(group, false, true))}
                        </section>
                      </section>
                      {r.items.length > 6 && <div className="editionStoryColumns">{r.items.slice(6).map((group) => story(group, false))}</div>}
                    </>
                  ) : r.items.map((group, index) =>
                    story(group, tab === 'edition' && page === 1 && index === 0)
                  )}
                </div>
                <Pages page={page} size={12} total={r.total} set={changePage} />
                {page * 12 >= r.total && (
                  <div className="endMark">
                    <BookOpen aria-hidden="true" />
                    End of {edition ? 'edition' : 'results'}
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>
    </Selection>
  )
}
