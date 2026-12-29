import { useQuery } from '@tanstack/react-query'
import { ArrowRight, Newspaper } from 'lucide-react'
import { post, navigate, stamp, type Results } from './shared'
import { Thumbnail } from './Thumbnail'
export function Headlines({ workspace }: { workspace: string }) {
  const { data, error } = useQuery({
    queryKey: ['news', workspace, 'browse', 'headlines'],
    queryFn: () => post<Results>('browse', { view: 'latest' }),
    refetchInterval: 60000,
    retry: false,
  })
  return (
    <section className="headlines">
      <div className="homeHeading">
        <h2>Latest news</h2>
        <a href={navigate('latest')}>
          {data?.freshness?.partial ? 'Partial coverage · Latest' : 'All latest'} <ArrowRight />
        </a>
      </div>
      {data?.freshness?.last && (
        <p className="muted">
          Sources checked {stamp(data.freshness.last)}
          {data.freshness.partial ? ' · Some sources are incomplete' : ''}
        </p>
      )}
      {data?.items.length ? (
        <div className="newsStrip">
          {data.items.slice(0, 3).map(([x], index) => (
            <a className={index === 0 ? 'homeLead' : undefined} href={navigate('story', x.id) + '&back=' + encodeURIComponent('#/home')} key={x.id}>
              {(x.credit || x.publisherPreview) && <Thumbnail credit={x.credit} publisher={x.name} id={x.id} />}
              {index === 0 && <Newspaper className="homePressMark" aria-hidden="true" />}
              <small>
                {x.name} · {stamp(x.data.published!)}
              </small>
              <strong>{x.data.title || 'Untitled release'}</strong>
            </a>
          ))}
        </div>
      ) : (
        <small>
          {error
            ? 'News unavailable.'
            : data
              ? 'No matching stories in the past seven days.'
              : 'Checking news…'}
        </small>
      )}
    </section>
  )
}
