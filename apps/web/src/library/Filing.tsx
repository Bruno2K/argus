import { ResourceSelect, documentOptions } from '../components/ui/resource-picker'
import { useState } from 'react'

export function DocumentPicker({ docs }: { docs: { id: string; title: string }[] }) {
  const [id, select] = useState('')
  return (
    <ResourceSelect
      name="id"
      label="Document"
      value={id}
      onChange={select}
      options={documentOptions(docs)}
      required
    />
  )
}

export function ThreadPicker({
  threads,
  current,
}: {
  threads: { id: string; name: string }[]
  current?: string
}) {
  return (
    <label className="field">
      Project thread
      <select name="thread" required defaultValue={current || ''}>
        <option disabled value="">
          Choose a thread
        </option>
        {threads.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </select>
    </label>
  )
}
