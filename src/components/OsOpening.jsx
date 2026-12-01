// Shared look for "opening Hotel OS": the transition overlay, the Suspense fallback
// for /host/os and the OS session-loading view all use it, so the hand-off from one
// to the next shows no blank white frame. Guest-chunk safe: no Firebase, no OS import.

export const OPENING_LABEL = 'Opening Hotel OS'
const MARK = 'Solace'

/** The mark, the status line and the progress line. `live` makes the line a polite live region. */
export function OsOpeningBody({ label, full = true, animate = false, live = false }) {
  return (
    <>
      <p className="text-4xl font-bold tracking-tight text-primary-500" aria-hidden="true">
        {MARK}
      </p>
      <p className="mt-3 min-h-[1.5rem] text-base text-gray-700" {...(live ? { role: 'status', 'aria-live': 'polite' } : {})}>
        {label}
      </p>
      <div className="mt-6 h-1 w-48 max-w-full overflow-hidden rounded-full bg-gray-200" aria-hidden="true">
        <div
          className={`h-full rounded-full bg-primary-500 ${animate ? 'transition-[width] duration-700 ease-out' : ''} ${
            full ? 'w-full' : 'w-2/3'
          }`}
        />
      </div>
    </>
  )
}

/** Full-page static opening screen (the transition's end state). */
export default function OsOpeningScreen({ label = OPENING_LABEL }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-white px-4" aria-busy="true">
      <OsOpeningBody label={label} live />
    </div>
  )
}
