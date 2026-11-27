import { useCallback, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import HostTransition from '../components/HostTransition.jsx'

// Placeholder pitch. Plan 4 replaces this body; the transition and preload stay.
// No static Firebase or OS import here: both are fetched only after the click.
const COPY = {
  title: 'Run your hotel from one screen',
  body: 'Front desk, rooms and payments for independent Nigerian hotels. Works when the network drops.',
  open: 'Open Hotel OS',
}

export default function Host() {
  const navigate = useNavigate()
  const [opening, setOpening] = useState(false)
  const [ready, setReady] = useState(false)

  const open = () => {
    if (opening) return
    setOpening(true)
    // Fetch the OS chunk and wait for auth plus the first rooms snapshot. A failure
    // still opens the OS, which then shows its own honest status.
    Promise.all([import('../os/index.jsx'), import('../os/preload.js').then((m) => m.waitUntilReady())])
      .catch(() => {})
      .finally(() => setReady(true))
  }

  const onDone = useCallback(() => navigate('/host/os'), [navigate])

  return (
    <section className="mx-auto flex max-w-3xl flex-col items-start px-4 py-16 sm:px-6 sm:py-24">
      <h1 className="text-3xl font-bold tracking-tight text-gray-900 sm:text-5xl">{COPY.title}</h1>
      <p className="mt-4 max-w-xl text-base text-gray-700 sm:text-lg">{COPY.body}</p>
      <button
        type="button"
        onClick={open}
        disabled={opening}
        className="mt-8 inline-flex min-h-[44px] w-full items-center justify-center rounded-lg bg-primary-500 px-6 text-base font-semibold text-white hover:bg-primary-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 disabled:opacity-80 sm:w-auto"
      >
        {COPY.open}
      </button>
      {opening && <HostTransition ready={ready} onDone={onDone} />}
    </section>
  )
}
