import { useQuery } from '@tanstack/react-query'
import { Search, ArrowUpRight, ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from './components/ui/button'
import { Failure, useRoute, url } from './library/common'

const kinds = [
  'Document',
  'Collection',
  'Topic',
  'Thread',
  'Story',
  'Research',
  'Idea',
  'Plan',
  'Project',
]
type Result = {
  id: string
  kind: string
  title: string
  context: string
  day: string
  match: string
  href: string
  tags: string[]
}

export function searchPath(values: Record<string, string> = {}) {
  const query = new URLSearchParams(Object.entries(values).filter(([, v]) => v))
  return '#/search' + (query.size ? '?' + query : '')
}

export function WorkspaceSearch({ workspace }: { workspace: string }) {
  const r = useRoute()
  const page = Math.min(100, Math.max(1, Math.floor(Number(r.page)) || 1))
  const filters = {
    q: r.q?.trim() || '',
    kind: r.kind || '',
    tag: r.tag || '',
    from: r.from || '',
    to: r.to || '',
  }
  const params = new URLSearchParams({ ...filters, page: String(page) })
  const results = useQuery({
    queryKey: ['workspaceSearch', workspace, params.toString()],
    queryFn: async ({ signal }): Promise<{ rows: Result[]; more: boolean }> => {
      const response = await fetch('/api/workspace-search?' + params, { signal, cache: 'no-store' })
      if (!response.ok) {
        const error = await response.json().catch(() => ({}))
        throw new Failure(
          response.status,
          response.status === 401
            ? 'Your session ended. Sign in again.'
            : response.status === 403
              ? 'Search is unavailable for this session.'
              : response.status < 500 && typeof error.message === 'string'
                ? error.message
                : 'Search is unavailable. Try again.'
        )
      }
      return response.json()
    },
    enabled: !!filters.q,
    staleTime: 0,
    gcTime: 0,
  })
  return (
    <section className="workspaceSearch">
      <h1>Search workspace</h1>
      <form
        role="search"
        key={params.toString()}
        onSubmit={(e) => {
          e.preventDefault()
          const fields = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>
          location.hash = searchPath({ ...fields, q: fields.q.trim(), tag: fields.tag.trim() })
        }}
      >
        <label className="workspaceSearchText">
          Search records
          <span className="inputwrap">
            <Search aria-hidden="true" />
            <input
              name="q"
              type="search"
              required
              maxLength={180}
              defaultValue={filters.q}
              placeholder="Search titles, tags and passages…"
            />
          </span>
        </label>
        <div className="workspaceSearchFilters">
          <label>
            Type
            <select name="kind" defaultValue={filters.kind}>
              <option value="">All types</option>
              {kinds.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
          <label>
            Document tag
            <input name="tag" maxLength={40} defaultValue={filters.tag} placeholder="Any tag" />
          </label>
          <label>
            From
            <input name="from" type="date" defaultValue={filters.from} />
          </label>
          <label>
            Through
            <input name="to" type="date" defaultValue={filters.to} />
          </label>
        </div>
        <div className="actions">
          <Button>Search</Button>
          {Object.values(filters).some(Boolean) && <a href={searchPath()}>Clear</a>}
          <a href={url({ q: filters.q, tag: filters.tag, from: filters.from, to: filters.to })}>
            Search within Documents
          </a>
        </div>
      </form>
      {!filters.q && <p role="status">Enter a title, subject or passage to start.</p>}
      {filters.q && results.isFetching && <p role="status">Searching…</p>}
      {results.error && (
        <div className="searchNotice">
          <p role="alert">{results.error.message}</p>
          {(!(results.error instanceof Failure) || results.error.status >= 500) && (
            <Button variant="outline" onClick={() => results.refetch()}>
              Retry
            </Button>
          )}
        </div>
      )}
      {results.isSuccess && !results.isFetching && (
        <div>
          <p role="status">
            {results.data.rows.length
              ? 'Results for “' + filters.q + '” · Page ' + page
              : 'No matches for “' + filters.q + '”. Try fewer words or clear a filter.'}
          </p>
          <ul className="searchResults">
            {results.data.rows.map((row) => (
              <li key={row.kind + row.id}>
                <a
                  className="searchResult"
                  href={
                    row.kind === 'Document'
                      ? row.href +
                        '&findBack=' +
                        encodeURIComponent(searchPath({ ...filters, page: String(page) }))
                      : row.href
                  }
                >
                  <div>
                    <small>{[row.kind, row.context, row.day].filter(Boolean).join(' · ')}</small>
                    <strong>{row.title}</strong>
                    <small>{[row.match, ...row.tags.slice(0, 4).map((t) => '#' + t)].join(' · ')}</small>
                  </div>
                  <ArrowUpRight size={17} aria-hidden="true" />
                </a>
              </li>
            ))}
          </ul>
          {(page > 1 || results.data.more) && (
            <nav aria-label="Search result pages" className="actions">
              {page > 1 && (
                <Button variant="outline" asChild>
                  <a href={searchPath({ ...filters, page: String(page - 1) })}>
                    <ChevronLeft />
                    Previous
                  </a>
                </Button>
              )}
              {results.data.more && (
                <Button variant="outline" asChild>
                  <a href={searchPath({ ...filters, page: String(page + 1) })}>
                    Next
                    <ChevronRight />
                  </a>
                </Button>
              )}
            </nav>
          )}
        </div>
      )}
    </section>
  )
}
