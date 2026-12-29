import { defaults, Policy } from './model'
const tech =
  'AI, inteligência artificial, artificial intelligence, developer, security, database, PostgreSQL, TypeScript, JavaScript, Python, API, Docker, open source, tools, agent, agents'
const world =
  'Brazil, Brasil, China, economy, climate, science, technology, energia, economia, inflação, PIB, Selic, juros, renda, emprego, tecnologia, AI, artificial intelligence'
const games = 'PlayStation, Xbox, release, launch, game pass, gameplay, Rockstar, Nintendo, CD Projekt'
const culture =
  'cinema, comics, Batman, Marvel, Spider-Man, Netflix, Brazil, Brasil, soundtrack, streaming, anime'
type Entry = [string, string, string?, string?, Policy['kind']?, string?, string?]
const groups: [string, string, Entry[]][] = [
  [
    'Technology',
    tech,
    [
      ['OpenAI News', 'openai.com/news/'],
      ['Anthropic', 'www.anthropic.com/news'],
      ['GitHub Changelog', 'github.blog/changelog/', 'blog.github.com/changelog/feed/', 'Changelog'],
      ['Node.js', 'nodejs.org/en/blog'],
      ['PostgreSQL', 'www.postgresql.org/about/newsarchive/'],
      ['Hacker News', 'github.com/HackerNews/API', '', 'Official API · separate adapter needed'],
      [
        'Lucas Albuquerque',
        'www.youtube.com/channel/UCy2XqP2R00mwt84rQT_KLSQ',
        'www.youtube.com/feeds/videos.xml?channel_id=UCy2XqP2R00mwt84rQT_KLSQ',
        'Channel',
        'YouTube',
        'developers.google.com/youtube/data/guides/push_notifications',
      ],
      ['TechDrop', '', '', 'Private email · separate mailbox permission required', 'Email'],
      [
        'InfoQ',
        'www.infoq.com/news/',
        'www.infoq.com/feed/',
        'Publisher',
        'Feed',
        'www.infoq.com/news/2014/02/infoq-topics-rss/',
      ],
      ['Cloudflare', 'blog.cloudflare.com/'],
      ['Docker', 'www.docker.com/blog/'],
      ['The Verge', 'www.theverge.com/'],
      ['DeepMind', 'deepmind.google/blog/'],
      ['Hugging Face', 'huggingface.co/blog'],
      ['Y Combinator', 'www.ycombinator.com/blog/'],
      ['TechCrunch', 'techcrunch.com/'],
    ],
  ],
  [
    'World & Brazil',
    world,
    [
      [
        'BBC News',
        'operations.bbc.co.uk/platform/feeds/UkNews.htm',
        '',
        'Category feeds · verify terms',
      ],
      [
        'Agência Brasil',
        'agenciabrasil.ebc.com.br/feed/',
        'agenciabrasil.ebc.com.br/rss/economia/feed.xml',
        'Economia',
      ],
      ['IBGE', 'agenciadenoticias.ibge.gov.br/agencia-noticias.html'],
      ['Reuters', 'www.reuters.com/world/'],
      ['Associated Press', 'apnews.com/'],
      [
        'The Guardian',
        'www.theguardian.com/world',
        'www.theguardian.com/world/rss',
        'World',
        'Feed',
        'www.theguardian.com/help/feeds',
      ],
      ['Nexo', 'www.nexojornal.com.br/'],
      ['Senado Notícias', 'www12.senado.leg.br/noticias'],
      ['Banco Central · Focus', 'www.bcb.gov.br/publicacoes/focus'],
    ],
  ],
  [
    'Games',
    games,
    [
      ['PlayStation Blog', 'blog.playstation.com/'],
      ['Xbox Wire', 'news.xbox.com/'],
      ['Rockstar Newswire', 'www.rockstargames.com/newswire'],
      ['Eurogamer', 'www.eurogamer.net/'],
      ['Digital Foundry', 'www.digitalfoundry.net/'],
      ['GamesIndustry.biz', 'www.gamesindustry.biz/'],
      ['CD Projekt', 'www.cdprojekt.com/en/media/news/'],
      ['The Game Awards', 'thegameawards.com/news'],
    ],
  ],
  [
    'Culture',
    culture,
    [
      ['Netflix Tudum', 'www.netflix.com/tudum/'],
      ['Marvel Comics', 'share.marvel.com/comics'],
      ['Panini Brasil', 'panini.com.br/'],
      ['Variety', 'variety.com/'],
      ['The Hollywood Reporter', 'www.hollywoodreporter.com/'],
      ['BFI', 'www.bfi.org.uk/'],
      ['Pitchfork', 'pitchfork.com/news/'],
      ['Billboard', 'www.billboard.com/music/'],
      ['DC Comics', 'www.dc.com/comics'],
    ],
  ],
  [
    'Research',
    '',
    [
      ['arXiv · AI', 'arxiv.org/list/cs.AI/recent', '', 'cs.AI · unreviewed preprints', 'Research'],
      [
        'arXiv · Software Engineering',
        'arxiv.org/list/cs.SE/recent',
        '',
        'cs.SE · unreviewed preprints',
        'Research',
      ],
    ],
  ],
]
const secure = (s: string) => (s ? 'https://' + s : '')
export const starters: Policy[] = groups.flatMap(([topic, include, entries]) =>
  entries.map(
    ([
      name,
      home,
      feed = '',
      scope = 'Publisher',
      kind = feed ? 'Feed' : 'Candidate',
      terms = home,
    ]) => ({
      ...defaults,
      name,
      topic,
      include:
        name === 'Agência Brasil'
          ? 'title:inflação, title:juros, title:emprego, title:renda, title:Selic, title:PIB, title:economia, title:tecnologia, title:energia, title:imposto, title:crédito, title:banco, title:investimento'
          : include,
      home: secure(home),
      scope,
      kind,
      endpoint: secure(feed),
      access: !!feed,
      terms: feed ? secure(terms) : '',
      mode: kind === 'YouTube' ? ('ALL' as const) : ('MATCH' as const),
    })
  )
)
