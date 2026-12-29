import { lazy, Suspense } from 'react'
import { StrictMode, useEffect, useRef, useState, type FormEvent } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import * as Dialog from '@radix-ui/react-dialog'
import {
  MessagesSquare,
  House,
  Files,
  Newspaper,
  Telescope,
  Layers3,
  BookOpen,
  Waypoints,
  Settings2,
  Moon,
  Sun,
  LockKeyhole,
  PanelLeft,
  ChevronRight,
  ArrowRight,
  ArrowUpRight,
  Search,
  X,
  Menu,
  Clock3,
  LogOut,
  Eye,
  EyeOff,
  LoaderCircle,
  RefreshCw,
  ShieldCheck,
  FileText,
  CalendarDays,
  KeyRound,
  Ellipsis,
} from 'lucide-react'
import { WorkspaceSearch, searchPath } from './WorkspaceSearch'
import { useDialogFocus } from './components/ui/dialog-focus'
import { WorkspaceHome } from './WorkspaceHome'
import { Landscape } from './illustrations'
import { Guide, Planning } from './Previews'
import { Button } from './components/ui/button'
import { pages, pageFromHash, pathOf, type Page } from './flows'
import './style.css'
import './home.css'
import './reading-room.css'
import { PaperBoat, PalettePicker } from './Palette'
const Research = lazy(() => import('./research/Research'))
const Newsletters = lazy(() => import('./news/Newsletters'))
const Assistant = lazy(() => import('./assistant/Assistant'))
const Projects = lazy(() => import('./projects/Projects').then((m) => ({ default: m.Projects })))
const Library = lazy(() => import('./library/Library').then((m) => ({ default: m.Library })))
const standalone = import.meta.env.MODE === 'preview'
const client = new QueryClient({
  defaultOptions: { queries: { retry: false, staleTime: 30000, networkMode: 'always' } },
})
type Session = { name: string; expiresAt: string; workspaceId: string }
type Workspace = { id: string; name: string }
const icons = [
  House,
  Files,
  Newspaper,
  Telescope,
  Layers3,
  BookOpen,
  Waypoints,
  Settings2,
  MessagesSquare,
  Search,
]
const examples: Page[] = ['Reading Guide', 'Roadmap review']
const availablePages = standalone
  ? pages.filter((p) => p !== 'Assistant' && p !== 'Search')
  : pages.filter((p) => !examples.includes(p))
