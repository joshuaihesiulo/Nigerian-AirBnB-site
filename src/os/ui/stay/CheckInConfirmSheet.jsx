import { useRef, useState } from 'react'
import { checkIn } from '../../state/stayActions'
import { t } from '../../i18n/t'
import { ModalSheet } from '../ModalSheet'
import { ConsentNotice } from './ConsentNotice'

const submitClass =
  'min-h-[44px] w-full rounded-lg bg-primary-500 px-4 py-2 text-base font-semibold text-white hover:bg-primary-600 disabled:cursor-not-allowed disabled:bg-gray-400'
const ERROR_CODES = ['roomNotReady', 'notToday', 'badTransition', 'noBooking', 'noConsent']

/**
 * Confirm check-in of an existing reservation. The guest must agree first (ConsentNotice),
 * so "Check in" stays disabled, with the reason shown, until the box is ticked. The sheet
 * closes as soon as the batch is queued (checkIn resolves), never when the server confirms:
 * onCheckedIn gets { id, committed } and the caller reports the saved state honestly.
 */
export function CheckInConfirmSheet({ ctx, booking, roomNumber, onClose, onCheckedIn, returnFocus }) {
  const [consent, setConsent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const sending = useRef(false)

  const blocked = consent ? null : t('checkin.block.consent')

  async function submit(e) {
    e.preventDefault()
    // A second tap while the first is still validating must not queue a second check-in.
    if (blocked || sending.current) return
    sending.current = true
    setBusy(true)
    setError(null)
    try {
      const result = await checkIn(ctx, booking.id, { consent: true })
      onCheckedIn(result)
    } catch (err) {
      sending.current = false
      setBusy(false)
      setError(t(ERROR_CODES.includes(err?.code) ? `checkin.error.${err.code}` : 'checkin.error.generic'))
    }
  }

  return (
    <ModalSheet
      labelledBy="checkin-title"
      onClose={onClose}
      returnFocus={returnFocus}
      closeOnBackdrop={false}
      className="max-w-lg"
    >
      <form onSubmit={submit} noValidate>
        <h2 id="checkin-title" className="text-xl font-semibold text-gray-900">
          {t('checkin.title', { name: booking.guestName, number: roomNumber })}
        </h2>
        <p className="mt-1 text-sm text-gray-700">{booking.ref}</p>

        <div className="mt-4">
          <ConsentNotice checked={consent} onChange={setConsent} />
        </div>

        {error && (
          <p role="alert" className="mt-3 rounded-lg border border-primary-300 bg-primary-50 px-3 py-2 text-sm text-primary-900">
            {error}
          </p>
        )}

        <p id="checkin-blocked" className="mt-3 min-h-[1.25rem] text-sm text-gray-700">
          {blocked}
        </p>
        <button
          type="submit"
          disabled={Boolean(blocked) || busy}
          aria-describedby={blocked ? 'checkin-blocked' : undefined}
          className={`mt-1 ${submitClass}`}
        >
          {busy ? t('checkin.busy') : t('checkin.submit')}
        </button>
        <button
          type="button"
          onClick={onClose}
          className="mt-2 min-h-[44px] w-full rounded-lg text-sm font-medium text-gray-700 underline"
        >
          {t('board.cancel')}
        </button>
      </form>
    </ModalSheet>
  )
}
