import { useLayoutEffect, useRef, useState, type ReactElement } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from './shared'

// Split the existing API batch into screens without changing its ordering or offsets.
function breaks(heights: number[], space: number) {
  const starts = [0]
  let used = 0
  heights.forEach((height, i) => {
    if (used && used + height > space) {
      starts.push(i)
      used = 0
    }
    used += height
  })
  return starts
}

type Props = {
  rows: ReactElement[]
  offset: number
  total: number
  anchor: number
  move: (index: number) => void
  stream?: boolean
}

export function FittedRows({ rows, offset, total, anchor, move, stream }: Props) {
  const box = useRef<HTMLDivElement>(null)
  const touch = useRef<{ x: number; y: number } | null>(null)
  const [starts, setStarts] = useState([0])
  const rowKeys = rows.map(row => row.key).join(',')
  useLayoutEffect(() => {
    const el = box.current!
    const children = Array.from(el.children)
    const measure = () => {
      const next = breaks(children.map(node => node.getBoundingClientRect().height), el.clientHeight)
      setStarts(old => old.join() === next.join() ? old : next)
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    children.forEach(node => observer.observe(node))
    return () => observer.disconnect()
  }, [rowKeys])
  const current = Math.max(0, starts.filter(x => x <= Math.min(anchor - offset, rows.length - 1)).length - 1)
  const first = starts[current]
  const end = Math.min(rows.length, starts[current + 1] ?? rows.length)
  useLayoutEffect(() => {
    if (box.current) box.current.scrollTop = 0
  }, [first, offset])
  const prev = () => first + offset > 0 && move(offset + (starts[current - 1] ?? -1))
  const next = () => end + offset < total && move(offset + end)
  return <>
    <div className={stream ? 'fitRows newsStream' : 'fitRows'} ref={box}
      onTouchStart={event => {
        const t = event.touches[0]
        touch.current = event.touches.length === 1 && t.clientX > 32 && t.clientX < window.innerWidth - 32 &&
          !(event.target as Element).closest('button,select,input,a,label') ? { x:t.clientX, y:t.clientY } : null
      }}
      onTouchCancel={() => { touch.current = null }}
      onTouchEnd={event => {
        const start = touch.current
        touch.current = null
        if (!start || event.touches.length || window.getSelection()?.toString()) return
        const t = event.changedTouches[0]
        const dx = t.clientX - start.x
        if (Math.abs(dx) > 82 && Math.abs(t.clientY - start.y) < 36) dx < 0 ? next() : prev()
      }}>
      {rows.map((row, index) =>
        <div className="fitRow" key={row.key} inert={index < first || index >= end}>{row}</div>
      )}
    </div>
    <nav className="screenPager" aria-label="Results pages">
      <span aria-live="polite">{offset + first + 1}–{offset + end} of {total}</span>
      <Button variant="outline" disabled={offset + first === 0} onClick={prev}><ChevronLeft />Previous</Button>
      <Button variant="outline" disabled={offset + end >= total} onClick={next}>Next<ChevronRight /></Button>
    </nav>
  </>
}
