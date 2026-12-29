import { useState } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { go, Pages, Pins, stamp, useNav, useP, type Plan } from './shared'

const pageSize = 8
const normalize = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()

// Only the highest edition of each plan contributes links. Never infer a
// conversion from an earlier edition, title or project association.
export function plansByIdea(editions: Plan[]) {
  const current = new Map<string, Plan>()
  for (const p of editions) {
    if ((current.get(p.plan)?.version ?? 0) < p.version) current.set(p.plan, p)
  }
  const links = new Map<string, Plan[]>()
  for (const p of current.values()) {
    for (const id of new Set(p.ideas)) {
      const plans = links.get(id) ?? []
      plans.push(p)
      links.set(id, plans)
    }
  }
  return links
}

export function Ideas() {
  const { d, r } = useP()
  const { open } = useNav()
  const [query, search] = useState(d.ideas.find((x) => x.id === r.id)?.title || '')
  const [page, setPage] = useState(1)
  const links = plansByIdea(d.plans)
  const converted = r.view === 'converted' || (!!r.id && links.has(r.id))
  const count = d.ideas.filter((idea) => links.has(idea.id)).length
  const needle = normalize(query)
  const matches = d.ideas.filter((idea) => {
    const plans = links.get(idea.id)
    if (Boolean(plans) !== converted) return false
    return (
      !needle ||
      [
        idea.title,
        idea.note,
        ...idea.pins.map((p) => p.title),
        ...(plans ?? []).map((p) => p.fields.Title),
      ].some((text) => text && normalize(text).includes(needle))
    )
  })
  const current = Math.min(page, Math.max(1, Math.ceil(matches.length / pageSize)))
  const show = (archive: boolean) => go({ tab: 'Ideas', view: archive ? 'converted' : '' })
  return (
    <>
      <div className="pfilters">
        <div className="switch" role="group" aria-label="Idea views">
          <button aria-pressed={!converted} onClick={() => show(false)}>
            Inbox · {d.ideas.length - count}
          </button>
          <button aria-pressed={converted} onClick={() => show(true)}>
            Converted · {count}
          </button>
        </div>
        <div className="psearch">
          <input
            type="search"
            aria-label="Search ideas"
            placeholder={converted ? 'Search ideas, sources or plans…' : 'Search ideas or sources…'}
            value={query}
            onChange={(e) => {
              search(e.target.value)
              setPage(1)
            }}
          />
        </div>
      </div>
      {!matches.length ? (
        <div className="nothing" role="status">
          {needle ? (
            <>
              <h3>No matching ideas</h3>
              <button className="link" onClick={() => search('')}>
                Clear search
              </button>
            </>
          ) : converted ? (
            <>
              <h3>No converted ideas yet</h3>
              <p>Ideas move here when you include them in a plan.</p>
            </>
          ) : count ? (
            <>
              <h3>Every idea has a plan</h3>
              <p>New ideas will appear here until you add them to a plan.</p>
              <button className="link" onClick={() => show(true)}>
                View converted ideas <ArrowUpRight />
              </button>
            </>
          ) : (
            <p>Capture an idea on its own or pin passages from Documents.</p>
          )}
        </div>
      ) : (
        <div className="deck">
          {matches.slice((current - 1) * pageSize, current * pageSize).map((idea) => (
            <section key={idea.id} className="panel">
              <div className="bar">
                <h3>{idea.title}</h3>
                <small>{stamp(idea.created)}</small>
              </div>
              {converted && (
                <div className="flow">
                  <small className="eyeline">Linked plans</small>
                  {links.get(idea.id)?.map((plan) => (
                    <button className="link" key={plan.plan} onClick={() => open('planView', plan.id)}>
                      {plan.fields.Title} <ArrowUpRight />
                    </button>
                  ))}
                </div>
              )}
              <p>{idea.note}</p>
              <Pins pins={idea.pins} />
              <button className="link" onClick={() => open('plan', '', { source: idea.id })}>
                {converted ? 'Start another plan' : 'Start a plan'} →
              </button>
            </section>
          ))}
        </div>
      )}
      <Pages total={matches.length} page={current} set={setPage} size={pageSize} />
    </>
  )
}
