const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')

module.exports = async ({ request }) => {
  const { defaults } = require('../apps/api/dist/news/model')
  const { fields } = require('../apps/api/dist/planning/model')
  const source = await request('news/source', {
    config: { ...defaults, name: 'Isolated L13 fixture', mode: 'ALL' },
  })
  const day = (await request('news')).settings.yesterday
  const names = ['First fixture release', 'Second fixture release', 'Third fixture release']
  for (const [i, title] of names.entries()) {
    await request('news/capture', {
      source: source.id,
      data: {
        title,
        url: 'https://example.org/l13/' + i,
        published: day + 'T15:00:00Z',
        author: 'Fixture',
        tags: '',
        language: 'en',
        description: 'Isolated metadata',
        category: 'Testing',
      },
    })
  }
  const list = async () =>
    (await request('news/browse', { view: 'latest' })).items.map((group) => group[0])
  const entries = await list()
  const [a, b, c] = names.map((title) => entries.find((x) => x.data.title === title))
  assert([a, b, c].every((x) => x && !x.saved && !x.important))
  const initial = await request('planning')
  const body = {
    title: 'Two sources fixture idea',
    requestId: randomUUID(),
    sources: [{ observation: a.id }, { observation: b.id }],
  }
  const idea = await request('news/combine', body)
  assert.deepEqual(await request('news/combine', body), idea)
  await request('news/combine', { ...body, title: 'Changed replay' }, 409)
  await request('news/mark', {
    observation: c.id,
    base: 0,
    important: true,
    reason: 'Independent fixture choice',
  })
  const after = await list()
  assert.deepEqual(
    after.filter((x) => x.important).map((x) => x.id),
    [c.id]
  )
  assert(after.every((x) => !x.saved))
  const ideas = (await request('planning')).ideas
  assert.equal(ideas.length, initial.ideas.length + 1)
  assert.equal(ideas.find((x) => x.id === idea.id).pins.length, 2)
  const other = await request('planning/idea', {
    title: 'Second fixture idea',
    note: 'Planning input',
    pins: [],
  })
  const plan = {
    plan: randomUUID(),
    ideas: [idea.id, other.id],
    fields: Object.fromEntries(fields.map((x) => [x, 'L13 fixture ' + x])),
  }
  const saved = await request('planning/plan', plan)
  assert.deepEqual(await request('planning/plan', plan), saved)
  await request('planning/plan', { ...plan, fields: { ...plan.fields, Goal: 'Changed payload' } }, 409)
  const output = await request('planning')
  const converted = new Set(output.plans.find((x) => x.id === saved.id).ideas)
  assert.deepEqual(converted, new Set([idea.id, other.id]))
  assert.equal(output.projects.length, initial.projects.length)
  for (const entry of [a, b]) {
    const story = await request('news/story', { observation: entry.id })
    assert(story.ideas.some((x) => x.id === idea.id && x.plans.some((p) => p.id === saved.id)))
  }
  assert.deepEqual((await request('news/story', { observation: c.id })).ideas, [])
  const doc = await request('library/create', {
    kind: 'Note',
    title: 'Home research fixture',
    tags: [],
    plain: 'Isolated evidence',
  })
  const report = await request('research/start', {
    topic: 'Fixture',
    question: 'What can be observed?',
    scope: 'Fixture only',
    output: 'Report',
    refs: [{ document: doc.id, version: 1, note: 'Evidence' }],
  })
  const home = await request('home')
  assert(home.research.some((x) => x.report === report.report && x.seq === 1 && !x.approved))
  const first = randomUUID(),
    second = randomUUID()
  const item = (id, name, dependencies = []) => ({
    id,
    name,
    spec: 'Isolated fixture',
    criteria: ['Exercise next item'],
    tasks: [],
    labels: [],
    due: '',
    sprint: '',
    dependencies,
  })
  const proposal = await request('planning/propose', {
    base: null,
    blueprint: {
      name: 'L13 fixture project',
      domain: 'Software',
      summary: 'Explicit owner choice',
      docs: [],
      links: [],
    },
    scope: {
      milestones: [],
      sprints: [],
      plans: [saved.id],
      items: [item(second, 'Dependent task', [first]), item(first, 'Ready task')],
    },
    reason: 'Isolated test',
  })
  const approved = await request('planning/approve', {
    proposal: proposal.id,
    reason: 'Fixture approval',
  })
  const finalHome = await request('home')
  assert(finalHome.projects.some((x) => x.id === approved.project && x.next?.id === first))
  console.log(
    'PASS two ordinary news sources, independent Watchlist, plan conversion, stable retries, source backlinks and Home research'
  )
}
