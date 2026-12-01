import { useRef, useState } from 'react'

/**
 * One guarded submit for a sheet. run(action, onError) calls the action once: a second tap
 * while it validates, or after it was accepted, does nothing. When the action throws the guard
 * is released and onError(err) gives the message, so the user can fix the form and try again.
 * The sheet closes through onDone when the action resolves (queued), never on the server ack.
 */
export function useSubmit(onDone) {
  const sending = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  async function run(action, messageFor) {
    if (sending.current) return
    sending.current = true
    setBusy(true)
    setError(null)
    try {
      const result = await action()
      onDone(result)
    } catch (err) {
      sending.current = false
      setBusy(false)
      setError(messageFor(err))
    }
  }

  return { busy, error, run }
}
