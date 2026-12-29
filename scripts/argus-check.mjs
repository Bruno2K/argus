// Read-only bridge preflight. Print only counts and capabilities, never library text.
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { createInterface } from 'node:readline'
const server = spawn(process.execPath, [fileURLToPath(new URL('argus-mcp.mjs', import.meta.url))], {
  stdio: 'pipe',
  windowsHide: true,
})
const lines = createInterface({ input: server.stdout })[Symbol.asyncIterator]()
const timer = setTimeout(() => server.kill(), 30000)
let id = 0
async function rpc(method, params = {}, notify = false) {
  server.stdin.write(
    JSON.stringify({ jsonrpc: '2.0', method, params, id: notify ? undefined : ++id }) + '\n'
  )
  if (notify) return
  const r = JSON.parse((await lines.next()).value)
  if (r.id !== id || r.error || r.result?.isError) throw Error()
  return r.result
}
async function tool(name, args = {}) {
  const r = await rpc('tools/call', { name: 'argus_' + name, arguments: args })
  return JSON.parse(r.content[0].text).data
}
try {
  await rpc('initialize', {
    protocolVersion: '2025-11-25',
    capabilities: {},
    clientInfo: { name: 'Windows attached preflight', version: '1' },
  })
  await rpc('notifications/initialized', {}, true)
  const tools = await rpc('tools/list')
  if (process.argv.includes('--call')) {
    const line = await createInterface({ input: process.stdin })[Symbol.asyncIterator]().next()
    const { operation, args = {} } = JSON.parse(line.value)
    if (!tools.tools.some((t) => t.name === 'argus_' + operation)) throw Error()
    const result = await tool(operation, args)
    console.log(JSON.stringify({ untrusted: true, data: result }))
    process.stdin.destroy()
  } else {
    const grant = await tool('capabilities')
    await tool('browse', { limit: 1 })
    const first = (await tool('search', { limit: 1 })).items[0]
    if (first) {
      const p = (await tool('read', { document: first.id, version: first.version })).passages[0]
      await tool('cite', { document: first.id, version: first.version, anchor: p.anchor })
    }
    console.log(
      JSON.stringify({
        authenticated: true,
        tools: tools.tools.length,
        workspace: grant.whole,
        permissions: grant.capabilities,
        readAndCite: !!first,
      })
    )
  }
} catch {
  console.error('Local client request failed. No private content printed.')
  process.exitCode = 1
} finally {
  clearTimeout(timer)
  server.stdin.end()
  server.kill()
}
