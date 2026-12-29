import { useSyncExternalStore } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import indigo from './Argus-Librarian-Indigo.svg?inline'
import red from './Argus-Librarian-Cinema-Red.svg?inline'
import './palette.css'

const palettes = {
  indigo: { name: 'Indigo', icon: indigo, ink: '#19243E' },
  'cinema-red': { name: 'Cinema Red', icon: red, ink: '#521B29' },
}
type Palette = keyof typeof palettes
const choices = Object.keys(palettes) as Palette[]
const storageKey = 'argus-palette'
const listeners = new Set<() => void>()
let current: Palette = 'indigo'

function apply(value: string | null) {
  current = value === 'cinema-red' ? value : 'indigo'
  document.documentElement.dataset.palette = current
  const selected = palettes[current]
  document.querySelector<HTMLLinkElement>('link[rel="icon"]')?.setAttribute('href', selected.icon)
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', selected.ink)
  listeners.forEach((update) => update())
}

try {
  apply(localStorage.getItem(storageKey))
} catch {
  apply(null)
}
window.addEventListener('storage', (event) => {
  if (event.key === storageKey || event.key === null) apply(event.newValue)
})

function choose(value: Palette) {
  apply(value)
  try {
    localStorage.setItem(storageKey, value)
  } catch { /* The selection still works when browser storage is unavailable. */ }
}

function subscribe(update: () => void) {
  listeners.add(update)
  return () => { listeners.delete(update) }
}

function usePalette() {
  return useSyncExternalStore(subscribe, () => current)
}

export function PaperBoat() {
  return <img className="paperBoat" src={palettes[usePalette()].icon} width="40" height="40" alt="" />
}

export function PalettePicker({ expanded = false }: { expanded?: boolean }) {
  const selected = usePalette()
  if (expanded) return (
    <div className="paletteCards" role="group" aria-label="Colour theme">
      {choices.map((key) => (
        <button type="button" key={key} aria-pressed={selected === key} onClick={() => choose(key)}>
          <img src={palettes[key].icon} width="36" height="36" alt="" />
          {palettes[key].name}
          {selected === key && <Check aria-hidden="true" />}
        </button>
      ))}
    </div>
  )
  return (
    <div className="palettePicker" title={'Colour theme: ' + palettes[selected].name}>
      <span aria-hidden="true" className="paletteDot" />
      <span aria-hidden="true" className="paletteName">{palettes[selected].name}</span>
      <ChevronDown aria-hidden="true" />
      <select aria-label="Colour theme" value={selected} onChange={(e) => choose(e.target.value as Palette)}>
        {choices.map((key) => <option key={key} value={key}>{palettes[key].name}</option>)}
      </select>
    </div>
  )
}
