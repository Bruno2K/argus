import {
  Bookmark,
  BookOpen,
  Cpu,
  Drama,
  Ellipsis, ChevronRight,
  Gamepad2,
  Globe,
  History,
  Microscope,
  Newspaper,
  PlayCircle,
  MapPin,
} from 'lucide-react'
import { SourceThumbnail, Thumbnail } from './Thumbnail'

import { StarControl, Motivation, WatchButton } from './Watchlist'
import { headline, External, Sheet, stamp, useNews, navigate, type StoryForm, type Entry } from './shared'
import { url } from '../library/common'

const sections = {
  'World & Brazil': ['world', Globe],
  Technology: ['tech', Cpu],
  Culture: ['culture', Drama],
  Games: ['games', Gamepad2],
  Research: ['research', Microscope],
} as const

type Story = Omit<StoryForm, 'type'>

function useStory({ rows, edition }: Story) {
  const news = useNews()
  const x = rows[0]
  const act = (action: string, message = 'Reading state saved.') =>
    news.save('act', { id: x.id, action, edition: edition?.id }, message)
  return { ...news, x, m: x.data, act, active: edition?.position === x.item }
}

function Estimate({ estimate }: { estimate: NonNullable<Entry['editorial']> }) {
  return (
    <details className="estimate">
      <summary aria-label={estimate.size + ' · Why this size?'}>{estimate.size} · Why?</summary>
      <p>{estimate.reasons.join(' · ')}</p>
      <small>
        Estimated from source rules, metadata and age when you opened this list. Bookmark and star
        choices stay separate.
      </small>
    </details>
  )
}

function SaveStory(props: Story) {
  const { x, busy, act } = useStory(props)
  return (
    <button
      aria-label={x.saved ? 'Remove bookmark' : 'Save'}
      aria-pressed={x.saved}
      title={x.saved ? 'Remove bookmark' : 'Save'}
      disabled={busy}
      onClick={() =>
        act(x.saved ? 'unsave' : 'save', x.saved ? 'Bookmark removed.' : 'Added to Saved.')
      }
    >
      <Bookmark fill={x.saved ? 'currentColor' : 'none'} />
      <span>{x.saved ? 'Saved' : 'Save'}</span>
    </button>
  )
}
function ReadingState(props: Story) {
  const { x, busy, act } = useStory(props)
  return (
    <select
      aria-label="Reading state"
      disabled={busy}
      value={x.state}
      onChange={(e) => act(e.target.value)}
    >
      {['Unread', 'Read', 'Watched', 'Skipped'].map((k) => (
        <option key={k}>{k}</option>
      ))}
    </select>
  )
}
export function EntryRow(props: Story & { lead: boolean; rail?: boolean; compact?: boolean; detail?: boolean; returnTo?: string; newspaper?: boolean }) {
  const { rows, history, edition, lead } = props
  const { x, m, active, open } = useStory(props)
  const [tone, Icon] = Object.hasOwn(sections, x.topic)
    ? sections[x.topic as keyof typeof sections]
    : (['other', Newspaper] as const)
  const title = headline(m.title)
  const storyPath = navigate('story', x.id) + (props.returnTo ? '&back=' + encodeURIComponent(props.returnTo) : '')
  const video = m.url?.startsWith('https://www.youtube.com/watch?')
  const time =
    m.published &&
    new Date(m.published).toLocaleString('en-US', {
      timeZone: edition?.zone,
      hour: 'numeric',
      minute: '2-digit',
      ...(edition ? {} : { month: 'short', day: 'numeric' }),
    })
  return (
    <article
      className={lead ? 'story leadStory' : 'story'}
      data-rail={props.rail || undefined}
      data-tone={tone}
      data-size={x.editorial?.size}
      id={'news-' + x.id}
      aria-labelledby={'title-' + x.id}
      tabIndex={-1}
    >
      <div className="sectionName">
        <Icon aria-hidden="true" />
        {x.topic}
        {active && (
          <span>
            <MapPin aria-hidden="true" />
            Reading position
          </span>
        )}

      </div>
      <div className="storyBody">
        <div className="newsMedia">
          <Thumbnail id={x.id} credit={x.credit} publisher={x.name} explain={props.detail}
            fallback permitted={!!(x.credit || x.publisherPreview)} />
        </div>
        <h3 id={'title-' + x.id}>
          {props.newspaper ? <a className="internalStory" href={storyPath}>{title}</a> : m.url ? (
            <a
              href={m.url}
              aria-label={title + ' (opens original in a new tab)'}
              target="_blank"
              rel="noopener noreferrer"
              referrerPolicy="no-referrer"
            >
              {title}
            </a>
          ) : (
            title
          )}
        </h3>
        {m.description && x.editorial?.size !== 'Brief' && (
          <p className="storyText">
            <small>{x.mode === 'Manual' ? 'Owner note' : 'Publisher description'} · </small>
            {m.description}
          </p>
        )}
      </div>
      {!props.compact && x.important && x.watchReason && <p className="whyStory">{x.watchReason}</p>}
      {history && (
        <p>
          {x.reason} · Observed {stamp(x.observed)} · v{x.version}
        </p>
      )}
      <div className="storyFoot">
        <div className="byline">
          {video && <PlayCircle aria-label="Video" />}
          <b>{x.name}</b>
          {rows.length > 1 && <span>+{rows.length - 1}</span>}
          {time ? <time dateTime={m.published!}>{time}</time> : 'Undated'}
        </div>
        <div className="storyTools">
        {!props.detail && !props.newspaper && (
          <a
            aria-label="Story & analysis" title="Story & analysis"
            className="storyMore link"
            href={storyPath}
          >
            <span>Story &amp; analysis</span> <BookOpen aria-hidden="true" />
          </a>
        )}
          <SaveStory {...props} />
          <StarControl entry={x} />
          {!props.newspaper && !props.compact && <ReadingState {...props} />}
          <button
            aria-label="Sources and library actions"
            title="Sources and library actions"
            aria-haspopup="dialog"
            onClick={() => open({ type: 'story', rows, history, edition })}
          >
            {props.rail ? <ChevronRight /> : <><Ellipsis /><span>More</span></>}
          </button>
        </div>
      </div>
    </article>
  )
}

