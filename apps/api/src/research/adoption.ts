import { z } from 'zod'
import { randomUUID } from 'node:crypto'
import { posix } from 'node:path'
import { check, Scope, Input } from '../library'
import { command, publish, validate } from '../content'
import { parse, guard, unique } from '../planning/portfolio'
import { digest } from '../password'
import { destination } from '../news/handoff'

const sample = z.strictObject({
  format: z.enum(['Markdown', 'Notion']),
  files: z
    .array(
      z.strictObject({
        path: z
          .string()
          .min(1)
          .max(500)
          .refine(
            (p) =>
              !p.startsWith('/') &&
              !p.includes('\\') &&
              !p.split('/').some((x) => !x || x === '..' || x === '.')
          ),
        modified: z.iso.datetime(),
        text: z.string().max(48000).optional(),
        data: z.string().max(3000000).optional(),
      })
    )
    .min(1)
    .max(100),
})
const types: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.pdf': 'application/pdf',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
}
const mime = (path: string) => types[posix.extname(path).toLowerCase()]
const isPage = (path: string) => /\.md$/i.test(path)
const rehearsal = () =>
  process.env.ARGUS_SAMPLE_IMPORT === 'isolated' &&
  process.env.ARGUS_NEWS_OFFLINE === '1' &&
  new URL(process.env.DATABASE_URL!).pathname === '/argus_m6_test'
