import { ResourceSelect, documentOptions } from '../components/ui/resource-picker'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api, type Catalog } from '../library/common'
import { Button } from '../components/ui/button'
import type { Report, Save, Part } from './model'
type Extra = { document: string; version: number; note: string }
function NewSources({
  extra,
  set,
  count,
  inUse,
}: {
  inUse: boolean
  extra: Extra[]
  set: (values: Extra[]) => void
  count: number
}) {
  const docs = useQuery({ queryKey: ['research', 'documentOptions'], queryFn: () => api<Catalog>() })
  return (
    <>
      {extra.map((x, i) => (
        <div className="pair" key={i}>
          <ResourceSelect
            label={'Source [' + (count + i + 1) + ']'}
            required
            value={x.document}
            options={documentOptions(docs.data?.docs ?? [])}
            onChange={(id) => {
              const doc = docs.data?.docs.find((y) => y.id === id)
              set(
                extra.map((v, j) =>
                  i === j ? { ...v, document: doc?.id || '', version: doc?.head || 1 } : v
                )
              )
            }}
          />
          <label>
            Evidence note
            <textarea
              required
              maxLength={1500}
              value={x.note}
              onChange={(e) => set(extra.map((v, j) => (i === j ? { ...v, note: e.target.value } : v)))}
            />
          </label>
        </div>
      ))}
      {docs.error && <p role="alert">{docs.error.message}</p>}
      <div className="actions">
        {count + extra.length < 24 && (
          <Button
            type="button"
            variant="outline"
            onClick={() => set([...extra, { document: '', version: 1, note: '' }])}
          >
            Add source
          </Button>
        )}
        {!!extra.length && (
          <Button disabled={inUse} variant="ghost" type="button" onClick={() => set(extra.slice(0, -1))}>
            Remove last addition
          </Button>
        )}
      </div>
      {!!extra.length && inUse && (
        <small>
          To remove source [{count + extra.length}], change its citations in the paragraphs and claims
          first.
        </small>
      )}
    </>
  )
}
const emptyParagraph = () => ({ text: '', refs: [1] })
const newSection = () => ({ heading: '', paragraphs: [emptyParagraph()] })
export function Compose({ d, save, cancel }: { d: Report; save: Save; cancel: () => void }) {
  const [parts, set] = useState<Part[]>(d.narrative?.sections || [])
  const [claims, change] = useState(d.claims.length ? d.claims : [{ text: '', ref: 1 }])
  const [extra, add] = useState<Extra[]>([])
  const sources = [...d.refs.map((x) => x.title), ...extra.map((_, i) => 'New source ' + (i + 1))]
  function update(i: number, x: Partial<Part>) {
    set(parts.map((part, j) => (j === i ? { ...part, ...x } : part)))
  }
  return (
    <form
      className="rEditor"
      onSubmit={(e) => {
        e.preventDefault()
        const data = new FormData(e.currentTarget)
        const narrative = parts.length
          ? {
              title: data.get('title'),
              deck: data.get('deck'),
              summary: data.get('summary'),
              sections: parts,
            }
          : undefined
        void save('save', {
          addRefs: extra,
          findings: {
            narrative,
            claims,
            conflicts: data.get('conflicts'),
            limitations: data.get('limitations'),
            conclusion: data.get('conclusion'),
          },
        })
      }}
    >
      <h1>{d.claims.length ? 'Edit report' : 'Write findings'}</h1>
      <p>{d.question}</p>
      <nav aria-label="Jump in report editor" className="actions">
        {['Sources', ...(parts.length ? ['Opening'] : []), 'Supporting claims', 'Assessment'].map(
          (name) => (
            <Button
              key={name}
              type="button"
              size="sm"
              variant="outline"
              onClick={(event) => {
                const target = Array.from(
                  event.currentTarget.closest('form')?.querySelectorAll('h2') ?? []
                ).find((e) => e.textContent === name) as HTMLElement | undefined
                target?.focus()
                target?.scrollIntoView({ block: 'start' })
              }}
            >
              {name}
            </Button>
          )
        )}
      </nav>
      <section>
        <h2 tabIndex={-1}>Sources</h2>
        {d.refs.map((x, i) => (
          <a key={x.link} target="_blank" rel="noreferrer" href={x.link}>
            [{i + 1}] {x.title} · v{x.version}
          </a>
        ))}
        <NewSources
          inUse={
            claims.some((c) => c.ref === sources.length) ||
            parts.some((s) => s.paragraphs.some((p) => p.refs.includes(sources.length)))
          }
          extra={extra}
          set={add}
          count={d.refs.length}
        />
      </section>
      {parts.length > 0 && (
        <section>
          <h2 tabIndex={-1}>Opening</h2>
          <label>
            Headline
            <input name="title" required maxLength={160} defaultValue={d.narrative?.title} />
          </label>
          <label>
            Deck
            <textarea name="deck" required maxLength={600} defaultValue={d.narrative?.deck} />
          </label>
          <label>
            Summary
            <textarea name="summary" required maxLength={3000} defaultValue={d.narrative?.summary} />
          </label>
        </section>
      )}
      {parts.map((s, i) => (
        <section key={i}>
          <label>
            Section {i + 1}
            <input
              required
              maxLength={160}
              value={s.heading}
              onChange={(e) => update(i, { heading: e.target.value })}
            />
          </label>
          {s.paragraphs.map((p, j) => {
            const revise = (v: Partial<typeof p>) =>
              update(i, { paragraphs: s.paragraphs.map((old, k) => (j === k ? { ...old, ...v } : old)) })
            return (
              <div key={j} className="rParagraph">
                <label>
                  Date or label (optional)
                  <input
                    maxLength={160}
                    value={p.label || ''}
                    onChange={(e) => revise({ label: e.target.value || undefined })}
                  />
                </label>
                <label>
                  Paragraph {j + 1}
                  <textarea
                    required
                    maxLength={4000}
                    value={p.text}
                    onChange={(e) => revise({ text: e.target.value })}
                  />
                </label>
                <fieldset className="rChecks">
                  <legend>Cite sources</legend>
                  {sources.map((t, k) => (
                    <label className="choice" key={k} title={t}>
                      <input
                        type="checkbox"
                        checked={p.refs.includes(k + 1)}
                        disabled={p.refs.length === 1 && p.refs[0] === k + 1}
                        onChange={(e) =>
                          revise({
                            refs: e.target.checked
                              ? [...p.refs, k + 1]
                              : p.refs.filter((n) => n !== k + 1),
                          })
                        }
                      />
                      [{k + 1}]
                    </label>
                  ))}
                </fieldset>
                {s.paragraphs.length > 1 && (
                  <Button
                    type="button"
                    variant="ghost"
                    onClick={() => update(i, { paragraphs: s.paragraphs.filter((_, k) => k !== j) })}
                  >
                    Remove paragraph
                  </Button>
                )}
              </div>
            )
          })}
          <div className="actions">
            <Button
              type="button"
              variant="outline"
              disabled={s.paragraphs.length >= 40}
              onClick={() => update(i, { paragraphs: [...s.paragraphs, emptyParagraph()] })}
            >
              Add paragraph
            </Button>
            {(parts.length > 1 || !d.narrative) && (
              <Button type="button" variant="ghost" onClick={() => set(parts.filter((_, j) => j !== i))}>
                Remove section
              </Button>
            )}
          </div>
        </section>
      ))}
      <Button
        type="button"
        variant="outline"
        disabled={parts.length >= 24}
        onClick={() => set([...parts, newSection()])}
      >
        {parts.length ? 'Add section' : 'Add long-form narrative'}
      </Button>
      <section>
        <h2 tabIndex={-1}>Supporting claims</h2>
        {claims.map((c, i) => (
          <div className="pair" key={i}>
            <label>
              Claim {i + 1}
              <textarea
                required
                maxLength={1500}
                value={c.text}
                onChange={(e) =>
                  change(claims.map((x, j) => (i === j ? { ...x, text: e.target.value } : x)))
                }
              />
            </label>
            <label>
              Citation
              <select
                value={c.ref}
                onChange={(e) =>
                  change(claims.map((x, j) => (i === j ? { ...x, ref: Number(e.target.value) } : x)))
                }
              >
                {sources.map((x, k) => (
                  <option key={k} value={k + 1}>
                    [{k + 1}] {x}
                  </option>
                ))}
              </select>
            </label>
          </div>
        ))}
        <div className="actions">
          <Button
            type="button"
            variant="outline"
            disabled={claims.length >= 40}
            onClick={() => change([...claims, { text: '', ref: 1 }])}
          >
            Add claim
          </Button>
          {claims.length > 1 && (
            <Button type="button" variant="ghost" onClick={() => change(claims.slice(0, -1))}>
              Remove last
            </Button>
          )}
        </div>
      </section>
      <section>
        <h2 tabIndex={-1}>Assessment</h2>
        <label>
          Conflicting evidence
          <textarea name="conflicts" required defaultValue={d.conflicts} maxLength={3000} />
        </label>
        <label>
          Limitations
          <textarea name="limitations" required defaultValue={d.limitations} maxLength={3000} />
        </label>
        <label>
          Conclusion
          <textarea name="conclusion" required defaultValue={d.conclusion} maxLength={6000} />
        </label>
      </section>
      <div className="actions rSave">
        <Button
          disabled={
            parts.some((p) => p.paragraphs.some((v) => v.refs.some((n) => n > sources.length))) ||
            claims.some((c) => c.ref > sources.length)
          }
        >
          Save revision
        </Button>
        <Button type="button" variant="ghost" onClick={cancel}>
          Cancel edits
        </Button>
      </div>
    </form>
  )
}
