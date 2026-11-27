import { useEffect, useRef, useState } from 'react'

const LABEL = 'Opening Hotel OS'
const MARK = 'Solace'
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

/**
 * Full-screen loading overlay for opening Hotel OS. Stays until `ready` is true
 * AND `minMs` has passed, then fades and slides up and calls `onDone` once.
 * With prefers-reduced-motion: no animation, `onDone` as soon as `ready`.
 */
export default function HostTransition({ ready, minMs = 1400, onDone }) {
  const [reduced] = useState(prefersReducedMotion)
  const [minPassed, setMinPassed] = useState(reduced)
  const [leaving, setLeaving] = useState(false)
  const doneRef = useRef(false)
  const onDoneRef = useRef(onDone)
  onDoneRef.current = onDone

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

  return (
    <div
      role="status"
      aria-label={LABEL}
      aria-live="polite"
      aria-busy={!canReveal}
      className={`fixed inset-0 z-[100] flex flex-col items-center justify-center bg-white px-4 ${motion} ${
        leaving ? '-translate-y-6 opacity-0' : 'translate-y-0 opacity-100'
      }`}
    >
      <p className="text-4xl font-bold tracking-tight text-primary-500" aria-hidden="true">
        {MARK}
      </p>
      <p className="mt-3 text-base text-gray-700">{LABEL}</p>
      <div className="mt-6 h-1 w-48 max-w-full overflow-hidden rounded-full bg-gray-200" aria-hidden="true">
        <div
          className={`h-full rounded-full bg-primary-500 ${reduced ? '' : 'transition-[width] duration-700 ease-out'} ${
            canReveal ? 'w-full' : 'w-2/3'
          }`}
        />
      </div>
    </div>
  )
}
