import { useCallback, useRef, useState } from 'react'
import { cancelBooking, checkOut, markNoShow } from '../../state/stayActions'
import { folioSummary } from '../../domain/folio'
import { formatNaira } from '../../domain/money'
import { t } from '../../i18n/t'
import { CheckInConfirmSheet } from './CheckInConfirmSheet'
import { SheetForm } from './FolioSheets'
import { ManagerPinPrompt } from './ManagerPinPrompt'
import { ExtendSheet, MoveSheet, ReasonSheet } from './StaySheets'
import { stayErrorText } from './stayHelpers'

const primary =
  'min-h-[48px] rounded-lg bg-primary-500 px-5 text-base font-semibold text-white hover:bg-primary-600 disabled:cursor-not-allowed disabled:bg-gray-400'
const secondary =
  'min-h-[48px] rounded-lg border border-gray-300 bg-white px-4 text-base font-medium text-gray-900 hover:bg-gray-50'

/**
 * The actions that are valid for the booking's status, and nothing else: a reserved stay can
 * be checked in, cancelled or marked no-show; an in-house stay can be extended, moved or
 * checked out. Every sheet closes when its action is queued (onQueued(result, what)); check-out
 * hands { id, committed } to onCheckedOut so the page can show the receipt.
 */
export function StayActionsBar({
  ctx, booking, entries, entriesReady, settings, rooms, bookings, roomNumber, onQueued, onCheckedOut,
}) {
  const [sheet, setSheet] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const openerRef = useRef(null)
  const checkingOut = useRef(false)

  const returnFocus = useCallback(() => {
    const opener = openerRef.current
    if (opener && opener.isConnected) opener.focus()
  }, [])
  const close = useCallback(() => setSheet(null), [])
  const openSheet = (name) => (e) => {
    openerRef.current = e.currentTarget
    setError(null)
    setSheet(name)
  }
  const saved = (what) => (result) => {
    setSheet(null)
    onQueued?.(result, what)
  }

  const balance = folioSummary(entries).balanceKobo
  const blockMode = settings.checkoutWithBalance === 'block'

  // One check-out at a time: a second tap, or the confirm button pressed twice, is ignored.
  async function doCheckOut(managerId) {
    if (checkingOut.current) return
    checkingOut.current = true
    setBusy(true)
    setError(null)
    try {
      const result = await checkOut(ctx, booking.id, managerId ? { override: { managerId }, entries } : { entries })
      setSheet(null)
      onCheckedOut?.(result)
    } catch (err) {
      checkingOut.current = false
      setBusy(false)
      setSheet(null)
      setError(stayErrorText(err))
    }
  }

  function startCheckOut(e) {
    openerRef.current = e.currentTarget
    setError(null)
    if (balance > 0) setSheet('balance')
    else doCheckOut()
  }

  const { status } = booking
  if (status !== 'reserved' && status !== 'in_house') return null

  return (
    <section aria-label={t('stay.actions')} className="mt-6">
      {error && (
        <p role="alert" className="mb-3 rounded-lg border border-primary-300 bg-primary-50 px-3 py-2 text-sm text-primary-900">
          {error}
        </p>
      )}

      {status === 'reserved' && (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={openSheet('checkIn')} className={primary}>
            {t('stay.act.checkIn')}
          </button>
          <button type="button" onClick={openSheet('cancel')} className={secondary}>
            {t('stay.act.cancel')}
          </button>
          <button type="button" onClick={openSheet('noShow')} className={secondary}>
            {t('stay.act.noShow')}
          </button>
        </div>
      )}

      {status === 'in_house' && (
        <>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={openSheet('extend')} className={secondary}>
              {t('stay.act.extend')}
            </button>
            <button type="button" onClick={openSheet('move')} className={secondary}>
              {t('stay.act.move')}
            </button>
            <button type="button" onClick={startCheckOut} disabled={!entriesReady || busy} className={primary}>
              {t('stay.act.checkOut')}
            </button>
          </div>
          {!entriesReady && <p className="mt-2 text-sm text-gray-700">{t('stay.checkout.waiting')}</p>}
        </>
      )}

      {sheet === 'checkIn' && (
        <CheckInConfirmSheet
          ctx={ctx}
          booking={booking}
          roomNumber={roomNumber}
          onClose={close}
          onCheckedIn={saved(t('stay.what.checkedIn'))}
          returnFocus={returnFocus}
        />
      )}
      {sheet === 'cancel' && (
        <ReasonSheet
          id="cancel"
          title={t('stay.cancel.title', { ref: booking.ref })}
          hint={t('stay.cancel.hint')}
          submitLabel={t('stay.cancel.submit')}
          action={(reason) => cancelBooking(ctx, booking.id, reason)}
          onSaved={saved(t('stay.what.cancelled'))}
          onClose={close}
          returnFocus={returnFocus}
        />
      )}
      {sheet === 'noShow' && (
        <ReasonSheet
          id="noshow"
          title={t('stay.noShow.title', { ref: booking.ref })}
          hint={t('stay.noShow.hint')}
          submitLabel={t('stay.noShow.submit')}
          action={(reason) => markNoShow(ctx, booking.id, reason)}
          onSaved={saved(t('stay.what.noShow'))}
          onClose={close}
          returnFocus={returnFocus}
        />
      )}
      {sheet === 'extend' && (
        <ExtendSheet ctx={ctx} booking={booking} onSaved={saved(t('stay.what.extended'))} onClose={close} returnFocus={returnFocus} />
      )}
      {sheet === 'move' && (
        <MoveSheet
          ctx={ctx}
          booking={booking}
          rooms={rooms}
          bookings={bookings}
          onSaved={saved(t('stay.what.moved'))}
          onClose={close}
          returnFocus={returnFocus}
        />
      )}
      {sheet === 'balance' && !blockMode && (
        <SheetForm
          id="balance"
          title={t('stay.checkout.warnTitle')}
          subtitle={t('stay.checkout.warnHint')}
          onSubmit={() => doCheckOut()}
          onClose={close}
          returnFocus={returnFocus}
          error={null}
          blocked={null}
          busy={busy}
          submitLabel={t('stay.checkout.anyway')}
          busyLabel={t('folio.busy')}
        >
          <p className="text-xl font-semibold text-gray-900">{t('stay.checkout.due', { amount: formatNaira(balance) })}</p>
        </SheetForm>
      )}
      {sheet === 'balance' && blockMode && (
        <ManagerPinPrompt
          intro={t('stay.checkout.blockIntro', { amount: formatNaira(balance) })}
          onApproved={(managerId) => doCheckOut(managerId)}
          onClose={close}
          returnFocus={returnFocus}
        />
      )}
    </section>
  )
}
