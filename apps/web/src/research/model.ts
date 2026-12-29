export type Ref = {
  title: string
  link: string
  note: string
  version: number
  url?: string
  observation?: string
}
export type Paragraph = { label?: string; text: string; refs: number[] }
export type Part = { heading: string; paragraphs: Paragraph[] }
export type Narrative = { title: string; deck: string; summary: string; sections: Part[] }
export type Report = {
  question: string
  scope: string
  output: string
  topic: string
  day: string
  thread: string
  refs: Ref[]
  claims: { text: string; ref: number }[]
  conflicts: string
  limitations: string
  conclusion: string
  narrative?: Narrative
  approved?: number
  idea?: string
  observation?: string
  pending?: { state: string; text?: string; client?: string }
}
export type Event = {
  report: string
  seq: number
  action: string
  created: string
  actor: string
  data: Report
}
export type Index = {
  rows: {
    report: string
    topic: string
    day: string
    question: string
    approved?: string
    preview?: string
    title?: string
    sources: number
    pending: boolean
  }[]
  history: Event[]
}
export type Save = (op: string, value?: object) => Promise<void>
export const link = (id: string, v?: number) => '#/research?report=' + id + (v ? '&v=' + v : '')
export const formatDay = (date: string) =>
  new Date(date + 'T12:00:00').toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
