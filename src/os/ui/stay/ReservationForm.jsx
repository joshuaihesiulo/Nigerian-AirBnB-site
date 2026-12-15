import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useRooms } from '../../state/useRooms'
import { useRoomTypes } from '../../state/useRoomTypes'
import { useStayCtx } from '../../state/useStayCtx'
import { createReservation } from '../../state/stayActions'
import { addDays, lagosToday, nightsBetween } from '../../domain/dates'
import { guestIdFromPhone } from '../../domain/guest'
import { formatNaira, koboToNairaText, parseNairaInput } from '../../domain/money'
import { isRoomFree } from '../../domain/stay'
import { t } from '../../i18n/t'

const field =
  'w-full min-h-[44px] rounded-lg border border-gray-300 bg-white px-3 py-2 text-base focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-200'
const label = 'mb-1 block text-sm font-medium text-gray-800'
const submitClass =
  'min-h-[44px] w-full rounded-lg bg-primary-500 px-4 py-2 text-base font-semibold text-white hover:bg-primary-600 disabled:cursor-not-allowed disabled:bg-gray-400'

const SOURCES = ['walk_in', 'phone', 'whatsapp', 'other']
const ERROR_CODES = ['roomNotFree', 'badPhone', 'badRate', 'rateReasonRequired', 'badDates', 'badSource']

/**
 * New reservation (phone, WhatsApp or other). A specific free room is required: there are no
 * unassigned bookings. The form reports "Saved on this phone" as soon as the batch is queued
 * and "saved" only when the server acknowledges. A deposit is taken afterwards on the stay page.
 */
