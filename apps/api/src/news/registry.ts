import { z } from 'zod'
import { Scope, Input, check, uuid } from '../library'
import { guard, parse } from '../planning/portfolio'
import { Policy, pictureFeed, defaults, auto, decide, Release } from './model'
import { starters } from './catalog'
import { validateEndpoint, receive, normalize } from './adapters'
import { address, failure } from './transport'
const name = z.string().trim().min(1).max(100)
const line = z
  .string()
  .trim()
  .max(1200)
  .refine(
    (x) => !/(argus4_|AIza[\w-]{20}|Bearer |password=|token=|secret=)/i.test(x),
    'Do not include credentials'
  )
export const zone = z
  .string()
  .max(75)
  .refine((x) => {
    try {
      new Intl.DateTimeFormat('en', { timeZone: x })
      return x === 'UTC' || x.includes('/')
    } catch {
      return false
    }
  }, 'Choose an IANA time zone')
export const policy = z.strictObject({
  name,
  topic: name,
  scope: name,
  kind: z.enum(['Candidate', 'Feed', 'Podcast', 'Manual', 'YouTube', 'Research', 'Email', 'X']),
  mode: z.enum(['ALL', 'MATCH']),
  include: line,
  exclude: line,
  zone,
  rapid: z.boolean().optional(),
  minutes: z.number().int().min(5).max(1440),
  endpoint: line,
  home: line,
  terms: line,
  access: z.boolean(),
  excerpt: z.boolean(),
  thumbnails: z.boolean().optional(),
  pagePreviews: z.boolean().optional(),
  previewImageOrigin: line.optional(),
  cap: z.number().int().min(0).max(5),
  playlist: z.boolean(),
  adapter: z.literal(1),
})
export function config(input: Input): Policy {
  check(
    !/argus4_|AIza[\w-]{20}|Bearer |password=|token=|secret=/i.test(JSON.stringify(input)),
    'Credentials are not accepted'
  )
  const c = parse(policy, input)
  check(
    !c.playlist ? c.cap === 0 : c.kind === 'YouTube' && c.cap >= 2,
    'Backfill requires explicit access and a 2–5 unit limit. Paid services are disabled.'
  )
  check(
    !c.thumbnails || (c.access && c.kind === 'Feed' && c.endpoint === pictureFeed),
    'This feed has no approved thumbnail policy.'
  )
  check(
    c.minutes >= 30 || (c.rapid && auto(c) && c.access && !!c.terms),
    'Confirm the publisher permits faster checks.'
  )
  check(!c.excerpt || c.access, 'Metadata permission required')
  for (const field of [c.include, c.exclude])
    check(field.split(/[,;\n]/).length <= 40, 'Use up to 40 rules per list')
  try {
    if (c.home) c.home = address(c.home).href
    if (c.terms) c.terms = address(c.terms).href
    if (c.pagePreviews) {
      check(c.kind === 'Feed' && c.access && !!c.home && !!c.terms)
      if (c.previewImageOrigin) {
        const image = address(c.previewImageOrigin)
        check(image.pathname === '/' && !image.search)
        c.previewImageOrigin = image.origin
      }
    } else delete c.previewImageOrigin
    if (auto(c)) c.endpoint = validateEndpoint(c).href
    else check(!c.endpoint && !c.access && !c.playlist && !c.excerpt)
  } catch {
    check(
      false,
      'Check public HTTPS links, adapter, terms and explicit permission. Use manual mode for restricted sources.'
    )
  }
  return c
}
export async function policyLog(s: Scope, id: string) {
  await s.rows(
    'insert into news_policies(workspace,source,version,status,config) select workspace,id,version,status,config from news_sources where workspace=$1 and id=$2',
    id
  )
}
export async function install(s: Scope, approved = false) {
  await s.rows('insert into news_settings(id) values($1) on conflict do nothing')
  if (!approved) return
  const init = await s.rows('update news_settings set catalog=1 where id=$1 and catalog=0 returning id')
  if (!init.length) return
  for (const c of starters) {
    const r = await s.one(
      'insert into news_sources(workspace,starter,status,config,due) values($1,$2,$3,$4,case when $5 then now() end) returning id',
      c.name,
      auto(c) ? 'Checking' : c.kind === 'Research' ? 'Research only' : 'Setup needed',
      c,
      auto(c)
    )
    await policyLog(s, r.id)
  }
}
export const source = (s: Scope, id: unknown) =>
  s.one('select * from news_sources where workspace=$1 and id=$2', uuid(id))
export async function saveSource(s: Scope, b: Input) {
  const old = b.id ? await source(s, b.id) : null
  guard(!old || old.version === b.version)
  check(
    !!b.config !== !!b.action && (!b.action || ['pause', 'resume', 'remove'].includes(b.action)),
    'Choose one change'
  )
  const c: Policy = b.config ? config(b.config) : old?.config
  check(c)
  const status = b.config
    ? auto(c)
      ? 'Checking'
      : c.kind === 'Manual'
        ? 'Manual'
        : c.kind === 'Research'
          ? 'Research only'
          : 'Setup needed'
    : b.action === 'resume'
      ? auto(c)
        ? 'Checking'
        : 'Manual'
      : b.action === 'pause'
        ? 'Paused'
        : b.action === 'remove'
          ? 'Removed'
          : ''
  check(status && (!old || old.status !== 'Removed') && (!b.action || old))
  if (b.action === 'resume') check(old?.status === 'Paused', 'Only paused sources can resume')
  if (b.action === 'pause')
    check(['Active', 'Manual'].includes(old?.status), 'Only active sources can pause')
  const due = status === 'Checking' ? new Date() : null
  if (old) {
    check(
      c.kind === old.config.kind || !old.config.endpoint || old.status === 'Setup needed',
      'Use a new source to change the adapter.'
    )
    check(
      !old.config.endpoint || old.config.endpoint === c.endpoint || old.status === 'Setup needed',
      'Use a new source for a different feed.'
    )
    guard(!old.lease || old.expires <= new Date(), 'Collection is running. Try again shortly.')
  }
  const row = old
    ? await s.one(
        "update news_sources set config=$3,version=version+1,status=$4,due=$5,cursor_data='{}',failures=0,lease=null,expires=null where workspace=$1 and id=$2 returning id,version",
        old.id,
        c,
        status,
        due
      )
    : await s.one(
        'insert into news_sources(workspace,config,status,due) values($1,$2,$3,$4) returning id,version',
        c,
        status,
        due
      )
  await policyLog(s, row.id)
  return row
}
export async function preview(b: Input) {
  const c = config(b.config)
  if (!auto(c)) return { message: 'Manual reference only · no endpoint contacted', rows: [] }
  try {
    const batch = await receive(c, {})
    return {
      message:
        batch.fetched +
        ' received · ' +
        batch.invalid +
        ' invalid or beyond cap · ' +
        batch.bytes +
        ' bytes · latest window only',
      rows: batch.rows.map((m) => ({ ...m, ...decide(c, m) })),
    }
  } catch (e) {
    return { message: failure(e), rows: [] }
  }
}
export function manual(c: Policy, b: Input): Release {
  check(!/argus4_|AIza[\w-]{20}|Bearer |password=|token=/i.test(JSON.stringify(b)), 'Remove credentials')
  const input = parse(
    z.strictObject({
      title: line,
      url: line,
      published: line,
      author: line,
      category: line,
      tags: line,
      language: line,
      description: line,
    }),
    b
  )
  const data = normalize({ ...c, excerpt: true }, input)
  check(
    data?.url && (!input.published || data.published),
    'Provide a public HTTPS link and a valid date or leave the date blank.'
  )
  return data
}