function currentPage() {
  const page = pageFromHash(location.hash)
  return availablePages.includes(page) ? page : 'Home'
}
const descriptions = [
  '',
  'Your collections, topics and threads will appear here.',
  'Your first morning edition will appear here once you connect a source.',
  'Your research and cited reports will appear here.',
  'Your approved plans and work items will appear here.',
]
const labels = ['', 'No documents yet', 'No sources connected', 'No research yet', 'No projects yet']
class Problem extends Error {
  constructor(public status: number) {
    super(String(status))
  }
}
async function request<T>(path: string, data?: object): Promise<T> {
  const r = await fetch('/api/' + path, {
    cache: 'no-store',
    signal: AbortSignal.timeout(9000),
    ...(data
      ? { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) }
      : {}),
  })
  if (!r.ok) throw new Problem(r.status)
  return r.json()
}
async function session() {
  if (standalone) return { name: 'Bruno', workspaceId: 'example', expiresAt: '' }
  try {
    return await request<Session>('session')
  } catch (e) {
    if (e instanceof Problem && e.status === 401) return null
    throw e
  }
}
function Brand() {
  return (
    <div className="brand">
      <PaperBoat />
      <div>
        <small>Argus</small><span>Librarian</span>
      </div>
    </div>
  )
}
function Login({ enter }: { enter: () => Promise<void> }) {
  const [err, error] = useState(''),
    [busy, setBusy] = useState(false),
    [visible, toggle] = useState(false)
  async function submit(ev: FormEvent<HTMLFormElement>) {
    ev.preventDefault()
    const fields = new FormData(ev.currentTarget)
    setBusy(true)
    error('')
    try {
      await request('login', { login: fields.get('login'), password: fields.get('password') })
      await enter()
    } catch (e) {
      error(
        e instanceof Problem && e.status === 401
          ? 'Check your username and password.'
          : e instanceof Problem && e.status === 429
            ? 'Too many attempts. Try again in one minute.'
            : 'Could not reach your workspace. Try again.'
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <main className="login">
      <section>
        <div className="login-art">
          <Brand />
          <PalettePicker />
        </div>
        <form onSubmit={submit}>
          <h1>Welcome back</h1>
          <p>Sign in to your private library.</p>
          <label htmlFor="login">Username</label>
          <input id="login" autoComplete="username" required name="login" placeholder="Your username" />
          <label htmlFor="password">Password</label>
          <div className="inputwrap">
            <input
              id="password"
              required
              autoComplete="current-password"
              type={visible ? 'text' : 'password'}
              name="password"
              placeholder="Enter your password"
            />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => toggle(!visible)}
              aria-label={visible ? 'Hide password' : 'Show password'}
            >
              {visible ? <EyeOff /> : <Eye />}
            </Button>
          </div>
          {err && (
            <p className="error" role="alert">
              {err}
            </p>
          )}
          <Button className="mt-6 w-full" disabled={busy}>
            {busy ? 'Signing in…' : 'Sign in'}
            <ArrowRight />
          </Button>
        </form>
      </section>
    </main>
  )
}
function State({ error, retry }: { error?: Error | null; retry: () => void }) {
  const denied = error instanceof Problem && [401, 403].includes(error.status)
  return (
    <div className="center" role="status">
      {error ? (
        <>
          <LockKeyhole />
          <h2>{denied ? 'Access denied' : 'Library unavailable'}</h2>
          <p>
            {denied
              ? 'Check your session and workspace access.'
              : 'Check that your local services are running.'}
          </p>
          <Button onClick={retry}>
            <RefreshCw />
            Try again
          </Button>
        </>
      ) : (
        <>
          <LoaderCircle className="animate-spin" />
          Opening your library…
        </>
      )}
    </div>
  )
}
function RowLink({ p, onPick }: { p: Page; onPick?: () => void }) {
  const I = icons[pages.indexOf(p)]
  return (
    <a className="row result" href={pathOf(p)} onClick={onPick}>
      <I />
      {p}
      <ChevronRight />
    </a>
  )
}
function QuickFind({ open, setOpen }: { open: boolean; setOpen: (b: boolean) => void }) {
  const [q, set] = useState('')
  const focus = useDialogFocus()
  const input = useRef<HTMLInputElement>(null)
  const matches = availablePages.filter(
    (p) => p !== 'Search' && p.toLowerCase().includes(q.toLowerCase().trim())
  )
  const findRecords = !standalone && !!q.trim()
  function submit(preferPage = false) {
    const exact = preferPage && matches.find((p) => p.toLowerCase() === q.trim().toLowerCase())
    if (exact) location.hash = pathOf(exact)
    else if (findRecords) location.hash = searchPath({ q: q.trim() })
    else if (matches[0]) location.hash = pathOf(matches[0])
    else return
    setOpen(false)
    set('')
  }
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(b) => {
        setOpen(b)
        set('')
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content
          {...focus}
          onOpenAutoFocus={(event) => {
            focus.onOpenAutoFocus()
            event.preventDefault()
            input.current?.focus()
          }}
          aria-describedby={undefined}
          className="finder workspaceFinder"
        >
          <Dialog.Title>{standalone ? 'Go to' : 'Find in Argus'}</Dialog.Title>
          <Dialog.Close asChild>
            <Button className="close" variant="ghost" size="icon" aria-label="Close search">
              <X />
            </Button>
          </Dialog.Close>
          <div className="inputwrap">
            <Search />
            <input
              ref={input}
              maxLength={180}
              aria-label={standalone ? 'Find a page' : 'Search pages and records'}
              placeholder={standalone ? 'Find a page or preview…' : 'Search pages and records…'}
              value={q}
              onChange={(e) => set(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) submit(true)
              }}
            />
          </div>
          {findRecords && (
            <Button className="workspaceFinderSubmit" onClick={() => submit()}>
              <Search />
              Search workspace for “{q.trim()}”
            </Button>
          )}
          {matches.length > 0 && !standalone && <p className="workspaceFinderLabel">Jump to a page</p>}
          {matches.map((p) => (
            <RowLink
              key={p}
              p={p}
              onPick={() => {
                setOpen(false)
                set('')
              }}
            />
          ))}
          {!matches.length && !findRecords && <p>No matching pages.</p>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
function PreviewHome({ name, progress, recent }: { name: string; progress: number[]; recent: Page[] }) {
  const date = new Intl.DateTimeFormat('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  }).format(new Date())
  return (
    <>
      <div className="hero">
        <Landscape />
        <div className="hero-text">
          <span className="row">
            <CalendarDays />
            {date}
          </span>
          <h1>
            Welcome back, <em>{name}.</em>
          </h1>
          <p>Explore your library with sample data.</p>
        </div>
      </div>
      {standalone && (
        <>
          <div className="titleline">
            <h2>Design previews</h2>
            <span className="meta">Sample data</span>
          </div>
          <div className="cards">
            {examples.map((p, i) => (
              <a className={'card ' + (i ? 'violet' : 'blue')} key={p} href={pathOf(p)}>
                <div className="flex items-start justify-between">
                  <span className="tile">{i ? <Waypoints /> : <BookOpen />}</span>
                  <ArrowUpRight />
                </div>
                <div>
                  <small>{i ? 'Project planning' : 'Documents'}</small>
                  <h3>{i ? 'Roadmap review' : 'Reading Guide'}</h3>
                  <p>
                    {i
                      ? 'Review a proposal and compare planning views.'
                      : 'Explore a shared page and its version history.'}
                  </p>
                </div>
                <span className="goto">
                  {progress[i] ? 'Continue preview' : 'Open preview'}
                  <ArrowRight />
                </span>
              </a>
            ))}
          </div>
        </>
      )}
      <div className="titleline">
        <h2>Recently opened</h2>
      </div>
      {recent.length ? (
        <div className="recents">
          {recent.map((p) => (
            <RowLink p={p} key={p} />
          ))}
        </div>
      ) : (
        <div className="nohistory">
          <Clock3 />
          <div>
            <b>No recent activity</b>
            <p>Pages you open will appear here until you refresh.</p>
          </div>
        </div>
      )}
    </>
  )
}
function Shell({
  account,
  space,
  exit,
}: {
  account: Session
  space: Workspace
  exit: (all?: boolean) => Promise<void>
}) {
  const [page, jump] = useState(currentPage),
    [drawer, showDrawer] = useState(false),
    [compact, collapse] = useState(false),
    [find, search] = useState(false),
    [confirm, ask] = useState(false),
    [signError, setError] = useState(false)
  const [guide, book] = useState(0),
    [plan, project] = useState(0),
    [recent, remember] = useState<Page[]>([])
  const [dark, theme] = useState(() => {
    try {
      return localStorage.getItem('argus-theme') === 'dark'
    } catch {
      return false
    }
  })
  const drawerFocus = useDialogFocus()
  const idx = pages.indexOf(page)
  const I = icons[idx]
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    try {
      localStorage.setItem('argus-theme', dark ? 'dark' : 'light')
    } catch {}
  }, [dark])
  useEffect(() => {
    const nav = () => {
      jump(currentPage())
      showDrawer(false)
      ask(false)
      window.scrollTo(0, 0)
      document.getElementById('content')?.focus({ preventScroll: true })
    }
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        showDrawer(false)
        search(true)
      }
    }
    window.addEventListener('hashchange', nav)
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('hashchange', nav)
      window.removeEventListener('keydown', key)
    }
  }, [])
  useEffect(() => {
    document.title = page + ' · Argus Librarian'
    if (idx > 0 && idx < 7) remember((old) => [page, ...old.filter((p) => p !== page)].slice(0, 4))
  }, [page, idx])
  const navlink = (p: Page) => {
    const Icon = icons[pages.indexOf(p)]
    return (
      <a
        href={pathOf(p)}
        key={p}
        onClick={() => showDrawer(false)}
        className="navitem"
        aria-current={p === page ? 'page' : undefined}
      >
        <Icon />
        {p}
      </a>
    )
  }
  const nav = (
    <>
      <div className="sidehead">
        <Brand />
        <Button
          variant="ghost"
          size="icon"
          className="mobile"
          aria-label="Close menu"
          onClick={() => showDrawer(false)}
        >
          <X />
        </Button>
      </div>
      <button
        className="navsearch"
        onClick={() => {
          showDrawer(false)
          search(true)
        }}
      >
        <Search />
        {standalone ? 'Find a page' : 'Search'}
        <kbd>Ctrl K</kbd>
      </button>
      <nav aria-label="Workspace">
        {navlink('Home')}
        <div className="cap">Library</div>
        {pages.slice(1, 5).map(navlink)}
        {!standalone && navlink('Assistant')}
        {standalone && (
          <>
            <div className="cap">Previews</div>
            {examples.map(navlink)}
          </>
        )}
      </nav>
      <div className="sidefoot">
        {navlink('Settings')}
        <a href={pathOf('Settings')} className="avatarrow">
          <span className="avatar">{account.name[0]}</span>
          <div>
            <b>{account.name}</b>
            <small>{standalone ? 'Preview session' : 'Workspace owner'}</small>
          </div>
          <Ellipsis />
        </a>
      </div>
    </>
  )
  const when = account.expiresAt && new Date(account.expiresAt).toLocaleString('en-US')
  return (
    <div className={'shell ' + (compact ? 'compact' : '')}>
      <a
        className="skip"
        href="#content"
        onClick={(e) => {
          e.preventDefault()
          document.getElementById('content')?.focus()
        }}
      >
        Skip to content
      </a>
      <aside className="sidebar desktop">{nav}</aside>
      <Dialog.Root open={drawer} onOpenChange={showDrawer}>
        <Dialog.Portal>
          <Dialog.Overlay className="overlay" />
          <Dialog.Content {...drawerFocus} className="sidebar drawer" aria-describedby={undefined}>
            <Dialog.Title className="sr-only">Navigate</Dialog.Title>
            {nav}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <QuickFind open={find} setOpen={search} />
      <div className="body">
        <header>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Toggle sidebar"
            className="desktop"
            onClick={() => collapse(!compact)}
          >
            <PanelLeft />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Open menu"
            className="mobile"
            onClick={() => showDrawer(true)}
          >
            <Menu />
          </Button>
          <nav className="trail" aria-label="Breadcrumb">
            {page !== 'Home' && (
              <a className="desktop" href={pathOf('Home')}>
                {space.name}
              </a>
            )}
            {page !== 'Home' && <ChevronRight aria-hidden="true" className="desktop" />}
            <b aria-current="page">{page}</b>
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <span className="private">
              {standalone ? <FileText /> : <LockKeyhole />}
              {standalone ? 'Offline preview' : 'Private workspace'}
            </span>
            <Button
              variant="ghost"
              size="icon"
              aria-label={standalone ? 'Find a page' : 'Search workspace'}
              className="mobile"
              onClick={() => search(true)}
            >
              <Search />
            </Button>
            <PalettePicker />
            <Button
              size="icon"
              variant="ghost"
              aria-label={dark ? 'Light theme' : 'Dark theme'}
              onClick={() => theme(!dark)}
            >
              {dark ? <Sun /> : <Moon />}
            </Button>
          </div>
        </header>
        <main id="content" tabIndex={-1}>
          {page === 'Home' ? (
            standalone ? (
              <PreviewHome name={account.name} progress={[guide, plan]} recent={recent} />
            ) : (
              <WorkspaceHome name={account.name} workspace={space.id} />
            )
          ) : page === 'Search' && !standalone ? (
            <WorkspaceSearch workspace={space.id} />
          ) : page === 'Research' && !standalone ? (
            <Suspense fallback={<p>Opening research…</p>}>
              <Research workspace={space.id} />
            </Suspense>
          ) : page === 'Newsletters' && !standalone ? (
            <Suspense fallback={<p>Opening newsletters…</p>}>
              <Newsletters workspace={space.id} />
            </Suspense>
          ) : page === 'Assistant' && !standalone ? (
            <Suspense fallback={<p>Opening assistant…</p>}>
              <Assistant workspace={space.id} />
            </Suspense>
          ) : page === 'Documents' && !standalone ? (
            <Suspense fallback={<p>Opening library…</p>}>
              <Library workspace={space.id} />
            </Suspense>
          ) : page === 'Projects' && !standalone ? (
            <Suspense fallback={<p>Opening projects…</p>}>
              <Projects workspace={space.id} />
            </Suspense>
          ) : standalone && page === 'Reading Guide' ? (
            <Guide step={guide} setStep={book} />
          ) : standalone && page === 'Roadmap review' ? (
            <Planning step={plan} setStep={project} />
          ) : page === 'Settings' ? (
            <>
              <h1>Settings</h1>
              <div className="settingsGrid">
              <section className="box setting">
                <div className="row">
                  <ShieldCheck />
                  <b>{space.name}</b>
                </div>
                <p>
                  {standalone
                    ? 'This offline preview uses only sample data. Sign-in and session management are available in the local application.'
                    : 'Signed in as ' + account.name + ' · Owner'}
                </p>
                {!standalone && (
                  <>
                    <p>Session expires {when}.</p>
                    <div className="actions">
                      <Button variant="outline" onClick={() => exit().catch(() => setError(true))}>
                        <LogOut />
                        Sign out
                      </Button>
                      {!confirm ? (
                        <Button variant="ghost" onClick={() => ask(true)}>
                          <KeyRound />
                          Sign out everywhere
                        </Button>
                      ) : (
                        <>
                          <Button onClick={() => exit(true).catch(() => setError(true))}>
                            Confirm all sessions
                          </Button>
                          <Button variant="ghost" onClick={() => ask(false)}>
                            Cancel
                          </Button>
                        </>
                      )}
                    </div>
                    {signError && (
                      <p role="alert" className="error">
                        Could not confirm sign-out. Reconnect and try again.
                      </p>
                    )}
                  </>
                )}
              </section>
              <section className="box setting">
                <h2>Appearance</h2>
                <p>Colour theme for this browser</p>
                <PalettePicker expanded />
                <Button variant="outline" onClick={() => theme(!dark)}>
                  {dark ? <Sun /> : <Moon />}
                  {dark ? 'Use light theme' : 'Use dark theme'}
                </Button>
              </section>
              </div>
            </>
          ) : (
            <>
              <h1>{page}</h1>
              <div className="empty">
                <I />
                <h2>{labels[idx]}</h2>
                <p>{descriptions[idx]}</p>
                {standalone && (idx === 1 || idx === 4) ? (
                  <Button asChild>
                    <a href={pathOf(examples[idx === 1 ? 0 : 1])}>
                      Open design preview
                      <ArrowRight />
                    </a>
                  </Button>
                ) : (
                  <Button variant="outline" asChild>
                    <a href={pathOf('Home')}>Return home</a>
                  </Button>
                )}
              </div>
            </>
          )}
        </main>
      </div>
    </div>
  )
}
function App() {
  const user = useQuery({
    queryKey: ['session'],
    queryFn: session,
    refetchOnWindowFocus: 'always',
    refetchInterval: standalone ? false : 30000,
  })
  const id = user.data?.workspaceId
  const space = useQuery({
    queryKey: ['workspace', id],
    queryFn: () =>
      standalone
        ? Promise.resolve({ id: 'example', name: 'Personal library' })
        : request<Workspace>('workspaces/' + id),
    enabled: !!id,
  })
  const reload = async () => {
    await user.refetch()
    await client.invalidateQueries({ queryKey: ['workspace'] })
  }
  async function signout(all = false) {
    await request(all ? 'sessions/revoke-all' : 'logout', {})
    history.replaceState(null, '', pathOf('Home'))
    client.setQueryData(['session'], null)
    client.removeQueries({ queryKey: ['workspace'] })
    client.removeQueries({ queryKey: ['home'] })
    client.removeQueries({ queryKey: ['workspaceSearch'] })
    client.removeQueries({ queryKey: ['library'] })
    client.removeQueries({ queryKey: ['reading'] })
    client.removeQueries({ queryKey: ['planning'] })
    client.removeQueries({ queryKey: ['assistant'] })
    client.removeQueries({ queryKey: ['research'] })
    client.removeQueries({ queryKey: ['news'] })
  }
  if (user.isPending || user.error) return <State error={user.error} retry={reload} />
  if (!user.data) return <Login enter={reload} />
  if (!space.data || space.error) return <State error={space.error} retry={reload} />
  return <Shell account={user.data} space={space.data} exit={signout} />
}
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={client}>
      <App />
    </QueryClientProvider>
  </StrictMode>
)
