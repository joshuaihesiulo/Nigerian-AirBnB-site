import { useState } from 'react'
import { extendStay, moveRoom } from '../../state/stayActions'
import { addDays, nightsBetween } from '../../domain/dates'
import { formatNaira } from '../../domain/money'
import { t } from '../../i18n/t'
import { SheetForm } from './FolioSheets'
import { movableRooms, stayErrorText } from './stayHelpers'
import { useSubmit } from './useSubmit'

const field =
  'w-full min-h-[44px] rounded-lg border border-gray-300 bg-white px-3 py-2 text-base focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-200'
const label = 'mb-1 block text-sm font-medium text-gray-800'

/** Cancel and no-show: both need a reason, and both are recorded as events. */
export function ReasonSheet({ id, title, hint, submitLabel, action, onSaved, onClose, returnFocus }) {
  const [reason, setReason] = useState('')
  const { busy, error, run } = useSubmit(onSaved)
  const blocked = reason.trim() ? null : t('folio.block.reason')
  return (
    <SheetForm
      id={id}
      title={title}
      subtitle={hint}
      onSubmit={() => run(() => action(reason.trim()), stayErrorText)}
      onClose={onClose}
      returnFocus={returnFocus}
      error={error}
      blocked={blocked}
      busy={busy}
      submitLabel={submitLabel}
      busyLabel={t('folio.busy')}
    >
      <div>
        <label htmlFor={`${id}-reason`} className={label}>
          {t('folio.reason')}
        </label>
        <input id={`${id}-reason`} autoComplete="off" value={reason} onChange={(e) => setReason(e.target.value)} className={field} />
      </div>
    </SheetForm>
  )
}

export function ExtendSheet({ ctx, booking, onSaved, onClose, returnFocus }) {
  const [date, setDate] = useState('')
  const { busy, error, run } = useSubmit(onSaved)

  const valid = date !== '' && date > booking.departure
  const added = valid ? nightsBetween(booking.departure, date) : 0
  let blocked = null
  if (date === '') blocked = t('stay.extend.block.empty')
  else if (!valid) blocked = t('stay.error.badDates')

  return (
    <SheetForm
      id="extend"
      title={t('stay.extend.title', { ref: booking.ref })}
      subtitle={t('stay.extend.current', { date: booking.departure })}
      onSubmit={() => run(() => extendStay(ctx, booking.id, date), stayErrorText)}
      onClose={onClose}
      returnFocus={returnFocus}
      error={error}
      blocked={blocked}
      busy={busy}
      submitLabel={t('stay.extend.submit')}
      busyLabel={t('folio.busy')}
    >
      <div>
        <label htmlFor="extend-date" className={label}>
          {t('stay.extend.date')}
        </label>
        <input
          id="extend-date"
          type="date"
          min={addDays(booking.departure, 1)}
          value={date}
          onChange={(e) => setDate(e.target.value)}
          className={field}
        />
        {valid && (
          <p className="mt-2 text-sm font-medium text-gray-900">
            {t(added === 1 ? 'stay.extend.addsOne' : 'stay.extend.adds', {
              count: added,
              amount: formatNaira(added * booking.rateKobo),
            })}
          </p>
        )}
      </div>
    </SheetForm>
  )
}

export function MoveSheet({ ctx, booking, rooms, bookings, onSaved, onClose, returnFocus }) {
  const [toRoomId, setToRoomId] = useState('')
  const [reason, setReason] = useState('')
  const { busy, error, run } = useSubmit(onSaved)
  const options = movableRooms(rooms, bookings, booking)

  let blocked = null
  if (!toRoomId) blocked = t('stay.move.block.room')
  else if (!reason.trim()) blocked = t('folio.block.reason')

  return (
    <SheetForm
      id="move"
      title={t('stay.move.title', { ref: booking.ref })}
      onSubmit={() => run(() => moveRoom(ctx, booking.id, toRoomId, reason.trim()), stayErrorText)}
      onClose={onClose}
      returnFocus={returnFocus}
      error={error}
      blocked={blocked}
      busy={busy}
      submitLabel={t('stay.move.submit')}
      busyLabel={t('folio.busy')}
    >
      {options.length === 0 && <p className="text-sm text-gray-900">{t('stay.move.none')}</p>}
      <div>
        <label htmlFor="move-room" className={label}>
          {t('stay.move.room')}
        </label>
        <select id="move-room" value={toRoomId} onChange={(e) => setToRoomId(e.target.value)} className={field}>
          <option value="">{t('stay.move.choose')}</option>
          {options.map((r) => (
            <option key={r.id} value={r.id}>
              {t('reserve.roomOption', { number: r.number })}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label htmlFor="move-reason" className={label}>
          {t('folio.reason')}
        </label>
        <input id="move-reason" autoComplete="off" value={reason} onChange={(e) => setReason(e.target.value)} className={field} />
      </div>
    </SheetForm>
  )
}
