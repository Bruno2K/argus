import PDFDocument from 'pdfkit'
import type { Input } from '../library'

// Let the same typesetter measure and wrap. Add page numbers after all automatic breaks.
export async function render(r: Input, version: number, origin: string) {
  const doc = new PDFDocument({
    size: 'A4',
    margins: { top: 61, left: 54, right: 54, bottom: 62 },
    bufferPages: true,
    info: { Title: r.narrative?.title ?? r.question, Author: 'Argus' },
  })
  const chunks: Buffer[] = []
  const result = new Promise<Buffer>((resolve, reject) => {
    doc
      .on('data', (b) => chunks.push(b))
      .on('error', reject)
      .on('end', () => resolve(Buffer.concat(chunks)))
  })
  for (const [name, weight] of [
    ['regular', 400],
    ['bold', 700],
  ] as const)
    doc.registerFont(
      name,
      require.resolve('@fontsource/noto-sans/files/noto-sans-latin-' + weight + '-normal.woff')
    )
  const ink = '#202439',
    blue = '#354ea9'
  function section(label: string, body: string, link?: string) {
    doc.font('bold').fontSize(12)
    const need = doc.heightOfString(label) + 45
    if (doc.y + need > doc.page.height - 62) doc.addPage()
    doc.fillColor(blue).text(label).moveDown(0.25)
    doc
      .font('regular')
      .fontSize(10.5)
      .fillColor(link ? blue : ink)
      .text(body, { lineGap: 2, ...(link ? { link, underline: true } : {}) })
      .moveDown(0.85)
  }
  const article = r.narrative
  doc
    .font('bold')
    .fontSize(22)
    .fillColor(ink)
    .text(article?.title ?? r.question)
    .moveDown(0.5)
  if (article) {
    doc.font('regular').fontSize(13).text(article.deck, { lineGap: 2 }).moveDown()
    section('Summary', article.summary)
    for (const part of article.sections) {
      doc.font('bold').fontSize(16)
      if (doc.y + doc.heightOfString(part.heading) + 60 > doc.page.height - 62) doc.addPage()
      doc.fillColor(blue).text(part.heading).moveDown(0.5)
      for (const p of part.paragraphs) {
        if (doc.y > doc.page.height - 124) doc.addPage()
        if (p.label) doc.font('bold').fontSize(10).fillColor(blue).text(p.label)
        doc
          .font('regular')
          .fontSize(11)
          .fillColor(ink)
          .text(p.text + '   ' + p.refs.map((n: number) => '[' + n + ']').join(' '), { lineGap: 3 })
          .moveDown(0.8)
      }
    }
    section('Conflicting evidence', r.conflicts)
    section('Limitations', r.limitations)
    section('Conclusion', r.conclusion)
    doc.addPage()
    section('Research question', r.question)
  }
  section('Scope', r.scope)
  section('Intended output', r.output)
  for (const c of r.claims) section('Claim  [' + c.ref + ']', c.text)
  if (!article) {
    section('Conflicting evidence', r.conflicts)
    section('Limitations', r.limitations)
    section('Conclusion', r.conclusion)
  }
  r.refs.forEach((x: Input, i: number) => {
    section('[' + (i + 1) + ']  ' + x.title + ' · v' + x.version, x.note)
    doc
      .fontSize(10)
      .fillColor(blue)
      .text('Open pinned passage', { link: origin + '/' + x.link, underline: true })
    if (x.observation)
      doc.text('Open source story', {
        link: origin + '/#/newsletters?tab=story&id=' + x.observation,
        underline: true,
      })
    if (x.url) doc.text(x.url, { link: x.url, underline: true })
    doc.moveDown()
  })
  const { count } = doc.bufferedPageRange()
  for (let i = 0; i < count; i++) {
    doc.switchToPage(i)
    doc.page.margins.bottom = 0
    doc
      .font('bold')
      .fontSize(9)
      .fillColor(blue)
      .text('ARGUS    /    PRIVATE RESEARCH     /     ' + r.day + '     /     v' + version, 54, 29, {
        lineBreak: false,
      })
    doc
      .font('regular')
      .fillColor(ink)
      .text(r.topic.slice(0, 45) + '    /    ' + (i + 1) + ' of ' + count, 54, 802, { lineBreak: false })
  }
  doc.end()
  return (await result).toString('base64')
}
