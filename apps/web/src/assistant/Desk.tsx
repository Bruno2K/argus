import { ResourceSelect, documentOptions } from '../components/ui/resource-picker'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Search, Plus, Check } from 'lucide-react'
import { api, type Catalog } from '../library/common'
import {
  Panel,
  Button,
  Preview,
  Sources,
  request,
  route,
  type Source,
  type Draft,
  type Save,
} from './shared'
type Turn = {
  question: string
  matches: { id: string; title: string; excerpt: string }[]
  shown: number
}
type Reading = {
  document: string
  version: number
  nextOffset: number | null
  passages: (Source & { text: string })[]
}
const blank: Draft = { kind: 'idea', title: '', text: '', rationale: '' }
export function Desk({ c, save, busy }: { c: Catalog; save: Save; busy: boolean }) {
  const [terms, setTerms] = useState(''),
    [turns, history] = useState<Turn[]>([]),
    [searching, wait] = useState(false),
    [error, fail] = useState('')
  const [doc, pick] = useState(''),
    [offset, page] = useState(0),
    [sources, setSources] = useState<Source[]>([])
  const [v, set] = useState(blank),
    [preview, show] = useState(false)
  const current = c.docs.find((x) => x.id === doc)
  const reading = useQuery({
    queryKey: ['assistant', 'passages', doc, current?.head, offset],
    enabled: !!current,
    queryFn: () => request<Reading>('read', { document: doc, version: current?.head, offset }),
  })
  async function search() {
    const question = terms.trim()
    if (!question || searching) return
    wait(true)
    fail('')
    try {
      const results = await api<{ id: string; excerpt: string }[]>(
        'search?q=' + encodeURIComponent(question)
      )
      // The full-text index tokenizes punctuation in imported document names.
      const hits = new Map(results.map((x) => [x.id, x.excerpt]))
      const docs = new Map(c.docs.map((d) => [d.id, d.title]))
      const literal = c.docs.filter((d) => d.title.toLowerCase().includes(question.toLowerCase()))
      const ids = new Set([...literal.map((d) => d.id), ...hits.keys()])
      const matches = Array.from(ids, (id) => ({
        id,
        title: docs.get(id) ?? 'Document',
        excerpt: hits.get(id) ?? 'Title match',
      }))
      history((old) => [{ question, matches, shown: 12 }, ...old].slice(0, 10))
      setTerms('')
    } catch (e) {
      fail((e as Error).message)
    } finally {
      wait(false)
    }
  }
  function select(id: string) {
    pick(id)
    page(0)
  }
  const valid = v.title.trim() && v.text.trim() && v.rationale.trim() && sources.length > 0
  return (
    <div className="aGrid">
      <Panel title="Conversation" action={<span className="pill">Manual mode</span>}>
        <p>
          No model configured. Search returns titles and passages from your library. Select context to
          write a proposal yourself.
        </p>
        <form
          className="aSearch"
          onSubmit={(e) => {
            e.preventDefault()
            search()
          }}
        >
          <input
            type="search"
            aria-label="Search the library"
            value={terms}
            maxLength={180}
            placeholder="Search by keyword or title"
            onChange={(e) => setTerms(e.target.value)}
          />
          <Button disabled={!terms.trim() || searching}>
            <Search />
            Search
          </Button>
        </form>
        {error && <p role="alert">{error}</p>}
        {turns.length > 0 && (
          <div className="aScroll" aria-live="polite">
            {turns.map((t, i) => (
              <details key={turns.length - i + '-' + t.question} open={!i}>
                <summary>You · {t.question}</summary>
                <small>
                  Library search · {Math.min(t.shown, t.matches.length)} of {t.matches.length}{' '}
                  {t.matches.length === 1 ? 'match' : 'matches'}
                </small>
                {!t.matches.length && <p>Try a different keyword or choose a document below.</p>}
                {t.matches.slice(0, t.shown).map((m) => (
                  <button
                    className="aPick"
                    key={m.id}
                    aria-pressed={doc === m.id}
                    onClick={() => select(m.id)}
                  >
                    <b>{m.title}</b>
                    <small className="clamp">{m.excerpt}</small>
                  </button>
                ))}
                {t.matches.length > t.shown && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      history((old) =>
                        old.map((turn) => (turn === t ? { ...turn, shown: turn.shown + 12 } : turn))
                      )
                    }
                  >
                    Show more matches
                  </Button>
                )}
              </details>
            ))}
          </div>
        )}
        <ResourceSelect
          label="Context document"
          value={doc}
          onChange={select}
          options={documentOptions(c.docs)}
          placeholder="Choose a published document"
        />
        {doc && !current && <p>Document unavailable.</p>}
        {current &&
          (reading.error ? (
            <p role="alert">{reading.error.message}</p>
          ) : reading.data ? (
            <div>
              <small>Passages · v{reading.data.version} · Select up to 12 across documents</small>
              <div className="aScroll" key={doc + offset}>
                {reading.data.passages.map((p) => {
                  const chosen = sources.some((x) => x.document === p.document && x.anchor === p.anchor)
                  return (
                    <button
                      key={p.anchor}
                      className="aPick"
                      disabled={!chosen && sources.length >= 12}
                      aria-pressed={chosen}
                      onClick={() => {
                        show(false)
                        setSources(
                          chosen
                            ? sources.filter((x) => x.document !== p.document || x.anchor !== p.anchor)
                            : [...sources, { ...p, excerpt: p.text.slice(0, 700) }]
                        )
                      }}
                    >
                      {chosen ? <Check /> : <Plus />}
                      <span>{p.text.slice(0, 400) || 'Empty passage'}</span>
                    </button>
                  )
                })}
              </div>
              <div className="bar">
                {offset > 0 && (
                  <button className="link" onClick={() => page(offset - 30)}>
                    Previous passages
                  </button>
                )}
                {reading.data.nextOffset !== null && (
                  <button className="link" onClick={() => page(reading.data.nextOffset!)}>
                    Next passages
                  </button>
                )}
              </div>
            </div>
          ) : (
            <p role="status">Loading passages…</p>
          ))}
      </Panel>
      <Panel
        title={preview ? 'Preview' : 'Manual proposal'}
        action={
          <a
            className="link"
            target="_blank"
            rel="noopener noreferrer"
            href={doc ? '#/documents?doc=' + doc : '#/documents'}
          >
            Open Documents
          </a>
        }
      >
        {preview ? (
          <>
            <Preview value={v} sources={sources} />
            <div className="bar">
              <Button variant="outline" onClick={() => show(false)}>
                Edit
              </Button>
              <Button
                disabled={busy}
                onClick={() =>
                  save(
                    'propose',
                    {
                      ...v,
                      sources: sources.map(({ document, version, anchor }) => ({
                        document,
                        version,
                        anchor,
                      })),
                    },
                    () => {
                      show(false)
                      set(blank)
                      setSources([])
                      location.hash = route('queue')
                    }
                  )
                }
              >
                Send for review
              </Button>
            </div>
          </>
        ) : (
          <>
            <p>
              {sources.length ? 'Citations open in a new tab.' : 'Select a passage to cite it here.'}
            </p>
            <Sources sources={sources} remove={(p) => setSources(sources.filter((x) => x !== p))} />
            <label className="aLabel">
              Proposal type
              <select
                value={v.kind}
                onChange={(e) => set({ ...v, kind: e.target.value as Draft['kind'] })}
              >
                <option value="idea">New idea</option>
                <option value="append">Add a paragraph to the first source</option>
              </select>
            </label>
            <label className="aLabel">
              Title
              <input
                maxLength={160}
                value={v.title}
                onChange={(e) => set({ ...v, title: e.target.value })}
              />
            </label>
            <label className="aLabel">
              {v.kind === 'idea' ? 'Idea' : 'New paragraph'}
              <textarea
                rows={4}
                maxLength={8800}
                value={v.text}
                onChange={(e) => set({ ...v, text: e.target.value })}
              />
            </label>
            <label className="aLabel">
              Rationale
              <textarea
                rows={2}
                maxLength={3000}
                value={v.rationale}
                onChange={(e) => set({ ...v, rationale: e.target.value })}
              />
            </label>
            <Button disabled={!valid} onClick={() => show(true)}>
              Preview change
            </Button>
          </>
        )}
      </Panel>
    </div>
  )
}
