const assert = require('node:assert/strict')
const fs = require('node:fs')
const { randomUUID } = require('node:crypto')
const { join } = require('node:path')
const paragraph = (text, refs, label) => ({ text, refs, label })
const narrative = {
  title: 'What the overnight queue concealed',
  deck: 'A shorter review window looked like a win. Following a change from handoff to release tells a different story.',
  summary:
    'The trial moved routine reviews into the afternoon. Engineers received feedback sooner, but the release team still waited for the same overnight checks. The biggest opportunity lies at the handoff between those teams.',
  sections: [
    {
      heading: 'The original question',
      paragraphs: [
        paragraph(
          'The delivery team wanted to know whether a second daily review would get fixes into production sooner. Its dashboard measured the interval between an author opening a request and a reviewer responding. Nobody was watching the interval between that response and the next release.',
          [1]
        ),
        paragraph(
          'To follow a single request through both queues, the team kept a log of its decisions. A change could move quickly through review and still spend most of its life waiting for a test environment.',
          [2, 3]
        ),
      ],
    },
    {
      heading: 'How the pilot unfolded',
      paragraphs: [
        paragraph(
          'One reviewer handled all routine changes after the morning briefing. A late submission waited until the next working day.',
          [2],
          '3 November'
        ),
        paragraph(
          'A second review window opened at four in the afternoon. The test environment was already committed to a scheduled run.',
          [2, 3],
          '10 November'
        ),
        paragraph(
          'A small documentation change reached release before lunch. A change that touched storage waited until the next evening.',
          [3],
          '17 November'
        ),
      ],
    },
    {
      heading: 'Where the delay moved',
      paragraphs: [
        paragraph(
          'The queue changed hands. Each reviewer now saw fewer open requests before signing off, while the release engineer inherited a longer list of approved changes. A team looking only at the first queue could reasonably conclude that the pilot worked.',
          [1, 2]
        ),
        paragraph(
          'This distinction matters for reporting. A review is an intermediate decision. A release is the event a customer experiences. The two clocks share a starting point but their end points answer different questions.',
          [3]
        ),
      ],
    },
    {
      heading: 'Options for the next cycle',
      paragraphs: [
        paragraph(
          'Keep the afternoon slot for low-risk work. Record the time when a change first becomes eligible for a test environment. This separates scheduling delays from technical failures.',
          [2],
          'Keep the slot'
        ),
        paragraph(
          'Reserve a short test window after each review. Stop the trial if it displaces emergency work or raises the number of failed checks.',
          [3],
          'Move the tests'
        ),
      ],
    },
    ...['Impact on support', 'Capacity on Fridays', 'Cost of exceptions', 'What to measure next'].map(
      (heading, i) => ({
        heading,
        paragraphs: [
          paragraph(
            [
              'Support needs a release date it can explain to customers. A review timestamp alone cannot answer that question.',
              'The last working day concentrated the effect of a missed check. A request approved in the afternoon could sit through the whole weekend.',
              'A high-priority exception gives one request an earlier release and may move several routine requests in the other direction.',
              'At the next review the team will compare elapsed time at each handoff and record the number of changes that had to be sent back.',
            ][i],
            [2]
          ),
          paragraph(
            'This synthetic exercise follows one team. Its schedule is useful for tracing how a change moves between queues, but the sample is too small to estimate an organization-wide effect. A longer trial should include weeks with holidays, incidents and unusually large submissions.',
            [1, 3]
          ),
        ],
      })
    ),
  ],
}
module.exports = async ({
  root,
  post,
  request,
  permit,
  invoke,
  tool,
  save,
  restricted,
  observation,
  history,
  pin,
}) => {
  const report = save.report
  const doc = await request('library/create', {
    title: 'Pilot log · synthetic fixture',
    kind: 'Note',
    tags: [],
    plain: 'Two queues and one test window.',
  })
  const source = { document: doc.id, version: 1, note: 'Pilot notes, synthetic data.' }
  const ext = await request('library/create', {
    title: 'Release ledger · synthetic fixture',
    kind: 'Note',
    tags: [],
    plain: 'Schedule record.',
  })
  const args = {
    report,
    base: 2,
    requestId: randomUUID(),
    addRefs: [source, { ...source, document: ext.id, note: 'Release windows.' }],
    findings: {
      ...save.findings,
      narrative,
      conflicts: 'Review latency fell while the overnight wait persisted.',
      limitations: 'Illustrative fixture. One team, no randomized comparison.',
      conclusion: 'Measure the full interval to release before expanding the trial.',
    },
  }
  const attempt = (b, status) => invoke('save', { ...args, ...b, requestId: randomUUID() }, status)
  await attempt({ addRefs: [source, pin] }, 400)
  await attempt({ addRefs: [{ ...source, document: randomUUID() }] }, 404)
  await attempt({ addRefs: [{ observation: restricted }] }, 404)
  await attempt({ addRefs: [] }, 400)
  await attempt({ base: 1 }, 409)
  await permit('news_file', false)
  await attempt({ addRefs: [{ observation }] }, 403)
  await permit('news_file')
  assert.equal((await post('list', { document: doc.id })).rows.length, 0)
  const x = await tool('save', args)
  assert.equal(x.seq, 3)
  assert.deepEqual(await tool('save', args), x)
  const result = (await tool('read', { report })).history
  assert.deepEqual(result.slice(1), history)
  assert.deepEqual(result[0].data.refs[0], history[0].data.refs[0])
  assert.equal(result[0].data.refs.length, 3)
  assert.equal((await post('list', { document: doc.id })).rows[0].title, narrative.title)
  const approved = await post('approve', { report, base: 3 })
  const url = 'research/' + report + '/' + approved.seq + '/pdf'
  const bytes = await request(url)
  fs.writeFileSync(join(root, 'narrative.pdf'), bytes)
  await attempt({ base: 4 }, 403)
  await post('save', {
    report,
    base: 4,
    findings: { ...args.findings, conclusion: 'Revised conclusion for the next cycle.' },
  })
  assert.deepEqual(await request(url), bytes)
  const other = await tool('start', {
    requestId: randomUUID(),
    topic: 'Methods',
    question: 'Can the two clocks be compared?',
    scope: 'Synthetic',
    output: 'Brief',
    refs: [source],
  })
  await tool('save', {
    ...save,
    report: other.report,
    base: 1,
    requestId: randomUUID(),
    addRefs: [{ observation }],
  })
  assert((await post('list', { observation })).rows.some((r) => r.report === other.report))
  console.log(
    'PASS additive narrative, rollback, scoped appends, stale/replay, immutable history and PDF',
    report
  )
  if (process.argv.includes('--reading-preview')) {
    console.log('Temporary fixture ready')
    await new Promise((resolve) => {
      const timer = setInterval(() => {
        if (fs.existsSync(join(root, 'finished'))) {
          clearInterval(timer)
          resolve()
        }
      }, 1000)
      timer.unref()
      setTimeout(() => {
        clearInterval(timer)
        resolve()
      }, 900000).unref()
    })
  }
}
