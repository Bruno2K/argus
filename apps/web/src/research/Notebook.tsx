import { useState } from 'react'
import { ArrowUpRight, Plus, Search, BookOpen } from 'lucide-react'
import { Button } from '../components/ui/button'
import { formatDay, link, type Index } from './model'
export function Notebook({
  rows,
  thread,
  related,
}: {
  rows: Index['rows']
  thread?: string
  related: boolean
}) {
  const [filter, setFilter] = useState('')
  const [topic, setTopic] = useState('')
  const topics = [...new Set(rows.map((x) => x.topic))]
  const matches = rows.filter(
    (r) =>
      (!topic || r.topic === topic) &&
      [r.question, r.title, r.preview, r.topic]
        .join(' ')
        .toLocaleLowerCase()
        .includes(filter.trim().toLocaleLowerCase())
  )
  if (related && !rows.length) return null
  return (
    <div className={related ? 'notebook relatedNotebook' : 'notebook'}>
      {related ? (
        <h2>Related reports</h2>
      ) : (
        <>
          <div className="rBar">
            <h1>{thread ? 'Thread reports' : 'Research'}</h1>
            <div className="rTools">
              <a href="#/research?adoption=1">Import preview</a>
              <Button asChild>
                <a href="#/research?new=1">
                  <Plus size={17} />
                  New request
                </a>
              </Button>
            </div>
          </div>
          {rows.length > 0 && (
            <div className="rFilters">
              <label>
                <Search size={17} />
                <input
                  type="search"
                  aria-label="Search reports"
                  placeholder="Search reports"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                />
              </label>
              {topics.length > 1 && (
                <select aria-label="Topic" value={topic} onChange={(e) => setTopic(e.target.value)}>
                  <option value="">All topics</option>
                  {topics.map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
              )}
            </div>
          )}
        </>
      )}
      {!matches.length &&
        (rows.length ? (
          <p role="status">No reports match these filters.</p>
        ) : (
          <div className="rEmpty">
            <BookOpen size={28} />
            <h2>Start with a question</h2>
            <p>Choose a document, a passage or a saved story as your first source.</p>
          </div>
        ))}
      {!related && !!matches.length && <p className="reportCount">{matches.length} {matches.length === 1 ? 'report' : 'reports'}</p>}
      <div className="reportShelf">
      {matches.map((x) => (
        <a className="rEntry" key={x.report} href={link(x.report)}>
          <div>
            <div className="rKicker">{x.topic}</div>
            <h2>{x.title || x.question}</h2>
            {(x.preview || x.title && x.title !== x.question) && <p>{x.preview || x.question}</p>}
            <div className="rMeta">
              {formatDay(x.day)} <span>·</span> {x.sources} {x.sources === 1 ? 'source' : 'sources'}{' '}
              <span>·</span>{' '}
              {x.pending ? 'Review requested' : x.approved ? 'Approved v' + x.approved : 'Draft'}
            </div>
          </div>
          <ArrowUpRight size={21} />
        </a>
      ))}
      </div>
    </div>
  )
}
