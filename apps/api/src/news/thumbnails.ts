import { Scope, uuid } from '../library'
import { address, jpeg, failure, publisherHead, publisherImage } from './transport'
import { pictureFeed } from './model'

export const publisherPreviewAllowed = "(n.status='Active' and n.config->>'pagePreviews'='true' and n.config->>'kind'='Feed' and n.config->>'access'='true' and o.matched and nullif(o.data->>'url','') is not null)"

type PhotoSource = { url: string | null; page: string | null; home: string | null; imageOrigin: string | null }

// Resolve URLs from authorized records only. The DB session ends before any network I/O.
export async function photoSource(s: Scope, id: unknown): Promise<PhotoSource | undefined> {
  const result = await s.rows(
    `select case when n.status='Active' and n.config->>'endpoint'=$3 and n.config->>'thumbnails'='true'
       and p.config->>'endpoint'=$3 and p.config->>'thumbnails'='true' then o.data#>>'{thumbnail,url}' end as url,
     case when ${publisherPreviewAllowed} then o.data->>'url' end as page,
     n.config->>'home' as home, n.config->>'previewImageOrigin' as "imageOrigin"
     from news_observations o
     join news_sources n on n.workspace=o.workspace and n.id=o.source
     join news_policies p on p.workspace=o.workspace and p.source=o.source and p.version=o.version
     where o.workspace=$1 and o.id=$2`,
    uuid(id),
    pictureFeed
  )
  return result[0] as PhotoSource | undefined
}

export function imageFromHead(html: string) {
  const head = html.slice(0, 128 * 1024).split(/<\/head\b/i, 1)[0]
    .replace(/<!--[^]*?(?:-->|$)|<(script|style)\b[^>]*>[^]*?<\/\1\s*>/gi, '')
  const candidates = new Map<string, string>()
  for (const tag of head.matchAll(/<meta\b(?:[^"'>]|"[^"]*"|'[^']*')*>/gi)) {
    const attributes = new Map<string, string>()
    for (const token of tag[0].matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g))
      if (!attributes.has(token[1].toLowerCase()))
        attributes.set(token[1].toLowerCase(), token[2] ?? token[3] ?? token[4])
    const key = (attributes.get('property') || attributes.get('name'))?.toLowerCase()
    const content = attributes.get('content')?.trim().replace(/&amp;|&#38;|&#x26;/gi, '&')
    if (key && content && !candidates.has(key)) candidates.set(key, content)
  }
  return candidates.get('og:image:secure_url') || candidates.get('og:image') || candidates.get('twitter:image')
}

type Preview = { image: string | null; reason?: string; publisher?: boolean }
const cache = new Map<string, { expires: number; data: Promise<Preview> }>()
let fetching = 0

async function preview(source: PhotoSource): Promise<Preview> {
  if (source.url) {
    try {
      return { image: await jpeg(source.url) }
    } catch (error) {
      if (!source.page) throw error
    }
  }
  if (!source.page || !source.home) return { image: null, reason: 'No permitted preview available.' }
  const origin = address(source.home).origin
  const page = address(source.page)
  if (page.origin !== origin)
    return { image: null, reason: 'Article is outside the approved publisher origin.' }
  const metadata = await publisherHead(page.href, origin)
  const image = imageFromHead(metadata.text)
  if (!image) return { image: null, reason: 'Publisher does not advertise a preview image.' }
  const origins = source.imageOrigin ? [origin, address(source.imageOrigin).origin] : [origin]
  return { image: await publisherImage(address(image, page.href).href, origins), publisher: true }
}

export async function photo(source?: PhotoSource) {
  if (!(source?.url || source?.page) || process.env.ARGUS_NEWS_OFFLINE === '1')
    return { image: null, reason: 'No permitted preview available.' }
  const key = JSON.stringify(source)
  const entry = cache.get(key)
  if (entry && entry.expires > Date.now()) return entry.data
  if (fetching >= 6) return { image: null, reason: 'Image service busy. Try again later.' }
  if (cache.size >= 32) cache.delete(cache.keys().next().value!)
  fetching++
  const data = preview(source)
    .catch((e) => ({ image: null, reason: 'Preview unavailable · ' + failure(e) }))
    .finally(() => fetching--)
  cache.set(key, { expires: Date.now() + 600000, data })
  return data
}

