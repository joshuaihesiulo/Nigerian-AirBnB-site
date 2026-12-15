import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useSession } from '../state/SessionContext'
import { useRooms } from '../state/useRooms'
import { useBookings } from '../state/useBookings'
import { useLedger } from '../state/useLedger'
import { useAudit } from '../state/useAudit'
import { useClosedShifts } from '../state/useClosedShifts'
import { useNow } from '../state/useNow'
import { useSyncStatus } from '../state/useSyncStatus'
import { isManagerRole } from '../domain/roles'
import { attentionItems } from '../domain/attention'
import { addDays, lagosToday, lagosDayStartMs } from '../domain/dates'
import { formatNaira } from '../domain/money'
import { t } from '../i18n/t'

const dayFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' })
const GROUPS = ['financial', 'reservation', 'housekeeping', 'maintenance', 'staff']
const link = 'inline-flex min-h-11 items-center font-medium text-gray-900 underline underline-offset-2'

function itemText(item, { refById, numberById }) {
  const p = item.params
  const method = p.method ? (t(`hnow.method.${p.method}`) === `hnow.method.${p.method}` ? p.method : t(`hnow.method.${p.method}`)) : ''
  return t(item.titleKey, {
    ...p,
    amount: p.amountKobo != null ? formatNaira(p.amountKobo) : '-',
    method,
    hours: p.ageHours ?? p.hours ?? 0,
    ref: p.ref ?? (p.bookingId ? (refById.get(p.bookingId) ?? p.bookingId) : '-'),
    room: numberById.get(p.roomId) ?? p.roomId ?? '-',
    number: p.number,
    departure: p.departure ? dayFmt.format(new Date(`${p.departure}T00:00:00Z`)) : '-',
  })
}

function AttentionBody({ hotelId }) {
  const now = useNow()
  const today = lagosToday(new Date(now))
  const ledgerSince = useMemo(() => lagosDayStartMs(addDays(today, -30)), [today])
  // Start of yesterday is always at or before 24 hours ago.
  const auditSince = useMemo(() => lagosDayStartMs(addDays(today, -1)), [today])
  const { rooms, loading: roomsLoading } = useRooms(hotelId)
  const { bookings, loading: bookingsLoading, error: bookingsError } = useBookings(hotelId)
  const { entries, loading: ledgerLoading, error: ledgerError } = useLedger(hotelId, { sinceMs: ledgerSince })
  const { entries: auditEntries, loading: auditLoading, error: auditError } = useAudit(hotelId, { sinceMs: auditSince })
  const shiftsSince = useMemo(() => lagosDayStartMs(addDays(today, -7)), [today])
  const { shifts, loading: shiftsLoading, error: shiftsError } = useClosedShifts(hotelId, shiftsSince)
  const sync = useSyncStatus()
  // useRooms exposes no error field, so a rooms failure cannot be shown here.
  const failed = !!(bookingsError || ledgerError || auditError || shiftsError)
  const loading = roomsLoading || bookingsLoading || ledgerLoading || auditLoading || shiftsLoading

  const items = useMemo(
    () => attentionItems({ rooms, bookings, entries, auditEntries, shifts, now, today }),
    [rooms, bookings, entries, auditEntries, shifts, now, today],
  )
  const refById = useMemo(() => new Map(bookings.map((b) => [b.id, b.ref ?? b.id])), [bookings])
  const numberById = useMemo(() => new Map(rooms.map((r) => [r.id, r.number ?? r.id])), [rooms])

  if (loading) return <p role="status" className="mt-4 text-base text-gray-800">{t('attention.loading')}</p>

  const notes = (
    <>
      {failed && <p role="alert" className="mt-4 text-base font-medium text-gray-900">{t('attention.loadError')}</p>}
      {sync.offline === true && <p role="status" className="mt-2 text-sm font-medium text-gray-900">{t('os.offlineCaveat')}</p>}
    </>
  )
  // An error or an offline gap is never reported as all clear.
  if (items.length === 0) {
    return (
      <div>
        {notes}
        {!failed && <p className="mt-4 text-base font-medium text-gray-900">{t('attention.allClear')}</p>}
        <p className="mt-4 text-xs text-gray-700">{t('attention.olderNote')}</p>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {notes}
      {GROUPS.filter((g) => items.some((i) => i.group === g)).map((g) => (
        <section key={g} aria-labelledby={`att-${g}`}>
          <h2 id={`att-${g}`} className="text-lg font-semibold text-gray-900">{t(`attention.group.${g}`)}</h2>
          <ul className="mt-1 divide-y divide-gray-200 rounded-lg border border-gray-200">
            {items.filter((i) => i.group === g).map((i) => (
              <li key={i.id} className="px-4 py-3 text-base text-gray-900">
                <span className="mr-2 inline-block rounded border border-gray-400 px-2 text-xs font-semibold uppercase">
                  {t(`attention.severity.${i.severity}`)}
                </span>
                <Link to={`../${i.link}`} className={link}>{itemText(i, { refById, numberById })}</Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <p className="text-xs text-gray-700">{t('attention.olderNote')}</p>
    </div>
  )
}

/** What needs action now, built only from recorded data. In-app only; read-only. */
export function AttentionPage() {
  const { hotelId, staff } = useSession()
  const allowed = isManagerRole(staff?.role)
  return (
    <section className="px-4 py-4" aria-labelledby="attention-title">
      <h1 id="attention-title" className="text-2xl font-semibold text-gray-900">{t('attention.title')}</h1>
      {allowed ? (
        <>
          <p className="mt-1 text-sm text-gray-800">{t('attention.inAppNote')}</p>
          <AttentionBody hotelId={hotelId} />
        </>
      ) : (
        <p className="mt-3 text-base text-gray-800">{t('attention.noAccess')}</p>
      )}
    </section>
  )
}