export function StoryActions(props: StoryForm) {
  const { rows, edition, history } = props
  const { busy, open, save, x, m, act } = useStory(props)
  return (
    <Sheet title="Sources and library actions">
      <h3>{m.title || 'Untitled release'}</h3>
      <small>{x.topic}</small>
      {m.description && <p>{m.description}</p>}
      {edition && (
        <button
          className="link"
          disabled={busy}
          onClick={() => act('Resume here', 'Reading position saved.')}
        >
          <MapPin /> Resume here
        </button>
      )}
      <div className="actions storyTools">
        <SaveStory {...props} /><WatchButton entry={x} /><ReadingState {...props} />
        {x.editorial && <Estimate estimate={x.editorial} />}
      </div>
      <Motivation entry={x} />
      {rows.map((o) => (
        <div className="line" key={o.id}>
          <SourceThumbnail publisher={o.name} />
          <b>
            {o.name} · policy v{o.version}
          </b>
          <p>
            {o.reason} · {o.mode} · Observed {stamp(o.observed)}
          </p>
          <small>
            Published {o.data.published || 'unknown'} · Updated {o.data.modified || 'unknown'}
          </small>
          <p>
            {[
              o.data.author || 'Unknown author',
              o.data.section,
              o.data.category,
              o.data.tags,
              o.data.language,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
          {!o.data.description && <small>No description retained.</small>}
          <External href={o.data.url}>{o.data.url || 'No public link'}</External>
          {o.data.media && <External href={o.data.media}>Publisher enclosure</External>}
          <div className="actions">
            {o.data.url && (
              <button
                className="link"
                disabled={busy}
                onClick={() =>
                  save('act', { id: o.id, action: 'reference' }, 'Reference filed in Newsletters.')
                }
              >
                File in {o.topic}
              </button>
            )}
            {o.mode === 'Manual' && !history && (
              <button className="link" onClick={() => open({ type: 'capture', entry: o })}>
                Revise reference
              </button>
            )}
          </div>
        </div>
      ))}
      <div className="actions">
        {x.document && (
          <a className="link" href={url({ doc: x.document, rev: '1' })}>
            <BookOpen />
            Original reference
          </a>
        )}
        {!!x.linkedIdeas?.length && !x.idea && (
          <a className="link" href="#/projects?tab=Ideas">
            Open Ideas ({x.linkedIdeas.length})
          </a>
        )}
        {x.idea ? (
          <a className="link" href="#/projects?tab=Ideas">
            Open Ideas
          </a>
        ) : (
          m.url && (
            <button className="link" disabled={busy} onClick={() => open({ type: 'idea', entry: x })}>
              Capture idea
            </button>
          )
        )}
        {x.research ? (
          <span className="pill">Research context filed</span>
        ) : (
          m.url && (
            <button
              className="link"
              disabled={busy}
              onClick={() => act('research', 'Reference linked in Research. No processing started.')}
            >
              Prepare research context
            </button>
          )
        )}
        {!history && (
          <a className="link" href={navigate('history', x.item)}>
            <History />
            History
          </a>
        )}
      </div>
      <small>
        Filing, ideas and research use one shared reference. Save only bookmarks the release.
      </small>
    </Sheet>
  )
}
