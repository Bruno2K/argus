import { createServer, request } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
const root = fileURLToPath(new URL('../apps/web/dist', import.meta.url))
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css',
  '.js': 'text/javascript',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
}
const origin = new URL(process.env.APP_ORIGIN ?? 'http://127.0.0.1:18128')
const api = new URL(process.env.API_URL ?? 'http://127.0.0.1:3100')
createServer(async (req, res) => {
  const fail = (code) => {
    res.writeHead(code, { 'content-type': 'text/plain' })
    res.end('Unavailable')
  }
  if (req.headers.host !== origin.host) return fail(403)
  const path = req.url.split('?')[0]
  if (path.startsWith('/api/')) {
    const proxy = request(
      {
        hostname: api.hostname,
        port: api.port,
        method: req.method,
        path: req.url,
        headers: {
          host: api.host,
          origin: req.headers.origin ?? '',
          ...(path.startsWith('/api/client/')
            ? { authorization: req.headers.authorization ?? '' }
            : { cookie: req.headers.cookie ?? '' }),
          'content-type': req.headers['content-type'] ?? '',
          accept: 'application/json',
        },
        timeout: 12000,
      },
      (reply) => {
        res.writeHead(reply.statusCode, reply.headers)
        reply.pipe(res)
      }
    )
    proxy.on('timeout', () => proxy.destroy())
    proxy.on('error', () => (res.headersSent ? res.destroy() : fail(502)))
    req.pipe(proxy)
    return
  }
  const asset = resolve(root, '.' + (path === '/' ? '/index.html' : path))
  if (!asset.startsWith(root + sep) || !types[extname(asset)]) return fail(404)
  try {
    const data = await readFile(asset)
    res.writeHead(200, {
      'Content-Type': types[extname(asset)],
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-cache',
      'Content-Security-Policy':
        "default-src 'self'; object-src 'none'; frame-ancestors 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; form-action 'self'; base-uri 'none'",
    })
    res.end(data)
  } catch {
    fail(404)
  }
}).listen(Number(process.env.WEB_PORT ?? 18128), process.env.WEB_BIND ?? '127.0.0.1', () =>
  console.log('Argus Librarian', origin.origin)
)
