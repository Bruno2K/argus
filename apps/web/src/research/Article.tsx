import { useEffect, useState } from 'react'
import { ArrowUp, ArrowLeft, Clock3, List, Download } from 'lucide-react'
import { formatDay, type Event, type Report } from './model'
function move(id: string) {
  const el = document.getElementById(id)
  if (el) {
    el.focus({ preventScroll: true })
    el.scrollIntoView({ block: 'start' })
  }
}
function Contents({ items }: { items: string[] }) {
  const [current, set] = useState(0)
  useEffect(() => {
    function update() {
      let active = 0
      items.forEach((_, i) => {
        if ((document.getElementById('part' + i)?.getBoundingClientRect().top ?? Infinity) < 140)
          active = i
      })
      if (
        window.scrollY > 0 &&
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2
      ) {
        const focused = document.activeElement?.id
        active = focused?.startsWith('part') ? Number(focused.slice(4)) : items.length - 1
      }
      set(active)
    }
    update()
    window.addEventListener('scroll', update, { passive: true })
    return () => window.removeEventListener('scroll', update)
  }, [items])
  return (
    <aside className="rToc">
      <div className="rKicker">
        <List size={16} />
        In this report
      </div>
      <select
        aria-label="Jump to section"
        value={current}
        onChange={(e) => {
          set(Number(e.target.value))
          move('part' + e.target.value)
        }}
      >
        {items.map((t, i) => (
          <option value={i} key={i}>
            {t}
          </option>
        ))}
      </select>
      <nav aria-label="Report sections">
        {items.map((t, i) => (
          <button
            key={i}
            aria-current={i === current ? 'location' : undefined}
            onClick={() => {
              set(i)
              move('part' + i)
            }}
          >
            {t}
          </button>
        ))}
      </nav>
      <button className="rTop" onClick={() => move('reportTop')}>
        <ArrowUp size={15} />
        Top
      </button>
    </aside>
  )
}
export function Evidence({ d }: { d: Report }) {
  return (
    <div className="rEvidence">
      {d.refs.map((x, i) => (
        <div className="rSource" key={x.link} id={'ref' + (i + 1)} tabIndex={-1}>
          <span>[{i + 1}]</span>
          <div>
            <a href={x.link}>
              {x.title} · v{x.version}
            </a>
            <p>{x.note}</p>
            <div className="rTools">
              {x.observation && (
                <a href={'#/newsletters?tab=story&id=' + x.observation}>Original story &amp; analysis</a>
              )}
              {x.url && (
                <a href={x.url} target="_blank" rel="noreferrer">
                  Publisher ↗
                </a>
              )}
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}
export function Claims({ d }: { d: Report }) {
  return (
    <>
      {d.claims.map((c, i) => (
        <p key={i}>
          {c.text}{' '}
          <sup>
            <a href={d.refs[c.ref - 1].link}>[{c.ref}]</a>
          </sup>
        </p>
      ))}
    </>
  )
}
export function Article({ event }: { event: Event }) {
  const { data: d, seq, report } = event
  const a = d.narrative
  const [back, setBack] = useState<HTMLButtonElement>()
  const total = [
    a?.summary,
    ...(a ? a.sections.flatMap((s) => s.paragraphs.map((p) => p.text)) : d.claims.map((c) => c.text)),
    d.conflicts,
    d.limitations,
    d.conclusion,
  ]
    .join(' ')
    .trim()
    .split(/\s+/).length
  const parts = [
    ...(a ? ['Summary', ...a.sections.map((x) => x.heading)] : ['Findings']),
    'Conflicting evidence',
    'Limitations',
    'Conclusion',
    'Sources',
  ]
  const title = a?.title || d.question
  function heading(i: number) {
    return (
      <h2 tabIndex={-1} id={'part' + i}>
        {parts[i]}
      </h2>
    )
  }
  const offset = parts.length - 4
  return (
    <>
      <div className="rMast" id="reportTop" tabIndex={-1}>
        <div className="rKicker">{d.topic}</div>
        <h1 className={title.length > 115 ? 'longTitle' : ''}>{title}</h1>
        {a && <p className="rDeck">{a.deck}</p>}
        <div className="rMeta">
          <a href={'#/documents?folder=' + d.thread}>{formatDay(d.day)}</a>
          <span>·</span>
          <Clock3 size={14} />
          {Math.max(1, Math.ceil(total / 210))} min read<span>·</span>
          <button onClick={() => move('part' + (parts.length - 1))}>
            {d.refs.length} {d.refs.length === 1 ? 'source' : 'sources'}
          </button>
          <span>·</span>
          {d.approved ? 'Approved v' + d.approved : 'Draft v' + seq}
          {d.approved && (
            <a className="rTools" href={'/api/research/' + report + '/' + d.approved + '/pdf'}>
              <Download size={15} />
              PDF
            </a>
          )}
        </div>
      </div>
      <div className="rColumns">
        <Contents items={parts} />
        <article className="rArticle">
          {a ? (
            <>
              {heading(0)}
              <p className="rAbstract">{a.summary}</p>
              {a.sections.map((s, i) => (
                <div key={i}>
                  {heading(i + 1)}
                  {s.paragraphs.map((p, j) => (
                    <div key={j} className={p.label ? 'rMoment' : ''}>
                      {p.label && <strong>{p.label}</strong>}
                      <p>
                        {p.text}
                        {p.refs.map((n) => (
                          <sup key={n}>
                            <button
                              title={d.refs[n - 1].title}
                              aria-label={'Source ' + n}
                              onClick={(e) => {
                                setBack(e.currentTarget)
                                move('ref' + n)
                              }}
                            >
                              [{n}]
                            </button>
                          </sup>
                        ))}
                      </p>
                    </div>
                  ))}
                </div>
              ))}
            </>
          ) : (
            <>
              {heading(0)}
              <Claims d={d} />
            </>
          )}
          {heading(offset)}
          <p>{d.conflicts}</p>
          {heading(offset + 1)}
          <p>{d.limitations}</p>
          {heading(offset + 2)}
          <p>{d.conclusion}</p>
          {heading(offset + 3)}
          {back && (
            <button
              className="rReturn"
              onClick={() => {
                back.focus({ preventScroll: true })
                back.scrollIntoView({ block: 'center' })
                setBack(undefined)
              }}
            >
              <ArrowLeft size={15} />
              Return to passage
            </button>
          )}
          <Evidence d={d} />
          {d.idea && (
            <a className="rIdea" href={'#/projects?tab=Ideas&id=' + d.idea}>
              Open proposed idea
            </a>
          )}
          <button className="rTop" onClick={() => move('reportTop')}>
            <ArrowUp size={15} />
            Back to top
          </button>
        </article>
      </div>
    </>
  )
}
