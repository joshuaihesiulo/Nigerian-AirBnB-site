import { useCallback, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import HostTransition from '../components/HostTransition.jsx'
import Hero from './host/Hero.jsx'
import OwnerView from './host/OwnerView.jsx'
import MoneyTrust from './host/MoneyTrust.jsx'
import OfflineHonest from './host/OfflineHonest.jsx'
import PrivacyToday from './host/PrivacyToday.jsx'
import ThirtyDays from './host/ThirtyDays.jsx'
import PilotOffer from './host/PilotOffer.jsx'
import Closing from './host/Closing.jsx'

// No static Firebase or OS import here: both are fetched only after the click.
// Wording lives in ./host/hostCopy.js, guarded by a content test.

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
    <div>
      <Hero onOpen={open} opening={opening} />
      <OwnerView />
      <MoneyTrust />
      <OfflineHonest />
      <PrivacyToday />
      <ThirtyDays />
      <PilotOffer />
      <Closing onOpen={open} opening={opening} />
      {opening && <HostTransition ready={ready} onDone={onDone} />}
    </div>
  )
}
