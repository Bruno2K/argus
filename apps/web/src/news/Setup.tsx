import { Button, External, type Policy, type Source } from './shared'
const feeds: Record<string, string> = {
  'Node.js': 'nodejs.org/en/feed/blog.xml',
  PostgreSQL: 'www.postgresql.org/news.rss',
  Cloudflare: 'blog.cloudflare.com/rss/',
  Docker: 'www.docker.com/feed/',
  'The Verge': 'www.theverge.com/rss/index.xml',
  'Hugging Face': 'huggingface.co/blog/feed.xml',
  TechCrunch: 'techcrunch.com/feed/',
  'Senado Notícias': 'www12.senado.leg.br/noticias/rss.xml',
  'Xbox Wire': 'news.xbox.com/en-us/feed/',
  Eurogamer: 'www.eurogamer.net/feed',
  'GamesIndustry.biz': 'www.gamesindustry.biz/feed',
  'CD Projekt': 'www.cdprojekt.com/en/feed/',
  Pitchfork: 'pitchfork.com/feed/rss',
  'BBC News': 'feeds.bbci.co.uk/news/world/rss.xml',
  'PlayStation Blog': 'feeds.feedburner.com/psblog',
  BFI: 'www.bfi.org.uk/rss-feed',
  Nexo: 'www.nexojornal.com.br/rss.xml',
  Variety: 'variety.com/feed/rss/',
  'The Hollywood Reporter': 'www.hollywoodreporter.com/feed/rss/',
  Billboard: 'www.billboard.com/c/music/feed/',
}
const manual: Record<string, string> = {
  'OpenAI News': 'Network policy · This host is blocked by the reader. Record a public link manually.',
  Anthropic: 'Network policy · Automated access is disabled for this domain. Use a manual reference.',
  'Hacker News':
    'API · A separate official API adapter is needed. No key or subscription required for public items.',
  TechDrop:
    'Email · A mailbox connector would require separate permission. Enter links manually. Never paste credentials here.',
  InfoQ: 'Technical · The advertised feed returned HTTP 202 without usable XML. Retry Preview later.',
  'Y Combinator': 'Technical · The catalog page returned HTTP 404. Check for a new official feed.',
  DeepMind: 'Manual · No verified feed found on the listed page.',
  IBGE: 'Technical · HTTP 403. Use a public reference or request a supported feed.',
  'Banco Central · Focus': 'Manual · No verified report feed on the listed page. Record reports by URL.',
  Reuters:
    'Rights · Confirm syndication rights and an approved endpoint with Reuters before automating.',
  'Associated Press': 'Rights · Use a licensed endpoint only. Do not enter private API keys here.',
  'Rockstar Newswire': 'Manual · No verified feed on the listed page.',
  'The Game Awards': 'Manual · No verified feed on the listed page.',
  'Marvel Comics': 'Manual · No verified feed on the listed page.',
  'Digital Foundry': 'Technical · HTTP 403. Use a public link. Do not bypass access controls.',
  'Panini Brasil': 'Technical · HTTP 403. Use a public link. Do not bypass access controls.',
  'Netflix Tudum': 'Technical · No usable response within reader limits. Record a public link manually.',
  'DC Comics': 'Technical · No usable response within reader limits. Record a public link manually.',
}
const notes: Record<string, string> = {
  'BBC News': 'World feed. Keep manual pending permission for extraction and filtering.',
  'Node.js': 'Only 200 of 1,087 entries fit one check. Expect partial coverage.',
  'CD Projekt': 'Corporate feed. The narrower media feed returned 404. Review the scope first.',
  'Xbox Wire': 'All 10 sample titles matched. Narrow the rules before enabling.',
  TechCrunch: 'Keep publisher attribution, original links and headlines intact. No advertising.',
  BFI: 'Check personal-use and automated collection terms first.',
}
const guidance: Record<string, string> = {
  TechCrunch: 'https://techcrunch.com/rss-terms-of-use/',
  Pitchfork: 'https://pitchfork.com/info/rss/',
  'PlayStation Blog': 'https://blog.playstation.com/2007/08/31/new-blog-features-arrive/',
  'BBC News':
    'https://downloads.bbc.co.uk/usingthebbc/bbc_terms_of_use_19September2022english.pdf#page=20',
}
export function hint(s: Source) {
  const k = s.starter
  if (!k || s.status !== 'Setup needed') return ''
  if (feeds[k])
    return (
      'Public RSS/Atom · No sign-in needed. ' +
      (notes[k] || 'Review permitted uses and preview your rules.')
    )
  return manual[k] || ''
}
export function Setup({ src, change }: { src: Source; change: (v: Partial<Policy>) => void }) {
  const k = src.starter
  if (!k || !hint(src)) return null
  const terms = guidance[k] || src.config.home
  return (
    <div className="line">
      <p>{hint(src)}</p>
      {feeds[k] ? (
        <>
          <p>
            Confirm that collection and your intended use are permitted. Keep descriptions off unless
            licensed. Preview before saving.
          </p>
          <div className="actions">
            <External href={terms}>Publisher guidance</External>
            {k !== 'BBC News' && (
              <Button
                variant="outline"
                onClick={() =>
                  change({
                    kind: 'Feed',
                    minutes: 30,
                    endpoint: 'https://' + feeds[k],
                    terms,
                    access: false,
                    excerpt: false,
                    scope: k === 'CD Projekt' ? 'Corporate news' : src.config.scope,
                  })
                }
              >
                Use suggested feed
              </Button>
            )}
          </div>
        </>
      ) : (
        <p>For a public link, select Manual and save, then choose Add reference.</p>
      )}
    </div>
  )
}
