import { useEffect, useMemo, useRef, useState } from 'react'
import { useSession } from '../../state/SessionContext'
import { useRoomTypes } from '../../state/useRoomTypes'
import { useBookings } from '../../state/useBookings'
import { useHotel } from '../../state/useHotel'
import { walkIn } from '../../state/stayActions'
import { readDoc } from '../../state/actionBase'
import { guestDoc } from '../../firebase/refs'
import { auth } from '../../firebase/client'
import { addDays, lagosToday } from '../../domain/dates'
import { guestIdFromPhone, missingFields } from '../../domain/guest'
import { formatNaira, parseNairaInput } from '../../domain/money'
import { t } from '../../i18n/t'
import { ModalSheet } from '../ModalSheet'
import { ConsentNotice } from './ConsentNotice'
import { RegistrationForm } from './RegistrationForm'

const field =
  'w-full min-h-[44px] rounded-lg border border-gray-300 bg-white px-3 py-2 text-base focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-200'
const label = 'mb-1 block text-sm font-medium text-gray-800'
const stepper =
  'min-h-[44px] min-w-[44px] shrink-0 rounded-lg border border-gray-300 bg-white text-xl font-semibold text-gray-900 hover:bg-gray-50 disabled:cursor-not-allowed disabled:text-gray-400'
const submitClass =
  'min-h-[44px] w-full rounded-lg bg-primary-500 px-4 py-2 text-base font-semibold text-white hover:bg-primary-600 disabled:cursor-not-allowed disabled:bg-gray-400'

const MAX_NIGHTS = 60
const ERROR_CODES = ['roomNotFree', 'roomNotReady', 'badPhone', 'noConsent', 'badRate', 'rateReasonRequired', 'badDates']

// Naira text for a kobo amount: "15000", or "15000.50" when there are kobo.
const nairaText = (kobo) => (kobo % 100 === 0 ? String(kobo / 100) : (kobo / 100).toFixed(2))

/**
 * Walk-in check-in for one room. The sheet closes as soon as the batch is queued
 * (walkIn resolves), never when the server confirms: onCheckedIn gets { id, committed }
 * and the caller reports the saved state honestly.
 */
