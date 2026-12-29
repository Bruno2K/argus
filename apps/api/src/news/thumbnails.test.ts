import { describe, expect, it } from 'vitest'
import { imageFromHead, photo } from './thumbnails'

describe('publisher preview metadata', () => {
  it('reads reordered attributes and prefers a secure Open Graph image', () => {
    const html = '<head><meta content="/fallback.jpg" name="twitter:image">' +
      '<META content="/preview.jpg?width=500&amp;height=260" property="og:image:secure_url"></head>'
    expect(imageFromHead(html)).toBe('/preview.jpg?width=500&height=260')
  })

  it('ignores markup in comments, script strings and the article body', () => {
    const tag = '<meta property="og:image" content="/unrelated.jpg">'
    expect(imageFromHead('<head><!-- ' + tag + ' --><script>var a=\'' + tag + '\'</script></head>' + tag)).toBeUndefined()
  })

  it('does not request any URL without an authorized feed thumbnail or publisher page', async () => {
    await expect(photo({ url: null, page: null, home: 'https://news.example.com/', imageOrigin: null }))
      .resolves.toEqual({ image: null, reason: 'No permitted preview available.' })
    await expect(photo({ url: null, page: 'https://foreign.example.com/story', home: 'https://news.example.com/', imageOrigin: null }))
      .resolves.toEqual({ image: null, reason: 'Article is outside the approved publisher origin.' })
  })
})

