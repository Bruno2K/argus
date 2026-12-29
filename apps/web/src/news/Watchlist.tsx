import { Thumbnail } from './Thumbnail'
import { createContext, useContext, useState, type ReactNode } from 'react'
import { Star, ListChecks, Lightbulb, X, Check } from 'lucide-react'
import { headline, NewsPanel, PanelClose, Button, Sheet, useNews, stamp, type Entry, type Form } from './shared'
const Selected = createContext<{
  stories?: Entry[]
  choose: (v?: Entry[]) => void
  created: boolean
  finish: () => void
}>(null!)
export function Selection({ children }: { children: ReactNode }) {
  const [stories, choose] = useState<Entry[]>()
  const [created, set] = useState(false)
  return (
    <Selected.Provider
      value={{
        stories,
        choose,
        created,
        finish: () => {
          choose(undefined)
          set(true)
        },
      }}
    >
      {children}
    </Selected.Provider>
  )
}
export function SelectTools({ available, sticky = false }: { available: boolean; sticky?: boolean }) {
  const { stories, choose, created, finish } = useContext(Selected)
  const { open } = useNews()
  if (sticky !== !!stories) return null
  if (!stories)
    return available || created ? (
      <div className="actions storySelect">
        {available && (
          <button type="button" className="deskButton startPicking" onClick={() => choose([])}>
            <ListChecks />
            Select stories
          </button>
        )}
        {created && (
          <>
            <a className="link" href="#/projects?tab=Ideas">
              Open Ideas
            </a>
            <a className="link" href="#/projects?tab=Plans">
              Plans
            </a>
          </>
        )}
      </div>
    ) : null
  return (
    <div className="actions storySelect picking">
      {stories.length ? (
        <NewsPanel title="Selected stories" trigger={<><ListChecks />{stories.length} of 12</>}
          footer={<PanelClose asChild><Button>Continue selecting</Button></PanelClose>}>
          <ol className="newsPinnedStories reviewPicks">
            {stories.map(item => <li key={item.item}>
              <span className="newsMedia"><Thumbnail id={item.id} publisher={item.name} credit={item.credit} fallback permitted={!!(item.credit || item.publisherPreview)} /></span>
              <span>{headline(item.data.title)}<small>{item.name}</small></span>
              <button aria-label={'Remove ' + headline(item.data.title)} onClick={() => choose(stories.filter(o => o.item !== item.item))}><X /></button>
            </li>)}
          </ol>
        </NewsPanel>
      ) : <span role="status">Pick up to 12 stories</span>}
      <button className="link cancelPicks" aria-label="Cancel selection" onClick={() => choose(undefined)}>
        <X /><span>Cancel</span>
      </button>
      <Button
        disabled={!stories.length}
        onClick={() => open({ type: 'combine', stories, done: finish })}
      >
        <Lightbulb />Create idea
      </Button>
    </div>
  )
}
export function StarControl({ entry: x }: { entry: Entry }) {
  const { stories, choose } = useContext(Selected)
  const selected = stories?.some((o) => o.item === x.item)
  return stories ? (
    <label className="newsCheck storyPick">
      <input
        type="checkbox"
        aria-label={'Select ' + headline(x.data.title)}
        disabled={!x.data.url || (!selected && stories.length >= 12)}
        checked={!!selected}
        onChange={() => choose(selected ? stories.filter((o) => o.item !== x.item) : [...stories, x])}
      />
      <span className="pickBox">{selected && <Check />}</span>
      {selected ? 'Selected' : x.data.url ? 'Select' : 'No link'}
    </label>
  ) : <WatchButton entry={x} />
}

export function WatchButton({ entry: x }: { entry: Entry }) {
  const { busy, save } = useNews()
  const label = x.important ? 'Remove from Watchlist' : 'Mark important'
  return (
    <button
      className="storyStar"
      aria-pressed={x.important}
      disabled={busy}
      aria-label={label}
      title={label}
      onClick={() =>
        save(
          'mark',
          { observation: x.id, important: !x.important, base: x.watchVersion },
          x.important ? 'Removed from Watchlist.' : 'Marked important in Watchlist.'
        )
      }
    >
      <Star aria-hidden="true" fill={x.important ? 'currentColor' : 'none'} />
      <span>{x.important ? 'Starred' : 'Watchlist'}</span>
    </button>
  )
}
export function Motivation({ entry: x }: { entry: Entry }) {
  const { busy, save } = useNews()
  const [reason, set] = useState(x.watchReason || '')
  return (
    <details className="line" open={x.important}>
      <summary>
        {x.important ? 'On Watchlist · ' + stamp(x.watchDate!) : 'Mark important with a reason'}
      </summary>
      <label>
        Why it matters (optional)
        <textarea rows={2} maxLength={360} value={reason} onChange={(e) => set(e.target.value)} />
      </label>
      <Button
        variant="outline"
        disabled={busy || (x.important && reason === x.watchReason)}
        onClick={() =>
          save(
            'mark',
            {
              observation: x.important ? x.watchObservation : x.id,
              base: x.watchVersion,
              important: true,
              reason,
            },
            'Watchlist updated.'
          )
        }
      >
        {x.important ? 'Update reason' : 'Add to Watchlist'}
      </Button>
    </details>
  )
}
export function Compose({ stories, done }: Extract<Form, { type: 'combine' }>) {
  const { busy, save } = useNews()
  const [title, set] = useState('')
  const [note, write] = useState('')
  const [requestId] = useState(() => crypto.randomUUID())
  return (
    <Sheet title="Create an idea" cancelable footer={
      <Button
        disabled={busy || !title.trim()}
        onClick={() =>
          save(
            'combine',
            { title, note, requestId, sources: stories.map((x) => ({ observation: x.id })) },
            'Idea captured with source references.',
            done
          )
        }
      >
        <Lightbulb />Create idea
      </Button>
    }>
      <label>
        Idea title
        <input placeholder="What connects these stories?" value={title} maxLength={160} onChange={(e) => set(e.target.value)} />
      </label>
      <label>
        Context (optional)
        <textarea rows={4} maxLength={2000} value={note} onChange={(e) => write(e.target.value)} />
      </label>
      <h3 className="ideaSourcesTitle">Linked stories · {stories.length}</h3>
      <ol className="newsPinnedStories">
        {stories.map((x) => (
          <li key={x.item}>
            <span className="newsMedia"><Thumbnail id={x.id} publisher={x.name} credit={x.credit} fallback permitted={!!(x.credit || x.publisherPreview)} /></span>
            <span>{headline(x.data.title)}<small>{x.name}</small></span>
          </li>
        ))}
      </ol>
      <p>
        Each story is filed once in Newsletters and pinned to the idea. Bookmarks and Watchlist stay as
        they are. You can make a plan later in Ideas.
      </p>
    </Sheet>
  )
}
