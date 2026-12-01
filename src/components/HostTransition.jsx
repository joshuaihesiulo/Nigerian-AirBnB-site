import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { OsOpeningBody, OPENING_LABEL } from './OsOpening.jsx'

const EXIT_MS = 300

function prefersReducedMotion() {
  try {
    return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? !!window.matchMedia('(prefers-reduced-motion: reduce)')?.matches
      : false
  } catch {
    return false
  }
}

// Marks every other child of <body> inert (the app root included) and returns
// a function that restores exactly the ones it changed.
function inertSiblings(node) {
  const changed = []
  for (const el of Array.from(document.body.children)) {
    if (el === node || el.hasAttribute('inert')) continue
    el.setAttribute('inert', '')
    changed.push(el)
  }
  return () => changed.forEach((el) => el.removeAttribute('inert'))
}

/**
 * Full-screen loading overlay for opening Hotel OS. Stays until `ready` is true
 * AND `minMs` has passed, then fades and slides up and calls `onDone` once.
 * With prefers-reduced-motion: no animation, `onDone` as soon as `ready`.
 * While shown, the rest of the page is inert and focus sits on the overlay.
 */
export default function HostTransition({ ready, minMs = 1400, onDone }) {
  const [reduced] = useState(prefersReducedMotion)
  const [minPassed, setMinPassed] = useState(reduced)
  const [leaving, setLeaving] = useState(false)
  // The live region mounts empty and gets its text after mount, so it is in the
  // DOM before the text changes and screen readers announce it.
  const [message, setMessage] = useState('')
  const overlayRef = useRef(null)
  const doneRef = useRef(false)
  const onDoneRef = useRef(onDone)
  onDoneRef.current = onDone

  useEffect(() => {
    const node = overlayRef.current
    const restore = inertSiblings(node)
    node?.focus()
    setMessage(OPENING_LABEL)
    return restore
  }, [])

  useEffect(() => {
    if (reduced) return undefined
    const id = setTimeout(() => setMinPassed(true), minMs)
    return () => clearTimeout(id)
  }, [reduced, minMs])

  const canReveal = ready && minPassed

  useEffect(() => {
    if (!canReveal || doneRef.current) return undefined
    const finish = () => {
      if (doneRef.current) return
      doneRef.current = true
      onDoneRef.current?.()
    }
    if (reduced) {
      finish()
      return undefined
    }
    setLeaving(true)
    const id = setTimeout(finish, EXIT_MS)
    return () => clearTimeout(id)
  }, [canReveal, reduced])

  const motion = reduced ? '' : 'transition-[opacity,transform] duration-300 ease-out'

  return createPortal(
    <div
      ref={overlayRef}
      role="dialog"
      aria-modal="true"
      aria-label={OPENING_LABEL}
      aria-busy={!canReveal}
      tabIndex={-1}
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center bg-white px-4 outline-none ${motion} ${
        leaving ? '-translate-y-6 opacity-0' : 'translate-y-0 opacity-100'
      }`}
    >
      <OsOpeningBody label={message} full={canReveal} animate={!reduced} live />
    </div>,
    document.body,
  )
}
