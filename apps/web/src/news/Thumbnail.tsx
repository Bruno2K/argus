import { useRef, useEffect, useState } from 'react'
import { post } from './shared'
export function SourceThumbnail({ publisher }: { publisher: string }) {
  const initials = (publisher.trim().match(/[\p{L}\p{N}]+/gu) ?? ['?'])
    .slice(0, 2).map((word) => Array.from(word)[0]).join('').toUpperCase()
  return <span className="newsSourceTile" aria-label={publisher + ' source thumbnail'} title={publisher}>
    <span aria-hidden="true">{initials}</span><small>Source</small>
  </span>
}

export function Thumbnail({ id, credit, publisher, explain, fallback = false, permitted = true }: {
  id: string
  credit?: string
  publisher?: string
  explain?: boolean
  fallback?: boolean
  permitted?: boolean
}) {
  const [image, show] = useState('')
  const [wide, setWide] = useState(false)
  const [isPublisher, markPublisher] = useState(false)
  const [reason, fail] = useState('')
  const anchor = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!permitted) return
    let active = true
    show('')
    setWide(false)
    fail('')
    markPublisher(false)
    const observer = new IntersectionObserver(
      (rows) => {
        if (!rows.some((r) => r.isIntersecting)) return
        observer.disconnect()
        post<{ image: string | null; reason?: string; publisher?: boolean }>('thumbnail', { id })
          .then((r) => {
            if (active && r.image && /^data:image\/(?:jpeg|png);base64,/.test(r.image)) {
              markPublisher(!!r.publisher)
              show(r.image)
            } else if (active) fail(r.reason || 'No preview available.')
          })
          .catch(() => {
            if (active) fail('Image access disabled or unavailable.')
          })
      },
      { rootMargin: '150px' }
    )
    observer.observe(anchor.current!)
    return () => {
      active = false
      observer.disconnect()
    }
  }, [id, permitted])
  return (
    <>
      <span ref={anchor} className={fallback ? 'newsMediaAnchor' : undefined} aria-hidden="true" />
      {fallback && (!image || !permitted) && <SourceThumbnail publisher={publisher || 'Unknown publisher'} />}
      {explain && reason && <small>{reason}</small>}
      {image && permitted && (
        <figure className={fallback && wide ? 'newsPicture newsWidePreview' : 'newsPicture'}>
          <img
            loading="lazy"
            referrerPolicy="no-referrer"
            src={image}
            alt=""
            onLoad={fallback ? (event) => setWide(event.currentTarget.naturalWidth >= 360) : undefined}
            onError={() => {
              show('')
              fail('Image could not be displayed.')
            }}
          />
          <figcaption>{isPublisher ? 'Publisher preview · ' + publisher : credit}</figcaption>
        </figure>
      )}
    </>
  )
}