async function preview(s: Scope, b: Input) {
  const { format, files } = parse(sample, b)
  files.sort((a, b) => a.path.localeCompare(b.path, 'en'))
  check(unique(files.map((f) => f.path)), 'Duplicate path')
  const batch = digest(JSON.stringify([format, files.map(({ modified, ...rest }) => rest)]))
  const existing = await s.rows('select id,title,tags from documents where workspace=$1')
  const origins = await s.rows(
    "select jsonb_array_elements(data->'records') as record from import_log where workspace=$1 and action='import' and data->>'format'=$2",
    format
  )
  const map = new Map(files.map((f) => [f.path, f]))
  const seen = new Set<string>()
  const pages = files
    .filter((f) => isPage(f.path))
    .map((f) => {
      check(f.text !== undefined && !f.text.includes('\u0000'), 'Missing or invalid Markdown')
      const stem = posix.basename(f.path).slice(0, -3)
      const notion = format === 'Notion' && stem.match(/([a-f0-9]{32})$/i)
      const origin = notion ? notion[1] : f.path
      const title = (f.text.match(/^#\s+(.+)$/m)?.[1] || stem.replace(/ [a-f0-9]{32}$/i, ''))
        .trim()
        .slice(0, 180)
      check(title, 'Title required')
      const links: string[] = [],
        broken: string[] = [],
        media: string[] = [],
        unsupported: string[] = [],
        external: string[] = []
      for (const x of f.text.matchAll(/!?\[[^\]\n]*\]\(([^)\n]+)\)/g)) {
        const raw = x[1].trim()
        if (/^https?:\/\//i.test(raw)) {
          external.push(raw)
          continue
        }
        if (raw.startsWith('#')) continue
        let target = ''
        try {
          target = posix.join(posix.dirname(f.path), decodeURIComponent(raw.split('#')[0]))
        } catch {}
        if (!map.has(target)) broken.push(raw)
        else if (isPage(target)) links.push(target)
        else if (mime(target) && map.get(target)?.data) media.push(target)
        else unsupported.push(target)
      }
      if (/<\/?[a-z][^>]*>|^\s*\|.*\||^:::|^\s*\$\$|^\s*\[.+\]:/im.test(f.text))
        unsupported.push('HTML, table, equation, reference or custom block')
      const duplicates = existing
        .filter(
          (d) =>
            d.title.toLowerCase() === title.toLowerCase() ||
            d.tags.includes('import-' + origin.toLowerCase())
        )
        .map((d) => d.id)
      for (const { record } of origins)
        if (record.origin === origin && !duplicates.includes(record.id)) duplicates.push(record.id)
      if (seen.has(title.toLowerCase()) || seen.has('id:' + origin)) duplicates.push('Within sample')
      seen.add(title.toLowerCase())
      seen.add('id:' + origin)
      return {
        path: f.path,
        origin,
        title,
        modified: f.modified,
        target: 'Research / Import rehearsal / ' + f.modified.slice(0, 10),
        links,
        broken,
        media,
        external,
        unsupported,
        duplicates,
      }
    })
  check(pages.length > 0, 'Select an extracted folder with Markdown pages.')
  const excluded = files
    .filter((f) => !isPage(f.path) && !pages.some((p) => p.media.includes(f.path)))
    .map((f) => f.path)
  const blocked =
    pages.some((p) => p.broken.length || p.unsupported.length || p.duplicates.length) ||
    !!excluded.length
  return { batch, format, pages, excluded, blocked, rehearsal: rehearsal() }
}
// Compare the complete native document, its placements, references and file identities.
// An external dependency on any retained member also protects its outgoing targets.
async function stamp(s: Scope, id: string) {
  const row = await s.one(
    `select to_jsonb(d) doc,
 (select jsonb_agg(m order by thread) from memberships m where m.document=d.id) placements,
 (select jsonb_agg(r order by id) from relations r where r.source=d.id) links,
 (select jsonb_agg(f.id order by id) from files f where f.document=d.id) files
 from documents d where d.workspace=$1 and d.id=$2`,
    id
  )
  return digest(JSON.stringify(row))
}
async function undo(s: Scope, batch: string, records: Input[]) {
  const keep = new Map<string, string>()
  const ids = records.map((r) => r.id)
  const edges = await s.rows(
    'select source,target from relations where workspace=$1 and target=any($2::uuid[])',
    ids
  )
  for (const r of records) {
    if ((await stamp(s, r.id)) !== r.stamp) keep.set(r.id, 'Edited, moved or relinked')
    const pinned = await s.rows(
      `select 1 from drafts where workspace=$1 and document=$2
 union all select 1 from current_ideas where workspace=$1 and pins::text like $3
 union all select 1 from research_log where workspace=$1 and data::text like $3
 union all select 1 from assistant_reviews where workspace=$1 and sources::text like $3
 union all select 1 from revisions where workspace=$1 and document<>$2 and body::text like $3
 union all select 1 from drafts where workspace=$1 and body::text like $3
 union all select 1 from assistant_clients where workspace=$1 and $2=any(documents)
 union all select 1 from news_marks where workspace=$1 and document=$2`,
      r.id,
      '%' + r.id + '%'
    )
    if (pinned.length) keep.set(r.id, 'Draft, citation or external reference')
  }
  for (let i = 0; i < ids.length; i++)
    for (const edge of edges)
      if (!keep.has(edge.target) && (!ids.includes(edge.source) || keep.has(edge.source)))
        keep.set(edge.target, 'Referenced by retained document')
  const archived = ids.filter((id) => !keep.has(id))
  for (const id of archived) await command(s, 'archive', { id, archived: true })
  return {
    batch,
    archived,
    conflicts: records
      .filter((r) => keep.has(r.id))
      .map((r) => ({ id: r.id, path: r.path, reason: keep.get(r.id) })),
  }
}
export async function adoption(s: Scope, op: string, b: Input) {
  if (op === 'inventory')
    return {
      rehearsal: rehearsal(),
      collections:
        await s.rows(`select a.name,a.id,count(distinct d.id) documents,count(distinct f.id) media,min(d.captured) as first,max(d.captured) as last
 from nodes a left join nodes t on t.parent=a.id left join nodes n on n.parent=t.id left join memberships m on m.thread=n.id left join documents d on d.id=m.document and not d.archived left join files f on f.document=d.id
 where a.workspace=$1 and a.kind='area' and not a.archived group by a.id order by a.name`),
      batches: await s.rows(
        'select batch,action,created from import_log where workspace=$1 order by created desc'
      ),
    }
  if (op === 'preview') return preview(s, b)
  check(rehearsal(), 'Import and undo require the isolated rehearsal database.')
  const batch = parse(z.string().regex(/^[0-9a-f]{64}$/), b.batch)
  const logs = await s.rows('select action,data from import_log where workspace=$1 and batch=$2', batch)
  if (op === 'import')
    guard(!logs.some((x) => x.action === 'undo'), 'Batch already undone. Review before retry.')
  const previous = logs.find((x) => x.action === op)
  if (previous) {
    if (op === 'import') guard((await preview(s, b.sample)).batch === batch, 'Sample changed.')
    return previous.data
  }
  let data: Input
  if (op === 'undo') {
    check(logs.length, 'Unknown import')
    data = await undo(s, batch, logs[0].data.records)
  } else {
    const p = await preview(s, b.sample)
    guard(p.batch === batch && !p.blocked, 'Changed input or unresolved differences. Preview again.')
    const files = parse(sample, b.sample).files
    const records: Input[] = []
    for (const x of p.pages) {
      const thread = await destination(s, 'Research', 'Import rehearsal', x.modified.slice(0, 10))
      const { id } = await command(s, 'create', {
        thread,
        title: x.title,
        kind: 'Page',
        tags: ['rehearsal'],
        plain: files.find((f) => f.path === x.path)!.text,
      })
      if (x.media.length) {
        const { body } = await s.one(
          'select body from revisions where workspace=$1 and document=$2 and version=1',
          id
        )
        for (const path of new Set(x.media)) {
          const media = await command(s, 'upload', {
            id,
            name: posix.basename(path),
            mime: mime(path),
            data: files.find((f) => f.path === path)!.data,
          })
          body.content.push({ type: 'media', attrs: { ...media, id: randomUUID() } })
        }
        await publish(
          s,
          await s.doc(id),
          await validate(s, id, { schema: 1, body }),
          'Imported attachments'
        )
      }
      records.push({ ...x, id })
    }
    for (const r of records) {
      for (const path of new Set(r.links))
        if (path !== r.path)
          await command(s, 'relate', {
            id: r.id,
            target: records.find((x) => x.path === path)!.id,
            kind: 'References',
          })
      r.stamp = await stamp(s, r.id)
    }
    data = { batch, format: p.format, records }
  }
  await s.rows(
    'insert into import_log(workspace,batch,action,actor,data) values($1,$2,$3,$4,$5)',
    batch,
    op,
    s.actor.name,
    data
  )
  return data
}