export function WalkInSheet({ room, onClose, onCheckedIn, returnFocus }) {
  const { hotelId, staff } = useSession()
  const { types } = useRoomTypes(hotelId)
  const { bookings, loading: bookingsLoading } = useBookings(hotelId)
  const { settings } = useHotel(hotelId)

  const [phone, setPhone] = useState('')
  const [name, setName] = useState('')
  const [returning, setReturning] = useState(false)
  const [fields, setFields] = useState({})
  const [nights, setNights] = useState(1)
  const [rateText, setRateText] = useState(null)
  const [rateReason, setRateReason] = useState('')
  const [consent, setConsent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const sending = useRef(false)

  const guestId = guestIdFromPhone(phone)

  // Look the guest up in the local cache (readDoc is cache first and never throws), so a
  // returning guest autofills offline too. A stale answer for an older phone is dropped.
  useEffect(() => {
    let cancelled = false
    if (!guestId) {
      setReturning(false)
      return undefined
    }
    readDoc(guestDoc(hotelId, guestId)).then((guest) => {
      if (cancelled) return
      setReturning(Boolean(guest))
      if (!guest) return
      if (guest.name) setName(guest.name)
      if (guest.fields && typeof guest.fields === 'object') setFields({ ...guest.fields })
    })
    return () => {
      cancelled = true
    }
  }, [hotelId, guestId])

  const roomType = types.find((ty) => ty.id === room.typeId) ?? null
  const defaultKobo = Number.isInteger(roomType?.rateKobo) ? roomType.rateKobo : null
  const rateValue = rateText ?? (defaultKobo !== null ? nairaText(defaultKobo) : '')
  const parsedRate = parseNairaInput(rateValue)
  const rateKobo = parsedRate.ok ? parsedRate.kobo : null
  const rateChanged = defaultKobo !== null && rateKobo !== null && rateKobo !== defaultKobo
  const reasonMissing = rateChanged && rateReason.trim() === ''
  const total = rateKobo !== null ? nights * rateKobo : null
  const departure = addDays(lagosToday(), nights)

  const registrationFields = settings.registrationFields
  const missing = missingFields(registrationFields, { ...fields, name, phone })
  const missingExtra = missing.filter((k) => k !== 'name' && k !== 'phone')

  // The first thing standing in the way, shown beside the disabled button.
  let blocked = null
  if (!guestId) blocked = t('walkin.block.phone')
  else if (name.trim() === '') blocked = t('walkin.block.name')
  else if (missingExtra.length > 0) {
    const names = missingExtra.map((k) => registrationFields.find((f) => f.key === k)?.label ?? k).join(', ')
    blocked = t('walkin.block.fields', { fields: names })
  } else if (rateKobo === null) blocked = t('walkin.block.rate')
  else if (reasonMissing) blocked = t('walkin.rateReasonNeeded')
  else if (!consent) blocked = t('walkin.block.consent')

  const stepNights = (delta) => setNights((n) => Math.min(MAX_NIGHTS, Math.max(1, n + delta)))
  const onNightsInput = (e) => {
    const n = Number(e.target.value)
    if (Number.isInteger(n)) setNights(Math.min(MAX_NIGHTS, Math.max(1, n)))
  }

  const ctx = useMemo(
    () => ({
      hotelId,
      staffId: staff?.id,
      role: staff?.role,
      deviceId: auth.currentUser?.uid,
      settings,
      // While the live list loads, let the action read its own cache instead of an empty list.
      bookings: bookingsLoading ? undefined : bookings,
    }),
    [hotelId, staff, settings, bookings, bookingsLoading],
  )

  async function submit(e) {
    e.preventDefault()
    // A second click while the first is still validating must not queue a second stay.
    if (blocked || sending.current) return
    sending.current = true
    setBusy(true)
    setError(null)
    try {
      const result = await walkIn(ctx, {
        roomId: room.id,
        roomTypeId: room.typeId ?? null,
        departure,
        rateKobo,
        rateReason: rateChanged ? rateReason.trim() : null,
        guest: { name: name.trim(), phone: phone.trim(), fields },
        consent,
      })
      onCheckedIn(result)
    } catch (err) {
      sending.current = false
      setBusy(false)
      setError(t(ERROR_CODES.includes(err?.code) ? `walkin.error.${err.code}` : 'walkin.error.generic'))
    }
  }

  return (
    <ModalSheet
      labelledBy="walkin-title"
      onClose={onClose}
      returnFocus={returnFocus}
      closeOnBackdrop={false}
      className="max-w-lg"
    >
      <form onSubmit={submit} noValidate>
        <h2 id="walkin-title" className="text-xl font-semibold text-gray-900">
          {t('walkin.title', { number: room.number })}
        </h2>
        {roomType && <p className="mt-1 text-sm text-gray-700">{roomType.name}</p>}

        <div className="mt-4 grid gap-4">
          <div>
            <label htmlFor="walkin-phone" className={label}>
              {t('walkin.phone')}
            </label>
            <input
              id="walkin-phone"
              type="tel"
              inputMode="tel"
              autoComplete="off"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              aria-describedby="walkin-phone-hint"
              className={field}
            />
            <p id="walkin-phone-hint" className="mt-1 text-sm text-gray-700">
              {returning ? <strong className="font-semibold text-gray-900">{t('walkin.returning')}</strong> : t('walkin.phoneHint')}
            </p>
          </div>

          <div>
            <label htmlFor="walkin-name" className={label}>
              {t('walkin.name')}
            </label>
            <input
              id="walkin-name"
              autoComplete="off"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={field}
            />
          </div>

          <div>
            <label htmlFor="walkin-nights" className={label}>
              {t('walkin.nights')}
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label={t('walkin.nightsLess')}
                disabled={nights <= 1}
                onClick={() => stepNights(-1)}
                className={stepper}
              >
                −
              </button>
              <input
                id="walkin-nights"
                type="number"
                inputMode="numeric"
                min="1"
                max={MAX_NIGHTS}
                value={nights}
                onChange={onNightsInput}
                className={`${field} text-center`}
              />
              <button
                type="button"
                aria-label={t('walkin.nightsMore')}
                disabled={nights >= MAX_NIGHTS}
                onClick={() => stepNights(1)}
                className={stepper}
              >
                +
              </button>
            </div>
            <p className="mt-1 text-sm text-gray-700">{t('walkin.departs', { date: departure })}</p>
          </div>

          <div>
            <label htmlFor="walkin-rate" className={label}>
              {t('walkin.rate')}
            </label>
            <input
              id="walkin-rate"
              inputMode="decimal"
              autoComplete="off"
              value={rateValue}
              onChange={(e) => setRateText(e.target.value)}
              aria-invalid={rateKobo === null}
              className={field}
            />
            {rateChanged && (
              <div className="mt-3">
                <label htmlFor="walkin-rate-reason" className={label}>
                  {t('walkin.rateReason')}
                </label>
                <input
                  id="walkin-rate-reason"
                  autoComplete="off"
                  value={rateReason}
                  onChange={(e) => setRateReason(e.target.value)}
                  aria-invalid={reasonMissing}
                  aria-describedby={reasonMissing ? 'walkin-rate-reason-error' : undefined}
                  className={field}
                />
                {reasonMissing && (
                  <p id="walkin-rate-reason-error" className="mt-1 text-sm font-medium text-primary-900">
                    {t('walkin.rateReasonNeeded')}
                  </p>
                )}
              </div>
            )}
          </div>

          <RegistrationForm
            fields={registrationFields}
            values={fields}
            onChange={(key, value) => setFields((f) => ({ ...f, [key]: value }))}
          />

          <ConsentNotice checked={consent} onChange={setConsent} />

          <div className="flex items-baseline justify-between gap-2 border-t border-gray-200 pt-3">
            <span className="text-base font-medium text-gray-800">{t('walkin.total')}</span>
            <span data-testid="walkin-total" className="text-xl font-semibold text-gray-900">
              {total !== null ? formatNaira(total) : '—'}
            </span>
          </div>
        </div>

        {error && (
          <p role="alert" className="mt-3 rounded-lg border border-primary-300 bg-primary-50 px-3 py-2 text-sm text-primary-900">
            {error}
          </p>
        )}

        <p id="walkin-blocked" className="mt-3 min-h-[1.25rem] text-sm text-gray-700">
          {blocked}
        </p>
        <button
          type="submit"
          disabled={Boolean(blocked) || busy}
          aria-describedby={blocked ? 'walkin-blocked' : undefined}
          className={`mt-1 ${submitClass}`}
        >
          {busy ? t('walkin.busy') : t('walkin.submit')}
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
