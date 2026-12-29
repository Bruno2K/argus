import { check } from '../library'

type Source = { title: string; version: number }
export interface ResearchProvider {
  propose(question: string, permitted: Source[], signal: AbortSignal): Promise<string>
}
// The test adapter receives only explicitly selected titles and revisions.
export const testProvider: ResearchProvider = {
  async propose(question, permitted, signal) {
    signal.throwIfAborted()
    return (
      'Test proposal · ' +
      question +
      ' — Review ' +
      permitted.map((x) => x.title + ' (v' + x.version + ')').join(', ') +
      '. Metadata alone cannot resolve the question.'
    )
  },
}
export async function assist(
  provider: ResearchProvider | undefined,
  question: string,
  refs: Source[],
  budget: number,
  signal: AbortSignal
) {
  signal.throwIfAborted()
  check(provider, 'Live research is disabled. No credentials or network provider configured.')
  check(refs.length > 0 && refs.length <= budget, 'Reference budget exhausted.')
  const value = await provider.propose(
    question,
    refs.map(({ title, version }) => ({ title, version })),
    signal
  )
  signal.throwIfAborted()
  return value
}
