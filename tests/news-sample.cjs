// Only approved public feed metadata. No live database, secrets or model access.
const assert = require('node:assert/strict')
const diagnostics = require('node:diagnostics_channel')
const { receive } = require('../apps/api/dist/news/adapters')
const { failure, meters } = require('../apps/api/dist/news/transport')
const { decide, auto } = require('../apps/api/dist/news/model')
const { starters } = require('../apps/api/dist/news/catalog')
const allowed = starters.filter(auto)
const hosts = new Set(allowed.map((x) => new URL(x.endpoint).host))
const requests = []
diagnostics
  .channel('http.client.request.start')
  .subscribe(({ request }) => requests.push(request.getHeader('host')))
assert(
  !Object.keys(process.env).some((x) => /OPENAI|GEMINI|ANTHROPIC|MODEL_KEY|ARGUS_CLIENT_SECRET/.test(x))
)
async function check(c) {
  try {
    const b = await receive(c, {})
    const match = b.rows.filter((x) => decide(c, x).matched)
    console.log(
      c.name,
      b.code,
      b.fetched,
      'received',
      match.length,
      'matched',
      b.rows.length - match.length,
      'excluded',
      b.invalid,
      'invalid',
      b.rows.filter((r) => !r.published).length,
      'undated'
    )
    return !!b.rows.length
  } catch (e) {
    console.log(c.name, failure(e))
    return false
  }
}
;(async () => {
  const results = []
  for (const c of allowed) results.push(await check(c))
  assert(
    results[allowed.findIndex((x) => x.kind === 'YouTube')] &&
      results.some((ok, i) => ok && allowed[i].mode === 'MATCH')
  )
  assert(requests.length === meters.feed && requests.every((h) => hosts.has(h)) && !meters.playlist)
  console.log(
    'PASS instrumented public requests',
    requests.length,
    'only approved feeds, no model or playlist calls'
  )
})().catch(() => {
  console.error('Sample did not satisfy coverage or network check')
  process.exitCode = 1
})
