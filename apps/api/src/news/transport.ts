import { lookup } from 'node:dns/promises'
import { get } from 'node:https'
import { isIP } from 'node:net'
import { gunzipSync, inflateSync, brotliDecompressSync } from 'node:zlib'
import ip from 'ipaddr.js'

export const maxBytes = 2 * 1024 * 1024
export class FeedError extends Error {
  constructor(
    public reason: string,
    public delay = 0
  ) {
    super(reason)
  }
}
export function requireFeed(ok: unknown, msg = 'Invalid feed'): asserts ok {
  if (!ok) throw new FeedError(msg)
}
export function address(raw: string, base?: string) {
  const uri = new URL(raw, base)
  requireFeed(
    uri.protocol === 'https:' &&
      !uri.port &&
      !uri.username &&
      !uri.password &&
      raw.length <= 1600 &&
      !/[\u0000-\u0020\\]/.test(raw) &&
      /^[a-z\d][a-z\d.-]*\.[a-z]{2,}$/i.test(uri.hostname) &&
      !/(^|\.)(localhost|local|lan|home|internal|test|invalid|onion|arpa|example|corp)$/i.test(
        uri.hostname
      ) &&
      !isIP(uri.hostname),
    'Public HTTPS address required'
  )
  uri.hash = ''
  for (const k of [...uri.searchParams.keys()]) {
    requireFeed(
      !/pass|token|secret|key|session|auth|signature|credential|^sig$|bearer|cookie|jwt|code$/i.test(k),
      'Private links are unsupported'
    )
    if (/^(utm_.+|fbclid|gclid|mc_eid|mc_cid)$/i.test(k)) uri.searchParams.delete(k)
  }
  requireFeed(
    !/argus4_|AIza[\w-]{24}|eyJ[\w-]+\./i.test(decodeURIComponent(uri.href)),
    'Private links are unsupported'
  )
  return uri
}
export function publicIP(value: string) {
  if (!isIP(value)) return false
  const a = ip.parse(value)
  return a.range() === 'unicast' && (a.kind() === 'ipv4' || /^[23]/.test(a.toString()))
}
export function endpoint(raw: string) {
  const u = address(raw)
  requireFeed(!/%(?:0a|0d|00)|%25(?:0a|0d)|[?&][^=&]+=.{250}/i.test(raw), 'Invalid public URL')
  // URL input never carries API keys. Credentials for the optional adapter use
  // a separate host-bound header and cannot follow redirects.
  for (const k of u.searchParams.keys())
    requireFeed(
      ['channel_id', 'feed', 'format', 'lang', 'category', 'id', 'section'].includes(k),
      'Unsupported feed query parameter'
    )
  requireFeed(
    !/^(?:.*\.)?(?:openai\.com|anthropic\.com|googleapis\.com|x\.com|twitter\.com|gmail\.com|localhost)$/i.test(
      u.hostname
    ),
    'This host is manual only'
  )
  return u
}
export function redirect(u: URL, to: string) {
  const next = endpoint(new URL(to, u).href)
  requireFeed(next.origin === u.origin, 'Redirect needs owner review')
  return next
}
export function decode(bytes: Buffer, encoding?: string) {
  requireFeed(bytes.length <= maxBytes, 'Response too large')
  const opts = { maxOutputLength: maxBytes }
  if (!encoding || encoding === 'identity') return bytes
  if (encoding === 'gzip') return gunzipSync(bytes, opts)
  if (encoding === 'deflate') return inflateSync(bytes, opts)
  if (encoding === 'br') return brotliDecompressSync(bytes, opts)
  throw new FeedError('Unsupported compression')
}
type Cursor = { etag?: string; modified?: string }
type Result = { code: number; text: string; next: Cursor; bytes: number }
export const meters = { feed: 0, playlist: 0 }
export async function fetchMetadata(raw: string, cursor: Cursor = {}, apiKey?: string): Promise<Result> {
  return request(raw, cursor, apiKey, false)
}
export function permittedImage(raw: string) {
  const u = address(raw)
  requireFeed(
    u.hostname === 'i.guim.co.uk' &&
      /^\/img\/media\/[a-f0-9]{40}\/[\w./-]+\.jpe?g$/i.test(u.pathname) &&
      /^\?width=140&quality=\d{1,2}&auto=format&fit=max&s=[a-f0-9]{32}$/.test(u.search)
  )
  return u
}
export async function jpeg(raw: string) {
  const r = await request(raw, {}, undefined, true)
  return 'data:image/jpeg;base64,' + r.text
}
export function smallPhoto(b: Buffer, limit = 150000, maxWidth = 280, maxHeight = 400) {
  requireFeed(
    b.length >= 128 &&
      b.length <= limit &&
      b.readUInt16BE(0) === 0xffd8 &&
      b.readUInt16BE(b.length - 2) === 0xffd9
  )
  for (let i = 2; i + 10 < b.length; ) {
    requireFeed(b[i] === 255)
    const marker = b[i + 1],
      len = b.readUInt16BE(i + 2)
    requireFeed(len >= 2 && i + 2 + len <= b.length && marker !== 0xda)
    if (marker === 192 || marker === 194) {
      const height = b.readUInt16BE(i + 5),
        width = b.readUInt16BE(i + 7)
      requireFeed(width >= 40 && height >= 24 && width <= maxWidth && height <= maxHeight)
      return b.toString('base64')
    }
    i += len + 2
  }
  throw new FeedError('Not a thumbnail')
}
type PreviewRequest = { use: 'head' | 'image'; origins: string[] }

