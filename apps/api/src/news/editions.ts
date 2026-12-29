import { Pool } from 'pg'
import { randomUUID } from 'node:crypto'
import { check, Scope, Input, scoped, Actor } from '../library'
import { dayAt, shift } from './model'
import { install } from './registry'
import { collect } from './intake'

export async function calendar(s: Scope) {
  const settings = await s.one(
    "select zone,started,to_char(last_day,'YYYY-MM-DD') as last from news_settings where id=$1"
  )
  const today = dayAt(new Date(), settings.zone)
  return { ...settings, today, yesterday: shift(today, -1) }
}
export const latestOrigins = (frozen = false) =>
  `select distinct on (source,provider) * from news_observations where workspace=$1 ${frozen ? 'and observed <= $20::timestamptz' : ''} order by source,provider,observed desc,id desc`
export const newest = latestOrigins()
export function validDay(day: string) {
  check(
    typeof day === 'string' &&
      /^\d{4}-\d\d-\d\d$/.test(day) &&
      Number.isFinite(Date.parse(day)) &&
      shift(day, 0) === day,
    'Invalid date'
  )
  return day
}
// All writers take scoped()'s workspace row lock. Repeating a date never edits
// an edition. Explicit reconciliation appends only when facts changed.
export async function buildDay(s: Scope, day: string, review = false) {
  const { zone, today } = await calendar(s)
  check(validDay(day) < today, 'Editions close after local midnight.')
  const previous = (
    await s.rows(
      'select * from news_editions where workspace=$1 and day=$2 and zone=$3 order by version desc limit 1',
      day,
      zone
    )
  )[0]
  if (previous && !review) return previous.id
  const observations = await s.rows(
    `with latest as (${newest})
 select id,item,source,matched,version,published from latest
 where (published at time zone $2)::date=$3::date order by published,item,source,id`,
    zone,
    day
  )
  const sources = await s.rows(
    `select n.id,n.status,n.version,n.config->>'name' as name,n.config->>'topic' topic,
 (n.created at time zone $2)::date>$3::date as later, n.last_result as health
 from news_sources n where n.workspace=$1 and (n.config->>'endpoint'<>'' or n.status='Manual'
 or exists(select 1 from news_observations o where o.workspace=$1 and o.source=n.id)) order by n.id`,
    zone,
    day
  )
  const coverage = sources.map((src) => {
    const rows = observations.filter((r) => r.source === src.id)
    const health = src.health ?? {}
    const matched = rows.filter((x) => x.matched).length
    return {
      source: src.id,
      name: src.name,
      version: src.version,
      versions: [...new Set(rows.map((r) => r.version))],
      status: ['Removed', 'Paused', 'Setup needed', 'Checking'].includes(src.status)
        ? src.status
        : ['Gap', 'Unavailable', 'Rate limited', 'Partial'].includes(health.status)
          ? health.status
          : src.later
            ? 'Partial'
            : !health.checked
              ? 'No data'
              : !rows.length
                ? 'No releases observed'
                : !matched
                  ? 'No matches'
                  : 'Window only',
      received: rows.length,
      matched,
      excluded: rows.length - matched,
      deduped: health.deduped || 0,
      undated: health.undated || 0,
      detail: src.later ? 'Monitoring started after this day' : health.detail || 'No verified window',
      checked: health.checked ?? null,
    }
  })
  const entries = observations.filter((o) => o.matched).map((o) => o.id)
  if (previous) {
    const comparable = (list: Input[]) =>
      JSON.stringify(
        list.map((x) => [
          x.source,
          x.version,
          x.versions,
          x.status,
          x.received,
          x.matched,
          x.excluded,
          x.undated,
          x.detail,
        ])
      )
    if (
      previous.entries.join() === entries.join() &&
      comparable(previous.coverage) === comparable(coverage)
    )
      return previous.id
  }
  const x = await s.one(
    'insert into news_editions(workspace,issue,day,zone,version,entries,coverage) values($1,$2,$3,$4,$5,$6,$7) returning id',
    previous?.issue ?? randomUUID(),
    day,
    zone,
    (previous?.version ?? 0) + 1,
    entries,
    JSON.stringify(coverage)
  )
  return x.id
}
export async function catchDays(s: Scope) {
  const { last, yesterday } = await calendar(s)
  // Up to seven days per turn. Persist the watermark together with every issue.
  let day = last ? shift(last, 1) : yesterday
  for (let i = 0; i < 7 && day <= yesterday; i++) {
    await buildDay(s, day)
    await s.rows('update news_settings set last_day=$2 where id=$1', day)
    day = shift(day, 1)
  }
}
async function work(pool: Pool, actor: Actor) {
  const jobs = await scoped(pool, actor, false, (s) =>
    s.rows(`select id from news_sources where workspace=$1 and status in ('Active','Checking')
  and due<=now() and (lease is null or expires<=now()) order by due,id limit 6`)
  )
  for (let i = 0; i < jobs.length; i += 2)
    await Promise.allSettled(jobs.slice(i, i + 2).map((x) => collect(pool, actor, x.id, 'Scheduled')))
  await scoped(pool, actor, true, catchDays)
}
export async function startNews(pool: Pool) {
  const actors = async () =>
    (
      await pool.query(
        `select id as "workspaceId",owner_id as "ownerId",'Newsletter scheduler' as name from workspaces`
      )
    ).rows
  for (const actor of await actors())
    await scoped(pool, actor, true, (s) =>
      install(s, actor.workspaceId === process.env.ARGUS_STARTER_WORKSPACE)
    )
  let busy = false
  const tick = async () => {
    if (busy) return
    busy = true
    try {
      for (const actor of await actors()) await work(pool, actor)
    } catch {
      console.warn('Newsletter scheduler will retry.')
    } finally {
      busy = false
    }
  }
  if (process.env.ARGUS_NEWS_OFFLINE === '1') return () => {}
  void tick()
  const timer = setInterval(tick, 60000)
  timer.unref()
  return () => clearInterval(timer)
}
