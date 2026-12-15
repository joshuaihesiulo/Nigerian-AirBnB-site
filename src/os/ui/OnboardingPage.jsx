import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { auth } from '../firebase/client'
import { useSession } from '../state/SessionContext'
import { useRooms } from '../state/useRooms'
import { useRoomTypes } from '../state/useRoomTypes'
import { useHotel } from '../state/useHotel'
import { useDevices } from '../state/useDevices'
import { useBookings } from '../state/useBookings'
import { useChecklist } from '../state/useChecklist'
import { setChecklistItem } from '../state/checklistActions'
import { checklistStatus } from '../domain/checklist'
import { isManagerRole } from '../domain/roles'
import { t } from '../i18n/t'

const OWNER_DEVICES = ['owner', 'founder']
const linkCls = 'inline-flex min-h-[44px] items-center text-base font-medium text-gray-900 underline'
const btn =
  'min-h-[44px] rounded-lg border border-gray-300 bg-white px-4 text-base font-medium text-gray-900 hover:bg-gray-50 disabled:opacity-50'

/** Steps in the order an owner does them. `links` are relative to the OS root, like the More page. */
const STEP_DEFS = [
  { key: 'rooms', links: [['setup', 'onboarding.link.setup'], ['import/rooms', 'onboarding.link.importRooms']] },
  { key: 'staff', links: [['staff', 'onboarding.link.staff']] },
  { key: 'settings', links: [['settings', 'onboarding.link.settings']] },
  { key: 'reservations', links: [['import/reservations', 'onboarding.link.importReservations']] },
  { key: 'practice', links: [['more', 'onboarding.link.practice']] },
  { key: 'checkin', links: [['today', 'onboarding.link.today']] },
  { key: 'paper', links: [['founder', 'onboarding.link.founder']] },
]

/** One guided screen for a new hotel: what is done, what is next, and where to go. Managers and owners only. */
export function OnboardingPage() {
  const { hotelId, deviceRole, staff } = useSession()
  const allowed = isManagerRole(staff?.role)
  const ownerDevice = OWNER_DEVICES.includes(deviceRole)
  const gate = allowed ? hotelId : null
  const { rooms } = useRooms(gate)
  const { types } = useRoomTypes(gate)
  const { hotel } = useHotel(gate)
  const { devices } = useDevices(gate)
  const { bookings } = useBookings(gate)
  const { manual, paperChecks, staffCount } = useChecklist(gate)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const ctx = useMemo(() => ({ hotelId, staffId: staff?.id, role: staff?.role, deviceId: auth.currentUser?.uid }), [hotelId, staff])

  const status = useMemo(() => {
    const byKey = Object.fromEntries(
      checklistStatus({
        rooms, roomTypes: types, settingsSaved: Boolean(hotel?.settings), staffCount,
        deviceCount: devices.length, bookingCount: bookings.length, manual,
      }).map((i) => [i.key, i.done]),
    )
    return {
      rooms: byKey.rooms && byKey.rates,
      staff: byKey.staff,
      settings: byKey.fields,
      // Imported or phoned-in reservations; a walk-in is not an existing reservation.
      reservations: bookings.some((b) => b.source !== 'walk_in'),
      practice: byKey.practiceTried,
      checkin: bookings.some((b) => b.status === 'in_house' || b.status === 'checked_out'),
      paper: Object.keys(paperChecks).length > 0,
    }
  }, [rooms, types, hotel, staffCount, devices, bookings, manual, paperChecks])

  const heading = <h1 id="onboarding-title" className="text-2xl font-semibold text-gray-900">{t('onboarding.title')}</h1>
  if (!allowed) {
    return (
      <section className="space-y-3 px-4 py-4" aria-labelledby="onboarding-title">
        {heading}
        <p className="text-sm text-gray-700">{t('onboarding.notAllowed')}</p>
      </section>
    )
  }

  const doneCount = STEP_DEFS.filter((s) => status[s.key]).length

  async function togglePractice() {
    if (busyRef.current) return
    busyRef.current = true
    setBusy(true)
    setError(null)
    try {
      const res = await setChecklistItem(ctx, 'practiceTried', !status.practice)
      res.committed.catch(() => setError(t('onboarding.err.save')))
    } catch {
      setError(t('onboarding.err.save'))
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  return (
    <section className="space-y-5 px-4 py-4" aria-labelledby="onboarding-title">
      {heading}
      <p className="text-base text-gray-800">{t('onboarding.intro')}</p>
      {!ownerDevice && (
        <p role="note" className="rounded-lg border border-gray-300 bg-gray-50 px-3 py-2 text-sm text-gray-900">
          {t('onboarding.notOwnerDevice')}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-lg border border-primary-300 bg-primary-50 px-3 py-2 text-sm text-primary-900">{error}</p>
      )}
      <p className="text-sm font-medium text-gray-900">{t('onboarding.progress', { done: doneCount, total: STEP_DEFS.length })}</p>

      <ol className="space-y-3">
        {STEP_DEFS.map((s, i) => {
          const done = Boolean(status[s.key])
          return (
            <li key={s.key} data-step={s.key} className="space-y-2 rounded-xl border border-gray-200 p-4">
              <div className="flex items-start justify-between gap-3">
                <h2 className="text-lg font-semibold text-gray-900">
                  <span aria-hidden="true">{i + 1}. </span>
                  {t(`onboarding.step.${s.key}.title`)}
                </h2>
                <p className="shrink-0 text-sm font-medium text-gray-900">
                  <span aria-hidden="true">{done ? '✓ ' : '○ '}</span>
                  {done ? t('onboarding.done') : t('onboarding.notDone')}
                </p>
              </div>
              <p className="text-sm text-gray-700">{t(`onboarding.step.${s.key}.body`)}</p>
              <div className="flex flex-wrap gap-x-5">
                {s.links.map(([to, labelKey]) => (
                  <Link key={to} to={`../${to}`} className={linkCls}>{t(labelKey)}</Link>
                ))}
              </div>
              {s.key === 'practice' && ownerDevice && (
                <button type="button" className={btn} disabled={busy} onClick={togglePractice}>
                  {t(done ? 'onboarding.practice.markNotDone' : 'onboarding.practice.markDone')}
                </button>
              )}
            </li>
          )
        })}
      </ol>

      <section aria-labelledby="mistakes-title" className="space-y-2 rounded-xl border border-gray-200 p-4">
        <h2 id="mistakes-title" className="text-lg font-semibold text-gray-900">{t('onboarding.mistakes.title')}</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm text-gray-800">
          <li>{t('onboarding.mistakes.money')}</li>
          <li>{t('onboarding.mistakes.payment')}</li>
          <li>{t('onboarding.mistakes.room')}</li>
          <li>{t('onboarding.mistakes.stay')}</li>
        </ul>
        <Link to="../promises" className={linkCls}>{t('onboarding.link.promises')}</Link>
      </section>
    </section>
  )
}
