import { useState } from 'react'
import {
  ArrowRight,
  FileText,
  Check,
  BookOpen,
  Paperclip,
  Link2,
  Search,
  NotebookPen,
  RotateCcw,
  GitPullRequest,
  Lightbulb,
  Columns3,
  CalendarDays,
  Table2,
  ChevronRight,
  History,
} from 'lucide-react'
import { Button } from './components/ui/button'
import { filterIssues, guideSteps, projectSteps, work } from './flows'

type Props = { step: number; setStep: (n: number) => void }
function Path({ step, setStep, steps }: Props & { steps: string[] }) {
  return (
    <div className="tour flex items-center justify-between gap-2">
      <div>
        <strong>Design preview</strong>
        <span> · Sample data only</span>
        <p aria-live="polite">
          {step + 1} of {steps.length} · {steps[step]}
        </p>
      </div>
      <Button variant="outline" size="sm" onClick={() => setStep(0)}>
        <RotateCcw />
        Reset
      </Button>
    </div>
  )
}
export function Guide({ step, setStep }: Props) {
  const [query, setQuery] = useState(''),
    [linked, setLinked] = useState(false),
    [selected, select] = useState(12)
  const item = filterIssues(String(selected))[0]
  const advance = () => setStep(step + 1)
  return (
    <>
      <Path
        steps={guideSteps}
        step={step}
        setStep={(n) => {
          setQuery('')
          setLinked(false)
          select(12)
          setStep(n)
        }}
      />
      <div className="crumb">
        Documents <ChevronRight /> Comics <ChevronRight /> X-Men
      </div>
      <div className="titleline">
        <h1>{linked ? 'Reading List' : 'Reading Guide'}</h1>
        {step >= 2 && (
          <Button size="sm" variant="outline" onClick={() => setLinked(!linked)}>
            <Link2 />
            {linked ? 'Reading Guide' : 'Reading List'}
          </Button>
        )}
      </div>
      {!step ? (
        <div className="empty">
          <BookOpen />
          <h2>This thread is empty</h2>
          <p>Add a sample page, a reading note and a reference file.</p>
          <Button onClick={advance}>
            Add sample content
            <ArrowRight />
          </Button>
        </div>
      ) : (
        <div className="samplegrid">
          <div className="box">
            <div className="row">
              <FileText />
              <div>
                <b>Issue guide</b>
                <small>
                  {step >= 2 ? 'Shared in 2 threads' : 'Primary page'} · v
                  {step === 6 ? 3 : step === 5 ? 2 : 1}
                </small>
              </div>
            </div>
            {step === 1 && (
              <Button onClick={advance}>
                <Link2 />
                Link to Reading List
              </Button>
            )}
            {step >= 2 && step <= 3 && (
              <>
                <label className="inputwrap">
                  <Search />
                  <input
                    aria-label="Search issues"
                    value={query}
                    placeholder="Find issue 12"
                    onChange={(e) => {
                      setQuery(e.target.value)
                      setStep(
                        e.target.value.trim() && filterIssues(e.target.value).some((i) => i.issue === 12)
                          ? 3
                          : 2
                      )
                    }}
                  />
                </label>
                <div className="issue-list">
                  {filterIssues(query).map((i) => (
                    <button
                      className="row"
                      key={i.issue}
                      onClick={() => {
                        select(i.issue)
                        setStep(4)
                      }}
                    >
                      <span>#{i.issue}</span>
                      {i.title}
                      <ChevronRight />
                    </button>
                  ))}
                  {!filterIssues(query).length && <p>No matching issue. Try 12.</p>}
                </div>
              </>
            )}
            {step >= 4 && (
              <>
                <h2>
                  #{item.issue} · {item.title}
                </h2>
                {step === 4 ? (
                  <>
                    <p>
                      Two editors changed this note from the same version. Both edits are still
                      available.
                    </p>
                    <div className="diff">
                      <p>
                        <b>Original</b> {item.note}
                      </p>
                      <p>
                        <b>Other session</b> Check the paperback edition.
                      </p>
                      <p>
                        <b>Your draft</b> Add a bookmark.
                      </p>
                    </div>
                    <div className="actions">
                      <Button onClick={advance}>Keep both edits</Button>
                      <Button variant="outline" onClick={() => setStep(query ? 3 : 2)}>
                        Back to results
                      </Button>
                    </div>
                  </>
                ) : (
                  <>
                    <p>{step === 5 ? 'Check the paperback edition. Add a bookmark.' : item.note}</p>
                    <h3 className="row">
                      <History />
                      Version history
                    </h3>
                    {step === 6 && (
                      <div className="row pass">
                        <Check />
                        v3 · Restored from v1
                      </div>
                    )}
                    <p>v2 · Combined both edits</p>
                    <p>v1 · {item.note}</p>
                    {step === 5 ? (
                      <Button variant="outline" onClick={advance}>
                        Restore v1
                      </Button>
                    ) : (
                      <p className="pass" role="status">
                        Both threads now show the restored note.
                      </p>
                    )}
                  </>
                )}
              </>
            )}
          </div>
          <aside>
            {!linked ? (
              <>
                <div className="box">
                  <h3 className="row">
                    <NotebookPen />
                    Reading note
                  </h3>
                  <p>Start with issue 10. Check the edition before buying.</p>
                </div>
                <div className="box">
                  <h3 className="row">
                    <Paperclip />
                    Reference file
                  </h3>
                  <a
                    className="link"
                    download="reading-order.txt"
                    href="data:text/plain,Sample%20reading%20order%3A%2010%2C%2011%2C%2012"
                  >
                    reading-order.txt
                  </a>
                </div>
              </>
            ) : (
              <div className="box">
                <h3>Shared page</h3>
                <p>The guide belongs to both threads. The note and attachment stay in Reading Guide.</p>
              </div>
            )}
          </aside>
        </div>
      )}
    </>
  )
}
const views = ['Table', 'Kanban', 'Calendar']
export function Planning({ step, setStep }: Props) {
  const [view, setView] = useState(0),
    [seen, mark] = useState<number[]>([0])
  const advance = () => setStep(step + 1)
  function choose(i: number) {
    setView(i)
    mark([...new Set([...seen, i])])
  }
  return (
    <>
      <Path
        steps={projectSteps}
        step={step}
        setStep={(n) => {
          setView(0)
          mark([0])
          setStep(n)
        }}
      />
      <div className="crumb">
        Projects <ChevronRight /> Argus
      </div>
      <div className="titleline">
        <h1>Roadmap review</h1>
        <span className="badge">Active · v{step === 5 ? 2 : 1}</span>
      </div>
      {step < 5 ? (
        <div className="samplegrid">
          <article className="box">
            <div className="row">
              <Lightbulb />
              <b>{step === 0 ? 'Source note' : 'Captured idea'}</b>
            </div>
            <h2>Resume reading where you left off</h2>
            <p>“I keep losing my place when I switch between a guide and my reading list.”</p>
            <small>Reading Guide · v1 · Reading note</small>
            {step === 1 && <p className="pass">Idea saved with its source.</p>}
            {step > 1 && (
              <div className="diff">
                <b>
                  {step === 3
                    ? 'Rejected · v1 unchanged'
                    : step === 4
                      ? 'Revised proposal'
                      : 'Proposed change'}
                </b>
                <p>Current scope · Index titles and filter by topic.</p>
                <p className="pass">+ Save reading position</p>
                {step < 4 ? <p>+ Sync across all devices</p> : <p>Deferred · Device sync</p>}
              </div>
            )}
            <div className="actions">
              <Button onClick={advance}>
                {projectSteps[step]}
                <ArrowRight />
              </Button>
            </div>
          </article>
          <aside className="box">
            <h3 className="row">
              <GitPullRequest />
              Approval history
            </h3>
            <p>v1 · 2 approved items</p>
            {step >= 3 && <p>Proposal rejected · Reduce initial scope</p>}
            {step === 4 && <p>Revision ready · 1 new item</p>}
          </aside>
        </div>
      ) : (
        <>
          <div className="tabs">
            {views.map((v, i) => {
              const Icon = [Table2, Columns3, CalendarDays][i]
              return (
                <Button
                  key={v}
                  variant={view === i ? 'default' : 'outline'}
                  aria-pressed={view === i}
                  onClick={() => choose(i)}
                >
                  <Icon />
                  {v}
                </Button>
              )
            })}
          </div>
          {view === 0 ? (
            <div className="box worktable">
              {work.map((w) => (
                <div className="row" key={w.id}>
                  <small>{w.id}</small>
                  <b>{w.title}</b>
                  <span>{w.state}</span>
                </div>
              ))}
            </div>
          ) : view === 1 ? (
            <div className="columns">
              {work
                .slice()
                .reverse()
                .map((w) => (
                  <div className="box" key={w.id}>
                    <small>{w.state}</small>
                    <p>
                      <b>{w.title}</b>
                    </p>
                    {w.id}
                  </div>
                ))}
            </div>
          ) : (
            <div className="box">
              <h3>February 2027</h3>
              <div className="days">
                {['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].map((d, i) => {
                  const record = work.find((w) => w.day === 8 + i)
                  return (
                    <div key={d}>
                      <small>
                        {d} {8 + i}
                      </small>
                      {record && (
                        <p>
                          <b>{record.id}</b>
                          <br />
                          {record.title}
                        </p>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )}
          <p className="row pass" role="status">
            <Check />
            {seen.length === 3
              ? 'PL-03 is visible in all three views.'
              : 'v2 approved · Find PL-03 in all three views.'}
          </p>
        </>
      )}
    </>
  )
}
