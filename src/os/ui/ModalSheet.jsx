import { useEffect, useRef } from 'react'
import { createPortal } from 'react-dom'

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

// A modal sheet: rendered on <body>, the rest of the page is inert while it is
// open, focus starts on the first control, Tab stays inside, Escape closes, and on
// close focus goes back to wherever returnFocus says (the tile that opened it).
export function ModalSheet({ labelledBy, onClose, returnFocus, children, className = 'max-w-md', closeOnBackdrop = true }) {
  const overlayRef = useRef(null)
  const dialogRef = useRef(null)

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  useEffect(() => {
    const overlay = overlayRef.current
    const madeInert = []
    Array.from(document.body.children).forEach((el) => {
      if (el === overlay || el.hasAttribute('inert')) return
      el.setAttribute('inert', '')
      madeInert.push(el)
    })
    const first = dialogRef.current?.querySelector(FOCUSABLE)
    ;(first ?? dialogRef.current)?.focus()
    return () => {
      madeInert.forEach((el) => el.removeAttribute('inert'))
      returnFocus()
    }
  }, [returnFocus])

  function trapTab(e) {
    if (e.key !== 'Tab') return
    const items = Array.from(dialogRef.current.querySelectorAll(FOCUSABLE))
    if (items.length === 0) return
    const first = items[0]
    const last = items[items.length - 1]
    const inside = dialogRef.current.contains(document.activeElement)
    if (e.shiftKey && (document.activeElement === first || !inside)) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && (document.activeElement === last || !inside)) {
      e.preventDefault()
      first.focus()
    }
  }

  return createPortal(
    <div
      ref={overlayRef}
      className="fixed inset-0 z-40 flex items-end justify-center bg-gray-900/40 sm:items-center"
      onClick={closeOnBackdrop ? onClose : undefined}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        tabIndex={-1}
        onKeyDown={trapTab}
        onClick={(e) => e.stopPropagation()}
        className={`max-h-[92vh] w-full overflow-y-auto rounded-t-2xl bg-white p-4 shadow-lg sm:rounded-2xl ${className}`}
      >
        {children}
      </div>
    </div>,
    document.body,
  )
}
