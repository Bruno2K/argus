import { useRef } from 'react'

export function useDialogFocus() {
  const target = useRef<HTMLElement | null>(null)
  const openedAt = useRef('')
  const onOpenAutoFocus = () => {
    openedAt.current = location.hash
    if (!target.current && document.activeElement instanceof HTMLElement)
      target.current = document.activeElement
  }
  const onCloseAutoFocus = (event: Event) => {
    event.preventDefault()
    const original = openedAt.current === location.hash ? target.current : null
    target.current = null
    requestAnimationFrame(() => {
      if (document.querySelector('[role="dialog"]')) return
      if (original?.isConnected && original.getClientRects().length)
        original.focus({ preventScroll: true })
      else if (document.activeElement === document.body)
        document.getElementById('content')?.focus({ preventScroll: true })
    })
  }
  return { onOpenAutoFocus, onCloseAutoFocus }
}
