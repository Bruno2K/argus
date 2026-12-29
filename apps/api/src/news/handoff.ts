import { z } from 'zod'
import { Scope, Input, check, uuid, organize } from '../library'
import { portfolio, parse } from '../planning/portfolio'
import { command } from '../content'
import { dayAt } from './model'
export async function destination(s: Scope, root: string, topic: string, day: string) {
  let parent = (
    await s.one('select id from nodes where workspace=$1 and system_key=$2 and not archived', root)
  ).id
  for (const [kind, name] of [
    ['topic', topic],
    ['thread', day],
  ]) {
    const old = (
      await s.rows(
        'select id,archived,kind from nodes where workspace=$1 and parent=$2 and lower(name)=lower($3)',
        parent,
        name
      )
    )[0]
    check(!old || (!old.archived && old.kind === kind), 'Destination unavailable')
    parent = old?.id ?? (await organize(s, 'add-node', { parent, kind, name, day })).id
  }
  return parent
}
export async function act(s: Scope, b: Input) {
  const row = await s.one(
    `select o.id,o.item,o.data,o.observed,p.config from news_observations o join news_policies p using(workspace,source,version)
 where o.workspace=$1 and o.id=$2`,
    uuid(b.id)
  )
  const item = row.item
  if (b.edition)
    await s.one(
      'select id from news_editions where workspace=$1 and id=$2 and $3=any(entries)',
      uuid(b.edition),
      row.id
    )
  await s.rows('insert into news_marks(workspace,item) values($1,$2) on conflict do nothing', item)
  if (b.edition)
    await s.rows(
      'insert into news_positions(workspace,edition,item) values($1,$2,$3) on conflict(workspace,edition) do update set item=$3',
      b.edition,
      item
    )
  if (b.action === 'save' || b.action === 'unsave') {
    return s.one(
      'update news_marks set saved=$3,updated=now() where workspace=$1 and item=$2 returning saved',
      item,
      b.action === 'save'
    )
  }
  if (['Read', 'Watched', 'Skipped', 'Unread', 'Resume here'].includes(b.action)) {
    if (b.action !== 'Resume here')
      await s.rows(
        'update news_marks set state=$3,updated=now() where workspace=$1 and item=$2',
        item,
        b.action
      )
    return { item }
  }
  check(['reference', 'idea', 'research'].includes(b.action))
  const m = await s.one('select * from news_marks where workspace=$1 and item=$2', item)
  const meta = row.data,
    c = row.config
  check(meta.url, 'No public reference link')
  const day = dayAt(new Date(meta.published || row.observed), c.zone)
  const thread = await destination(s, 'Newsletters', c.topic, day)
  const title = (meta.title || c.name + ' · ' + day).slice(0, 174)
  let id = m.document
  if (!id) {
    const plain = [
      meta.url,
      c.name + ' · ' + (meta.published || 'Undated · observed ' + day),
      meta.author,
      meta.description,
      'Observation ' + row.id,
    ]
      .filter(Boolean)
      .join('\n')
    id = (await command(s, 'create', { kind: 'Note', title, plain, tags: ['newsletter'], thread })).id
    await s.rows(
      'update news_marks set document=$3,evidence=$4 where workspace=$1 and item=$2',
      item,
      id,
      row.id
    )
  } else await organize(s, 'file', { id, thread })
  if (b.action === 'research') {
    const dest = await destination(s, 'Research', 'Newsletter requests', day)
    await organize(s, 'file', { id, thread: dest })
    await s.rows('update news_marks set research=$3 where workspace=$1 and item=$2', item, dest)
  }
  if (b.action === 'idea' && !m.idea) {
    const note = parse(z.string().trim().min(1).max(2000), b.note)
    const original = await s.one(
      "select body#>>'{content,0,attrs,id}' as anchor from revisions where workspace=$1 and document=$2 and version=1",
      id
    )
    const idea = await portfolio(s, 'idea', {
      title,
      note,
      pins: [{ document: id, version: 1, anchor: original.anchor }],
    })
    await s.rows('update news_marks set idea=$3 where workspace=$1 and item=$2', item, idea.id)
  }
  return { document: id }
}
