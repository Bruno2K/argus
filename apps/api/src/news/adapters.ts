import { XMLParser, XMLValidator } from 'fast-xml-parser'
import { readFile } from 'node:fs/promises'
import { digest } from '../password'
import { Policy, pictureFeed, Release, auto } from './model'
import { address, permittedImage, endpoint, fetchMetadata, requireFeed, FeedError } from './transport'
import type { Input } from '../library'

export function safeText(x: unknown, n = 220) {
  const raw = typeof x === 'string' ? x : typeof x === 'number' ? String(x) : ''
  return raw
    .slice(0, 5000)
    .replace(
      /&(?:amp|lt|gt|quot|apos|#39|#8217|nbsp);/gi,
      (x) => ({ '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&nbsp;': ' ' })[x] || "'"
    )
    .replace(/<[^>]*>/g, ' ')
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/(?:argus4_|bearer |AIza|token=|password=|api[_-]?key=)\S+/gi, '[redacted]')
    .replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, n)
}
const array = (x: any): any[] => (Array.isArray(x) ? x : x == null ? [] : [x])
const value = (x: any): string =>
  String((Array.isArray(x) ? x[0] : x)?.['#text'] ?? (typeof x === 'string' ? x : ''))
function url(x: unknown, base?: string) {
  try {
    return typeof x === 'string' && x ? address(x.trim().replace(/&amp;/g, '&'), base).href : ''
  } catch {
    return ''
  }
}
function time(raw: string) {
  const t = Date.parse(raw)
  return Number.isFinite(t) &&
    /(\d{4})/.test(raw) &&
    /(Z|[+-]\d\d:?\d\d|GMT|UTC|[ECMP][SD]T)$/i.test(raw.trim())
    ? new Date(t).toISOString()
    : null
}
export function normalize(c: Policy, input: Input): Release | null {
  const link = url(input.url, c.endpoint || undefined)
  const provider = input.provider || link
  if (!provider) return null
  return {
    provider: digest(String(provider)),
    url: link,
    title: safeText(input.title, 350),
    description: c.excerpt ? safeText(input.description, 320) : '',
    author: safeText(input.author),
    category: safeText(input.category, 360),
    tags: safeText(input.tags, 360),
    section: safeText(input.section || c.scope),
    language: safeText(input.language, 40),
    published: time(input.published || ''),
    modified: time(input.modified || ''),
    media: url(input.media),
  }
}
const video = (id: string) =>
  /^[a-zA-Z0-9_-]{11}$/.test(id) ? 'https://www.youtube.com/watch?v=' + id : ''