export function publisherHead(raw: string, origin: string) {
  return request(raw, {}, undefined, false, { use: 'head', origins: [origin] })
}

export async function publisherImage(raw: string, origins: string[]) {
  const result = await request(raw, {}, undefined, false, { use: 'image', origins })
  return result.text
}

async function request(
  raw: string,
  cursor: Cursor,
  apiKey: string | undefined,
  photo: boolean,
  preview?: PreviewRequest
): Promise<Result> {
  const headOnly = preview?.use === 'head'
  const previewImage = preview?.use === 'image'
  const budget = headOnly ? 128 * 1024 : previewImage ? 768 * 1024 : photo ? 150000 : maxBytes
  const api = !!apiKey
  let u = preview ? address(raw) : photo ? permittedImage(raw) : api ? new URL(raw) : endpoint(raw)
  if (preview) requireFeed(preview.origins.includes(u.origin), 'Publisher origin is not approved')
  if (api)
    requireFeed(
      u.origin === 'https://www.googleapis.com' &&
        !u.username &&
        !u.password &&
        ['/youtube/v3/channels', '/youtube/v3/playlistItems'].includes(u.pathname)
    )
  const until = Date.now() + 7500
  for (let i = 0; i < 3; i++) {
    const host = u.hostname
    const answers = await Promise.race([
      lookup(host, { all: true }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new FeedError('DNS timeout')), 2000).unref()
      ),
    ])
    requireFeed(answers.length && answers.every((x) => publicIP(x.address)), 'Address blocked')
    const pinned = answers.find((x) => x.family === 4) ?? answers[0]
    requireFeed(Date.now() < until, 'Timeout')
    const headers: Record<string, string> = {
      'User-Agent': 'ArgusLibrarian/0.5 (personal feed reader)',
      Accept: headOnly ? 'text/html' : previewImage ? 'image/jpeg, image/png' : photo
        ? 'image/jpeg'
        : api
          ? 'application/json'
          : 'application/rss+xml, application/atom+xml, application/xml, text/xml',
      'Accept-Encoding': photo || preview ? 'identity' : 'gzip',
    }
    if (apiKey) headers['X-Goog-Api-Key'] = apiKey
    if (cursor.etag) headers['If-None-Match'] = cursor.etag
    if (cursor.modified) headers['If-Modified-Since'] = cursor.modified
    const result = await new Promise<Result | URL>((resolve, reject) => {
      // Connect directly to the vetted IP, preserving the original SNI and TLS verification.
      meters[api ? 'playlist' : 'feed']++
      const req = get(
        {
          hostname: pinned.address,
          family: pinned.family,
          servername: host,
          port: 443,
          path: u.pathname + u.search,
          agent: false,
          headers: { ...headers, Host: host },
          maxHeaderSize: 16384,
          signal: AbortSignal.timeout(Math.max(1, until - Date.now())),
        },
        (res) => {
          const code = res.statusCode ?? 0
          const h = res.headers
          try {
            const mime = h['content-type']?.split(';')[0].trim().toLowerCase()
            if (preview) requireFeed(!h['content-encoding'] || h['content-encoding'] === 'identity')
            if (photo)
              requireFeed(
                code === 200 &&
                  h['content-type']?.split(';')[0].trim() === 'image/jpeg' &&
                  (!h['content-encoding'] || h['content-encoding'] === 'identity')
              )
            if (code === 304 && !api && !preview) {
              res.destroy()
              return resolve({
                code,
                text: '',
                next: { etag: cursor.etag, modified: cursor.modified },
                bytes: 0,
              })
            }
            if ([301, 302, 303, 307, 308].includes(code) && h.location && !api) {
              res.destroy()
              if (preview) {
                const next = address(new URL(h.location, u).href)
                requireFeed(next.origin === u.origin && preview.origins.includes(next.origin), 'Preview redirects must stay on the approved origin')
                return resolve(next)
              }
              return resolve(redirect(u, h.location))
            }
            if (code !== 200) {
              const retry = h['retry-after'] || ''
              const wait = /^\d+$/.test(retry)
                ? Number(retry)
                : Math.ceil((Date.parse(retry) - Date.now()) / 1000)
              throw new FeedError('HTTP ' + code, Math.max(0, Math.min(86400, wait || 0)))
            }
            if (headOnly) requireFeed(mime === 'text/html', 'Publisher page is not HTML')
            if (previewImage) requireFeed(mime === 'image/jpeg' || mime === 'image/png', 'Unsupported preview image')
            if (!headOnly) requireFeed(Number(h['content-length'] || 0) <= budget, 'Response too large')
            const chunks: Buffer[] = []
            let size = 0
            res.on('error', reject)
            const completeHead = () => {
              resolve({ code, bytes: size, next: {}, text: Buffer.concat(chunks).toString('utf8') })
              res.destroy()
            }
            res.on('data', (b: Buffer) => {
              if (headOnly) {
                const part = b.subarray(0, budget - size)
                chunks.push(part)
                size += part.length
                const end = chunks.length > 1 ? Buffer.concat(chunks.slice(-2)) : part
                if (size >= budget || /<\/head\s*>/i.test(end.toString('latin1'))) completeHead()
                return
              }
              size += b.length
              if (size > budget) {
                reject(new FeedError('Response too large'))
                res.destroy()
              } else chunks.push(b)
            })
            res.on('end', () => {
              if (headOnly) return completeHead()
              try {
                const bytes = decode(Buffer.concat(chunks), h['content-encoding'])
                const tag = h.etag,
                  mod = h['last-modified']
                resolve({
                  code,
                  text: previewImage
                    ? linkImage(bytes, mime, budget)
                    : photo ? smallPhoto(bytes)
                    : new TextDecoder('utf-8', { fatal: true }).decode(bytes),
                  bytes: bytes.length,
                  next: {
                    etag: tag && /^(W\/)?"[\x21-\x7e]{1,180}"$/.test(tag) ? tag : undefined,
                    modified:
                      mod && Number.isFinite(Date.parse(mod)) ? new Date(mod).toUTCString() : undefined,
                  },
                })
              } catch {
                reject(new FeedError('Invalid or oversized response'))
              }
            })
          } catch (e) {
            res.destroy()
            reject(e)
          }
        }
      )
      req.once('error', reject)
    })
    if (!(result instanceof URL)) return result
    u = result
  }
  throw new FeedError('Redirect limit')
}
function linkImage(bytes: Buffer, mime: string | undefined, budget: number) {
  const limit = 2048
  if (mime === 'image/jpeg')
    return 'data:image/jpeg;base64,' + smallPhoto(bytes, budget, limit, limit)
  requireFeed(
    mime === 'image/png' && bytes.length >= 33 &&
    bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) &&
    bytes.toString('ascii', 12, 16) === 'IHDR'
  )
  const width = bytes.readUInt32BE(16)
  const height = bytes.readUInt32BE(20)
  requireFeed(width >= 40 && height >= 24 && width <= limit && height <= limit)
  return 'data:image/png;base64,' + bytes.toString('base64')
}

export function failure(e: unknown) {
  if (e instanceof FeedError) return e.reason
  return ['AbortError', 'TimeoutError'].includes((e as Error)?.name)
    ? 'Timeout'
    : 'Unavailable · check endpoint or format'
}