export function ReservationForm() {
  const { ctx, hotelId, bookings } = useStayCtx()
  const { rooms } = useRooms(hotelId)
  const { types } = useRoomTypes(hotelId)

  const [source, setSource] = useState('phone')
  const [arrival, setArrival] = useState(() => lagosToday())
  const [departure, setDeparture] = useState(() => addDays(lagosToday(), 1))
  const [typeId, setTypeId] = useState('')
  const [chosenRoom, setChosenRoom] = useState('')
  const [phone, setPhone] = useState('')
  const [name, setName] = useState('')
  const [rateText, setRateText] = useState(null)
  const [rateReason, setRateReason] = useState('')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [done, setDone] = useState(null) // { id, state: 'queued' | 'saved' | 'failed' }
  const sending = useRef(false)

  const datesOk = Boolean(arrival) && Boolean(departure) && nightsBetween(arrival, departure) >= 1
  const nights = datesOk ? nightsBetween(arrival, departure) : 0
  const roomType = types.find((ty) => ty.id === typeId) ?? null

  const freeRooms = !datesOk || !typeId
    ? []
    : rooms.filter((r) => r.typeId === typeId && isRoomFree(bookings, r.id, arrival, departure))
  const roomId = freeRooms.some((r) => r.id === chosenRoom) ? chosenRoom : ''
  // The chosen room stopped being free (dates, type or another device changed): forget it, so it is
  // never silently selected again later.
  if (chosenRoom && !roomId) setChosenRoom('')

  const defaultKobo = Number.isInteger(roomType?.rateKobo) ? roomType.rateKobo : null
  const rateValue = rateText ?? (defaultKobo !== null ? koboToNairaText(defaultKobo) : '')
  const parsedRate = parseNairaInput(rateValue)
  const rateKobo = parsedRate.ok ? parsedRate.kobo : null
  const rateChanged = defaultKobo !== null && rateKobo !== null && rateKobo !== defaultKobo
  const reasonMissing = rateChanged && rateReason.trim() === ''
  const total = rateKobo !== null && nights > 0 ? nights * rateKobo : null

  // The first thing standing in the way, shown beside the disabled button.
  let blocked = null
  if (!datesOk) blocked = t('reserve.block.dates')
  else if (!typeId) blocked = t('reserve.block.type')
  else if (!roomId) blocked = t('reserve.block.room')
  else if (!guestIdFromPhone(phone)) blocked = t('reserve.block.phone')
  else if (name.trim() === '') blocked = t('reserve.block.name')
  else if (rateKobo === null) blocked = t('reserve.block.rate')
  else if (reasonMissing) blocked = t('reserve.block.reason')

  function changeType(next) {
    setTypeId(next)
    setRateText(null)
    setRateReason('')
  }

  function reset() {
    setSource('phone')
    setArrival(lagosToday())
    setDeparture(addDays(lagosToday(), 1))
    setTypeId('')
    setChosenRoom('')
    setPhone('')
    setName('')
    setRateText(null)
    setRateReason('')
    setNotes('')
    setBusy(false)
    setError(null)
    setDone(null)
    sending.current = false
  }

  async function submit(e) {
    e.preventDefault()
    // A second tap while the first is still validating must not queue a second booking.
    if (blocked || sending.current) return
    sending.current = true
    setBusy(true)
    setError(null)
    let result
    try {
      result = await createReservation(ctx, {
        source,
        roomId,
        roomTypeId: typeId,
        arrival,
        departure,
        rateKobo,
        rateReason: rateChanged ? rateReason.trim() : null,
        notes: notes.trim() || null,
        guest: { name: name.trim(), phone: phone.trim(), fields: {} },
      })
    } catch (err) {
      sending.current = false
      setBusy(false)
      setError(t(ERROR_CODES.includes(err?.code) ? `reserve.error.${err.code}` : 'reserve.error.generic'))
      return
    }
    // Queued: show it now, upgrade to "saved" only when the server acknowledges.
    setBusy(false)
    setDone({ id: result.id, state: 'queued' })
    Promise.resolve(result.committed).then(
      () => setDone((d) => (d?.id === result.id ? { ...d, state: 'saved' } : d)),
      () => setDone((d) => (d?.id === result.id ? { ...d, state: 'failed' } : d)),
    )
  }

  if (done) {
    return (
      <section className="px-4 py-4" aria-labelledby="reserve-title">
        <h1 id="reserve-title" className="text-2xl font-semibold text-gray-900">
          {t('reserve.title')}
        </h1>
        {done.state === 'failed' ? (
          <p role="alert" className="mt-3 rounded-lg border border-primary-300 bg-primary-50 px-3 py-2 text-sm text-primary-900">
            {t('reserve.saveFailed')}
          </p>
        ) : (
          <p role="status" className="mt-3 rounded-lg border border-gray-300 bg-gray-50 px-3 py-2 text-sm text-gray-900">
            {done.state === 'saved' ? t('reserve.saved') : t('reserve.queued')}
          </p>
        )}
        <div className="mt-4 grid max-w-lg gap-2">
          <Link
            to={`../stay/${done.id}`}
            relative="path"
            className={`flex items-center justify-center text-center ${submitClass}`}
          >
            {t('reserve.open')}
          </Link>
          <button
            type="button"
            onClick={reset}
            className="min-h-[44px] w-full rounded-lg border border-gray-300 bg-white px-4 py-2 text-base font-medium text-gray-900 hover:bg-gray-50"
          >
            {t('reserve.another')}
          </button>
        </div>
      </section>
    )
  }

  return (
    <section className="px-4 py-4" aria-labelledby="reserve-title">
      <h1 id="reserve-title" className="text-2xl font-semibold text-gray-900">
        {t('reserve.title')}
      </h1>
      <form onSubmit={submit} noValidate aria-labelledby="reserve-title" className="mt-4 grid max-w-lg gap-4">
        <div>
          <label htmlFor="reserve-source" className={label}>
            {t('reserve.source')}
          </label>
          <select id="reserve-source" value={source} onChange={(e) => setSource(e.target.value)} className={field}>
            {SOURCES.map((s) => (
              <option key={s} value={s}>
                {t(`reserve.source.${s}`)}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2">
          <div>
            <label htmlFor="reserve-arrival" className={label}>
              {t('reserve.arrival')}
            </label>
            <input
              id="reserve-arrival"
              type="date"
              value={arrival}
              onChange={(e) => setArrival(e.target.value)}
              aria-invalid={!datesOk}
              aria-describedby={!datesOk ? 'reserve-dates-error' : undefined}
              className={field}
            />
          </div>
          <div>
            <label htmlFor="reserve-departure" className={label}>
              {t('reserve.departure')}
            </label>
            <input
              id="reserve-departure"
              type="date"
              value={departure}
              onChange={(e) => setDeparture(e.target.value)}
              aria-invalid={!datesOk}
              aria-describedby={!datesOk ? 'reserve-dates-error' : undefined}
              className={field}
            />
          </div>
        </div>
        {!datesOk ? (
          <p id="reserve-dates-error" role="alert" className="-mt-2 text-sm font-medium text-primary-900">
            {t('reserve.datesInvalid')}
          </p>
        ) : (
          <p className="-mt-2 text-sm text-gray-700">{nights === 1 ? t('reserve.night') : t('reserve.nights', { count: nights })}</p>
        )}

        <div>
          <label htmlFor="reserve-type" className={label}>
            {t('reserve.roomType')}
          </label>
          <select id="reserve-type" value={typeId} onChange={(e) => changeType(e.target.value)} className={field}>
            <option value="">{t('reserve.chooseType')}</option>
            {types.map((ty) => (
              <option key={ty.id} value={ty.id}>
                {ty.name}
              </option>
            ))}
          </select>
        </div>

        {datesOk && typeId && (
          <fieldset>
            <legend className={label}>{t('reserve.room')}</legend>
            {freeRooms.length === 0 ? (
              <p className="text-sm text-gray-700">{t('reserve.noFreeRoom')}</p>
            ) : (
              <div className="grid grid-cols-2 gap-2 min-[420px]:grid-cols-3">
                {freeRooms.map((r) => (
                  <label
                    key={r.id}
                    className={`flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border-2 px-3 text-base font-medium text-gray-900 ${
                      roomId === r.id ? 'border-gray-900 bg-gray-50' : 'border-gray-300 bg-white'
                    }`}
                  >
                    <input
                      type="radio"
                      name="reserve-room"
                      value={r.id}
                      checked={roomId === r.id}
                      onChange={() => setChosenRoom(r.id)}
                      className="h-5 w-5 shrink-0 text-primary-500 focus:ring-2 focus:ring-primary-200"
                    />
                    <span>{t('reserve.roomOption', { number: r.number })}</span>
                  </label>
                ))}
              </div>
            )}
          </fieldset>
        )}

        <div>
          <label htmlFor="reserve-phone" className={label}>
            {t('reserve.phone')}
          </label>
          <input
            id="reserve-phone"
            type="tel"
            inputMode="tel"
            autoComplete="off"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className={field}
          />
        </div>

        <div>
          <label htmlFor="reserve-name" className={label}>
            {t('reserve.name')}
          </label>
          <input
            id="reserve-name"
            autoComplete="off"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={field}
          />
        </div>

        <div>
          <label htmlFor="reserve-rate" className={label}>
            {t('reserve.rate')}
          </label>
          <input
            id="reserve-rate"
            inputMode="decimal"
            autoComplete="off"
            value={rateValue}
            onChange={(e) => setRateText(e.target.value)}
            aria-invalid={Boolean(typeId) && rateKobo === null}
            className={field}
          />
          {rateChanged && (
            <div className="mt-3">
              <label htmlFor="reserve-rate-reason" className={label}>
                {t('reserve.rateReason')}
              </label>
              <input
                id="reserve-rate-reason"
                autoComplete="off"
                value={rateReason}
                onChange={(e) => setRateReason(e.target.value)}
                aria-invalid={reasonMissing}
                className={field}
              />
            </div>
          )}
        </div>

        <div>
          <label htmlFor="reserve-notes" className={label}>
            {t('reserve.notes')}
          </label>
          <input
            id="reserve-notes"
            autoComplete="off"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className={field}
          />
        </div>

        <div className="flex items-baseline justify-between gap-2 border-t border-gray-200 pt-3">
          <span className="text-base font-medium text-gray-800">{t('reserve.total')}</span>
          <span data-testid="reserve-total" className="text-xl font-semibold text-gray-900">
            {total !== null ? formatNaira(total) : '—'}
          </span>
        </div>

        {error && (
          <p role="alert" className="rounded-lg border border-primary-300 bg-primary-50 px-3 py-2 text-sm text-primary-900">
            {error}
          </p>
        )}

        <div>
          <p id="reserve-blocked" className="min-h-[1.25rem] text-sm text-gray-700">
            {blocked}
          </p>
          <button
            type="submit"
            disabled={Boolean(blocked) || busy}
            aria-describedby={blocked ? 'reserve-blocked' : undefined}
            className={`mt-1 ${submitClass}`}
          >
            {busy ? t('reserve.busy') : t('reserve.submit')}
          </button>
        </div>
      </form>
    </section>
  )
}