export function parseFeed(c: Policy, xml: string) {
  requireFeed(
    !/<!\s*(DOCTYPE|ENTITY)|<\s*xi:include|<\?xml-stylesheet[^?]*\bSYSTEM/i.test(xml),
    'Unsafe XML'
  )
  requireFeed(XMLValidator.validate(xml) === true, 'Malformed XML')
  const obj = new XMLParser({
    ignoreAttributes: false,
    parseTagValue: false,
    processEntities: false,
    trimValues: true,
    htmlEntities: false,
  }).parse(xml)
  const root = obj.rss?.channel ?? obj.feed ?? obj['rdf:RDF']
  requireFeed(root && typeof root === 'object', 'Unsupported feed schema')
  const list = array(obj.feed ? root.entry : root.item)
  const channel = new URL(c.endpoint).searchParams.get('channel_id')
  if (c.kind === 'YouTube')
    requireFeed(
      obj.feed &&
        channel &&
        (!root['yt:channelId'] || [channel, channel.slice(2)].includes(root['yt:channelId'])),
      'Channel mismatch'
    )
  const rows: Release[] = []
  for (const x of list.slice(0, 200)) {
    if (!x || typeof x !== 'object') continue
    const yt = c.kind === 'YouTube'
    const id = value(x['yt:videoId']) || value(x.id).replace(/^yt:video:/, '')
    if (yt && (!video(id) || value(x['yt:channelId']) !== channel)) continue
    const links = array(x.link)
    const link = links.find((l) => !l?.['@_rel'] || l['@_rel'] === 'alternate')
    const item = normalize(c, {
      provider: yt ? id : value(x.guid) || value(x.id) || x['@_rdf:about'],
      url: yt
        ? video(id)
        : link?.['@_href'] || value(link) || (/^https:/.test(value(x.guid)) ? value(x.guid) : ''),
      title: value(x.title),
      description:
        value(x.summary) || value(x.description) || value(x['media:group']?.['media:description']),
      published: value(x.published) || value(x.pubDate) || value(x['dc:date']),
      modified: value(x.updated) || value(x['dcterms:modified']),
      author:
        value(x.author?.name) || value(x['dc:creator']) || value(x.author) || value(x['itunes:author']),
      category: array(x.category)
        .map((y) => y?.['@_term'] || value(y))
        .join('|'),
      language: x['@_xml:lang'] || root['@_xml:lang'] || value(root.language),
      tags: value(x['itunes:keywords']).replace(/,/g, '|'),
      media:
        array(x.enclosure)[0]?.['@_url'] || links.find((l) => l?.['@_rel'] === 'enclosure')?.['@_href'],
    })
    if (item && c.thumbnails && c.endpoint === pictureFeed) {
      for (const m of array(x['media:content'])) {
        const credit = safeText(value(m?.['media:credit']), 180)
        if (m?.['@_width'] !== '140' || !credit) continue
        try {
          item.thumbnail = { url: permittedImage(url(m['@_url'])).href, credit }
          break
        } catch {
          /* optional media */
        }
      }
    }
    if (item) rows.push(item)
  }
  requireFeed(!list.length || rows.length, 'No valid entries')
  return { rows, fetched: list.length, truncated: list.length > 200, invalid: list.length - rows.length }
}
export function validateEndpoint(c: Policy) {
  requireFeed(auto(c) && c.access && c.terms.trim(), 'Confirm metadata access first')
  const u = endpoint(c.endpoint)
  if (c.kind === 'YouTube')
    requireFeed(
      u.hostname === 'www.youtube.com' &&
        ['/feeds/videos.xml', '/xml/feeds/videos.xml'].includes(u.pathname) &&
        /^\?channel_id=UC[\w-]{22}$/.test(u.search),
      'Use the official channel feed'
    )
  else requireFeed(!/(^|\.)youtube\.com$/.test(u.hostname), 'Use the YouTube adapter')
  return u
}
export type Fetcher = typeof fetchMetadata
export async function receive(c: Policy, cursor: Input, fetcher: Fetcher = fetchMetadata) {
  validateEndpoint(c)
  const r = await fetcher(c.endpoint, cursor)
  const batch =
    r.code === 304 ? { rows: [], fetched: 0, truncated: false, invalid: 0 } : parseFeed(c, r.text)
  return { ...batch, code: r.code, bytes: r.bytes, next: r.next, requests: 1 }
}
// One verified uploads playlist. Explicit manual batches only. No credentials in URL or DB.
export async function reconcile(
  c: Policy,
  cursor: Input,
  fetcher: Fetcher = fetchMetadata,
  load = () => readFile('/run/secrets/argus_youtube', 'utf8')
) {
  const channel = validateEndpoint(c).searchParams.get('channel_id')
  requireFeed(channel && c.kind === 'YouTube' && c.playlist && c.cap >= 2, 'Backfill is disabled')
  const key = (await load().catch(() => '')).trim()
  requireFeed(/^[\w-]{20,120}$/.test(key), 'Local API key unavailable')
  const call = async (path: string, params: Record<string, string>) => {
    const r = await fetcher(
      'https://www.googleapis.com/youtube/v3/' + path + '?' + new URLSearchParams(params),
      {},
      key
    )
    return JSON.parse(r.text)
  }
  const verified = await call('channels', { part: 'contentDetails', id: channel })
  const uploads = verified.items?.[0]?.contentDetails?.relatedPlaylists?.uploads
  requireFeed(
    verified.items?.[0]?.id === channel && /^UU[\w-]{22}$/.test(uploads),
    'No verified uploads playlist'
  )
  const rows: Release[] = []
  let page = cursor.page || '',
    fetched = 0,
    requests = 1
  do {
    const data = await call('playlistItems', {
      part: 'snippet,contentDetails',
      playlistId: uploads,
      maxResults: '50',
      ...(page ? { pageToken: page } : {}),
    })
    requests++
    requireFeed(Array.isArray(data.items) && data.items.length <= 50)
    for (const item of data.items) {
      fetched++
      const x = item.snippet,
        id = item.contentDetails?.videoId
      if (!id || !video(id) || x?.videoOwnerChannelId !== channel || x?.playlistId !== uploads) continue
      rows.push(
        normalize(c, {
          provider: id,
          url: video(id),
          title: x.title,
          description: x.description,
          author: x.videoOwnerChannelTitle,
          published: item.contentDetails.videoPublishedAt,
        })!
      )
    }
    page = data.nextPageToken || ''
    requireFeed(typeof page === 'string' && page.length <= 600)
  } while (page && requests < c.cap)
  return {
    rows,
    fetched,
    requests,
    code: 200,
    bytes: 0,
    truncated: !!page,
    invalid: fetched - rows.length,
    next: { ...cursor, page },
  }
}
