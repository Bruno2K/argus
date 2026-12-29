import { z } from 'zod'
import { randomUUID } from 'node:crypto'
import { ConflictException } from '@nestjs/common'
import { check, Scope, uuid, Input, organize } from '../library'
import { fields, domains, Dataset, ProjectFolder, Pin, Blueprint, Proposal } from './model'
export const key = z.string().uuid().toLowerCase()
export const short = z.string().trim().min(1).max(160)
export const prose = z.string().trim().max(12000)
export const required = prose.min(1)
export const unique = (list: string[]) => new Set(list).size === list.length
export const keys = z.array(key).max(500).refine(unique, 'Duplicate reference')
export function parse<T>(schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data)
  if (!result.success) {
    const i = result.error.issues[0]
    check(false, (i.path.join(' · ') || 'Input') + ' — ' + i.message)
  }
  return result.data
}
export function guard(
  ok: boolean,
  msg = 'Another edit was saved first. Reload and compare before continuing.'
) {
  if (!ok) throw new ConflictException(msg)
}
const pin = z.strictObject({
  document: key,
  version: z.number().int().positive().max(2147483647),
  anchor: key,
})
const links = z.strictObject({
  kind: z.enum(['Repository', 'Reference', 'Infrastructure']),
  url: z
    .string()
    .trim()
    .max(500)
    .refine((value) => {
      try {
        const u = new URL(value)
        return (
          u.protocol === 'https:' &&
          !u.username &&
          !u.password &&
          !u.hash &&
          !u.search &&
          /^https:\/\/[a-z0-9.-]+(:\d+)?(\/[A-Za-z0-9._/-]*)?$/i.test(value) &&
          !/(?:gh[pousr]_|github_pat_|glpat-|sk-|AKIA)[a-z0-9_-]{10,}/i.test(value)
        )
      } catch {
        return false
      }
    }, 'Use a public-format HTTPS address without credentials, query or fragment.'),
})
export const projectSchema = z.strictObject({
  name: short,
  domain: z.enum(domains),
  summary: prose,
  docs: keys,
  links: z.array(links).max(25),
})
export async function blueprint(s: Scope, input: unknown) {
  const p = parse(projectSchema, input)
  check(
    !/(?:https?:\/\/[^\s/]*@|\b(?:password|secret|api[_-]?key|token)\s*=\s*\S+|\bbearer\s+[a-z0-9._-]{10,}|(?:gh[pousr]_|github_pat_|glpat-|sk-|AKIA)[a-z0-9_-]{10,}|-----BEGIN [A-Z ]*PRIVATE KEY-----)/i.test(
      p.name + '\n' + p.summary
    ),
    'Remove credentials from the project brief.'
  )
  check(
    p.domain === 'Software' ||
      p.links.every(
        (l) => l.kind === 'Reference' && !/github\.com|gitlab\.com|bitbucket\.org|\.git$/i.test(l.url)
      ),
    'Only software projects support code and infrastructure links.'
  )
  check(
    (
      await s.rows(
        'select id from documents where workspace=$1 and not archived and id=any($2::uuid[])',
        p.docs
      )
    ).length === p.docs.length,
    'Document unavailable'
  )
  return p
}
export async function createProject(s: Scope, p: Blueprint) {
  return s.one(
    'insert into projects(workspace,name,domain,summary,docs,links) values($1,$2,$3,$4,$5,$6) returning id',
    p.name,
    p.domain,
    p.summary,
    p.docs,
    JSON.stringify(p.links)
  )
}
export async function portfolio(s: Scope, op: string, b: Input) {
  if (op === 'brief') {
    const { project, id, thread, from } = parse(
      z.strictObject({
        project: key,
        id: key,
        thread: key.optional(),
        from: key.optional(),
      }),
      b
    )
    check(thread || from, 'Choose a project thread')
    return organize(s, thread ? 'file' : 'unlink', { id, project, thread: thread ?? from, from })
  }
  if (op === 'idea') {
    const idea = parse(z.strictObject({ title: short, note: prose, pins: z.array(pin).max(30) }), b)
    check(unique(idea.pins.map((x) => JSON.stringify(x))), 'Duplicate passage')
    for (const p of idea.pins)
      await s.one(
        `select r.id from revisions r join documents d on d.id=r.document
 where r.workspace=$1 and d.id=$2 and not d.archived and r.version=$3
 and exists(select 1 from jsonb_array_elements(r.body->'content') n where n->'attrs'->>'id'=$4)`,
        p.document,
        p.version,
        p.anchor
      )
    return s.one(
      'insert into ideas(workspace,title,note,pins) values($1,$2,$3,$4) returning id',
      idea.title,
      idea.note,
      JSON.stringify(idea.pins)
    )
  }
  if (op === 'plan') {
    const values = parse(
      z.strictObject(Object.fromEntries(fields.map((k) => [k, k === 'Title' ? short : required]))),
      b.fields
    )
    const ids = parse(keys, b.ideas)
    const plan = b.plan ? uuid(b.plan) : randomUUID()
    const prior = b.plan
      ? (
          await s.rows(
            'select * from plan_editions where workspace=$1 and plan=$2 order by version desc limit 1',
            plan
          )
        )[0]
      : null
    if (s.actor.client && b.plan) check(prior, 'Plan unavailable')
    if (
      !s.actor.client &&
      prior?.version === 1 &&
      !b.base &&
      JSON.stringify(ids) === JSON.stringify(prior.ideas) &&
      fields.every((field) => values[field] === prior.fields[field])
    ) {
      return { id: prior.id, plan: prior.plan, version: prior.version }
    }
    guard((prior?.id ?? null) === (b.base ?? null))
    check(
      ids.length > 0 &&
        (await s.rows('select id from ideas where workspace=$1 and id=any($2::uuid[])', ids)).length ===
          ids.length,
      'Choose ideas from this library'
    )
    check(
      !prior || prior.ideas.every((id: string) => ids.includes(id)),
      'Preserve the original source ideas'
    )
    return s.one(
      'insert into plan_editions(workspace,plan,version,fields,ideas,actor) values($1,$2,$3,$4,$5,$6) returning id,plan,version',
      plan,
      (prior?.version ?? 0) + 1,
      values,
      ids,
      s.actor.name
    )
  }
  if (op === 'project') return createProject(s, await blueprint(s, b))
  check(false, 'Unknown planning action')
}
export async function dataset(s: Scope): Promise<Dataset> {
  const docs = await s.rows(
    'select id,title,head from documents where workspace=$1 and not archived order by title,id'
  )
  const allowed = new Set(docs.map((d) => d.id))
  const ideas = await s.rows('select * from current_ideas where workspace=$1 order by created desc,id')
  const sources =
    await s.rows(`select distinct p->>'document' doc,p->>'anchor' anchor,p->>'version' v,d.title,
 left((select string_agg(t#>>'{}',' ') from jsonb_path_query(n,'strict $.** ? (@.type() == "object" && exists(@.text)).text'::jsonpath,'{}',true) t),240) excerpt
 from ideas i cross join lateral jsonb_array_elements(i.pins) p
 join documents d on d.id=(p->>'document')::uuid and not d.archived and d.workspace=i.workspace
 join revisions r on r.document=d.id and r.version=(p->>'version')::int
 cross join lateral jsonb_array_elements(r.body->'content') n
 where i.workspace=$1 and n->'attrs'->>'id'=p->>'anchor'`)
  for (const i of ideas)
    i.pins = i.pins.flatMap((p: Pin) => {
      const x = sources.find(
        (v) => v.doc === p.document && v.anchor === p.anchor && Number(v.v) === p.version
      )
      return x ? [{ ...p, title: x.title, excerpt: x.excerpt }] : []
    })
  const clean = (p: Blueprint) => ({ ...p, docs: p.docs.filter((id) => allowed.has(id)) })
  const folders: ProjectFolder[] = await s.rows(`select pt.id as project,pt.topic,
    jsonb_agg(jsonb_build_object('id',t.id,'name',t.name,'docs',array(
      select m.document from memberships m join documents d on d.workspace=m.workspace and d.id=m.document
      where m.workspace=t.workspace and m.thread=t.id and not d.archived order by d.title,d.id
    )) order by t.position,t.id) as threads
    from project_topics pt join nodes t on t.workspace=pt.workspace and t.parent=pt.topic
    where pt.workspace=$1 group by pt.id,pt.topic order by pt.id`)
  // projects.docs remains the immutable creation snapshot. Preserve its order
  // for original links, then append new links from the shared filing model.
  const projects = (
    await s.rows('select * from current_projects where workspace=$1 order by created desc,id')
  ).map((p) => {
    const folder = folders.find((f) => f.project === p.id)!
    const links = new Set<string>(folder.threads.flatMap((t) => t.docs))
    const original = p.docs.filter((id: string) => links.delete(id))
    return { ...p, docs: [...original, ...links] }
  })
  const proposals = (
    await s.rows('select * from proposals where workspace=$1 order by created desc,id')
  ).map((p) => ({ ...p, blueprint: p.blueprint ? clean(p.blueprint) : null }) as Proposal)
  return {
    docs,
    folders,
    ideas,
    projects: projects as Dataset['projects'],
    proposals,
    plans: await s.rows('select * from plan_editions where workspace=$1 order by created desc,id'),
    decisions: await s.rows('select * from decisions where workspace=$1 order by created desc,id'),
    roadmaps: await s.rows(
      'select * from roadmaps where workspace=$1 order by version desc,created desc,id'
    ),
    events: await s.rows('select * from work_events where workspace=$1 order by created desc,id'),
  }
}
