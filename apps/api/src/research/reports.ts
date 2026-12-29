import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { Scope, Input, check, organize, uuid } from '../library'
import { key, parse, required, guard, portfolio, short } from '../planning/portfolio'
import { destination, act } from '../news/handoff'
import { dayAt } from '../news/model'
import { story } from '../news/story'
import { hierarchy } from '../assistant/resources'
import { render } from './pdf'
import { assist, testProvider } from './provider'

const citation = z.strictObject({
  document: key,
  version: z.number().int().positive().max(2147483647),
  anchor: key.optional(),
  note: required.max(1500),
})
export const researchRequest = z.strictObject({
  topic: required.max(120),
  question: required.max(500),
  scope: required.max(1500),
  output: short,
  observation: key.optional(),
  refs: z.array(citation).max(12),
})
const sourceNumbers = z.array(z.number().int().positive()).min(1).max(24)
const narrative = z.strictObject({
  title: short,
  deck: required.max(600),
  summary: required.max(3000),
  sections: z
    .array(
      z.strictObject({
        heading: short,
        paragraphs: z
          .array(
            z.strictObject({ label: short.optional(), text: required.max(4000), refs: sourceNumbers })
          )
          .min(1)
          .max(40),
      })
    )
    .min(1)
    .max(24),
})
export const additions = z.array(z.union([citation, z.strictObject({ observation: key })])).max(24)
export const findings = z.strictObject({
  narrative: narrative.optional(),
  claims: z
    .array(z.strictObject({ ref: z.number().int().positive(), text: required.max(1500) }))
    .min(1)
    .max(40),
  conflicts: required.max(3000),
  limitations: required.max(3000),
  conclusion: required.max(6000),
})
const fields = 'report,seq,actor,action,created,data'
export async function reports(s: Scope, b: Input) {
  // An explicit research grant cannot reveal records whose source placements became private.
  if (s.actor.client) {
    const visible = await s.rows(
      hierarchy +
        ` select distinct d.id from documents d
 left join memberships m on m.workspace=d.workspace and m.document=d.id
 left join tree t on t.id=m.thread
 where d.workspace=$1 and not d.archived and (t.visible or m.thread is null)`,
      null
    )
    const ids = new Set(visible.map((d) => d.id))
    const index = await s.rows(
      "select distinct on(report) report,data->'refs' refs from research_log where workspace=$1 order by report,seq desc"
    )
    const allowed = index
      .filter((r) => r.refs.every((x: Input) => ids.has(x.document)))
      .map((r) => r.report)
    if (b.report) check(allowed.includes(b.report), 'Report unavailable')
    else return { rows: (await reportsIndex(s, b)).rows.filter((x) => allowed.includes(x.report)) }
  }
  if (b.report) {
    const history = await s.rows(
      'select ' + fields + ' from research_log where workspace=$1 and report=$2 order by seq desc',
      uuid(b.report)
    )
    check(history.length, 'Report unavailable')
    return { history }
  }
  return reportsIndex(s, b)
}
async function reportsIndex(s: Scope, b: Input) {
  const rows = await s.rows(
    `select report,seq,data#>>'{narrative,title}' as title,
 coalesce(data#>>'{narrative,deck}',left(data->>'conclusion',250)) as preview,
 jsonb_array_length(data->'refs') as sources, data ? 'pending' as pending,data->>'topic' topic,data->>'day' as day,data->>'question' question,data->>'approved' approved from
 (select distinct on(report) * from research_log where workspace=$1 order by report,seq desc) t
 where ($2::uuid is null or data->'refs' @> jsonb_build_array(jsonb_build_object('observation',$2::uuid))) and ($3::uuid is null or data->'refs' @> jsonb_build_array(jsonb_build_object('document',$3::uuid))) and ($4::uuid is null or data->>'thread'=($4::uuid)::text) order by created desc`,
    b.observation ? uuid(b.observation) : null,
    b.document ? uuid(b.document) : null,
    b.thread ? uuid(b.thread) : null
  )
  return { rows }
}
async function pin(s: Scope, x: z.infer<typeof citation>, thread: string) {
  const d = await s.doc(x.document)
  if (s.actor.client) {
    // Check before filing so a new placement cannot make a hidden source visible.
    await s.one(
      hierarchy +
        ` select d.id from documents d
      left join memberships m on m.document=d.id and m.workspace=d.workspace
      left join tree t on t.id=m.thread
      where d.workspace=$1 and d.id=$3 and (m.thread is null or t.visible)`,
      null,
      d.id
    )
  }
  const rev = await s.one(
    'select body from revisions where workspace=$1 and document=$2 and version=$3',
    d.id,
    x.version
  )
  const anchor = x.anchor ?? rev.body.content[0].attrs.id
  check(
    rev.body.content.some((n: Input) => n.attrs.id === anchor),
    'Passage unavailable'
  )
  const mark = (
    await s.rows('select evidence from news_marks where workspace=$1 and document=$2', d.id)
  )[0]
  if (mark) check((await story(s, { observation: mark.evidence })).shareable, 'Personal reading only')
  await organize(s, 'file', { id: d.id, thread })
  return {
    ...x,
    anchor,
    title: d.title,
    link: '#/documents?doc=' + d.id + '&rev=' + x.version + '&anchor=' + anchor,
  }
}
async function observationPin(s: Scope, observation: string, thread: string) {
  const row = await story(s, { observation: observation })
  check(row.shareable && /^https?:\/\//i.test(row.url), 'Ineligible source')
  const { document } = await act(s, { id: observation, action: 'reference' })
  return {
    ...(await pin(
      s,
      {
        document,
        version: 1,
        note:
          row.publisher +
          ' · ' +
          new Date(row.published || row.observed).toISOString().slice(0, 10) +
          ' · Metadata only',
      },
      thread
    )),
    url: row.url,
    title: row.title || row.publisher,
    observation: observation,
  }
}
async function extend(s: Scope, data: Input, b: Input) {
  const extra = parse(additions, b.addRefs ?? [])
  check(data.refs.length + extra.length <= 24, 'A report supports up to 24 source pins.')
  for (const x of extra) {
    const ref: Input =
      'observation' in x
        ? await observationPin(s, x.observation, data.thread)
        : await pin(s, x, data.thread)
    check(
      !data.refs.some(
        (r: Input) => r.link === ref.link || (ref.observation && ref.observation === r.observation)
      ),
      'Already pinned. Reuse the existing source number.'
    )
    data.refs.push(ref)
  }
}
async function start(s: Scope, b: Input) {
  const { refs, ...details } = parse(researchRequest, b)
  const { zone } = (await s.rows('select zone from news_settings where id=$1'))[0] ?? {
    zone: 'America/Sao_Paulo',
  }
  const day = dayAt(new Date(), zone)
  const thread = await destination(s, 'Research', details.topic, day)
  const sources: Input[] = []
  if (details.observation) sources.push(await observationPin(s, details.observation, thread))
  for (const ref of refs) sources.push(await pin(s, ref, thread))
  check(sources.length && sources.length <= 12, 'Choose 1–12 references')
  check(new Set(sources.map((x) => x.link)).size === sources.length, 'Duplicate passage')
  return {
    ...details,
    thread,
    day,
    refs: sources,
    claims: [],
    conflicts: '',
    limitations: '',
    conclusion: '',
  }
}
export async function change(s: Scope, op: string, b: Input, origin: string) {
  check(!/argus4_|\\u0000/i.test(JSON.stringify(b)), 'Remove credentials or invalid text')
  let report: string,
    seq = 1,
    data: Input,
    pdf: string | null = null
  if (op === 'start') {
    report = randomUUID()
    data = await start(s, b)
  } else {
    report = uuid(b.report)
    const last = await s.one(
      'select seq,data from research_log where workspace=$1 and report=$2 order by seq desc limit 1',
      report
    )
    guard(last.seq === b.base, 'Report changed. Reopen the latest revision before continuing.')
    seq = last.seq + 1
    data = last.data
    const { pending } = data
    if (op === 'approve' || op === 'assist' || op === 'run' || op === 'accept')
      for (const ref of data.refs) await s.doc(ref.document)
    if (pending) {
      check(['cancel', 'reject', 'accept', 'run'].includes(op), 'Resolve the outstanding request first.')
      if (op === 'run') {
        check(pending.state === 'queued')
        pending.text = await assist(
          testProvider,
          data.question,
          pending.selected.map((i: number) => data.refs[i - 1]),
          pending.budget,
          new AbortController().signal
        )
        pending.state = 'review'
      } else {
        if (op !== 'cancel') check(pending.state === 'review')
        if (op === 'accept') {
          if (pending.client) {
            const grant = await s.one(
              'select * from assistant_clients where workspace=$1 and id=$2',
              pending.client
            )
            guard(
              !grant.revoked &&
                grant.whole &&
                ['news', 'research', 'history', 'suggestions'].every((k) =>
                  grant.capabilities.includes(k)
                ),
              'Grant revoked. Reject the proposal.'
            )
          }
          data.conclusion = pending.text
          delete data.approved
          delete data.idea
        }
        delete data.pending
      }
    } else if (op === 'save') {
      const value = parse(findings, b.findings)
      check(JSON.stringify(value).length <= 120000, 'Shorten this revision to 120,000 characters.')
      await extend(s, data, b)
      for (const ref of data.refs) await s.doc(ref.document)
      for (const section of value.narrative?.sections ?? [])
        for (const p of section.paragraphs) {
          check(
            new Set(p.refs).size === p.refs.length && p.refs.every((n) => n <= data.refs.length),
            'Check paragraph source numbers.'
          )
        }
      check(
        value.claims.every((x) => x.ref <= data.refs.length),
        'Select an existing source for each claim'
      )
      Object.assign(data, value)
      delete data.approved
      delete data.idea
    } else if (op === 'approve') {
      check(!data.approved && data.claims.length, 'Save complete findings before approval.')
      data.approved = seq
      pdf = await render(data, seq, origin)
    } else if (op === 'idea') {
      check(data.approved && !data.idea, 'Choose an approved report with no linked idea.')
      const pins = data.refs.map(({ document, version, anchor }: Input) => ({
        document,
        version,
        anchor,
      }))
      const result = await portfolio(s, 'idea', {
        title: parse(short, b.title),
        pins,
        note: [
          data.question,
          data.conclusion,
          origin + '/#/research?report=' + report + '&v=' + data.approved,
          data.observation ? origin + '/#/newsletters?tab=story&id=' + data.observation : '',
        ].join('\n'),
      })
      data.idea = result.id
    } else if (op === 'proposal') {
      check(s.actor.client)
      await reports(s, { report })
      data.pending = { state: 'review', client: s.actor.client, text: parse(required.max(6000), b.text) }
    } else if (op === 'assist') {
      const { provider, budget, selected } = parse(
        z.strictObject({
          provider: z.enum(['test', 'live']),
          budget: z.number().int().min(0).max(12),
          selected: z.array(z.number().int().min(1).max(data.refs.length)).min(1).max(12),
        }),
        b.options
      )
      check(new Set(selected).size === selected.length)
      if (provider === 'live')
        await assist(undefined, data.question, [], budget, new AbortController().signal)
      check(selected.length <= budget, 'Reference budget exhausted.')
      data.pending = { state: 'queued', budget, selected }
    } else check(false, 'Unknown research action')
  }
  return s.one(
    'insert into research_log(workspace,report,seq,action,data,actor,pdf) values($1,$2,$3,$4,$5,$6,$7) returning report,seq',
    report,
    seq,
    op,
    data,
    s.actor.name,
    pdf
  )
}
export async function pdfBytes(s: Scope, report: string, v: string) {
  check(/^[1-9]\d{0,8}$/.test(v))
  const row = await s.one(
    "select pdf from research_log where workspace=$1 and report=$2 and seq=$3 and action='approve'",
    uuid(report),
    Number(v)
  )
  return Buffer.from(row.pdf, 'base64')
}
