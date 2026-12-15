import { useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { auth } from '../firebase/client'
import { useSession } from '../state/SessionContext'
import { useRooms } from '../state/useRooms'
import { useBookings } from '../state/useBookings'
import { useLedger } from '../state/useLedger'
import { useDevices } from '../state/useDevices'
import { useAudit } from '../state/useAudit'
import { useClosedShifts } from '../state/useClosedShifts'
import { useSyncStatus } from '../state/useSyncStatus'
import { useNow } from '../state/useNow'
import { recordHotelNowOpen } from '../state/metricsActions'
import { hotelNow } from '../domain/summary'
import { attentionItems } from '../domain/attention'
import { addDays, lagosToday, lagosDayStartMs } from '../domain/dates'
import { statusLabel, ROOM_STATUSES } from '../domain/roomStatus'
import { formatNaira } from '../domain/money'
import { t } from '../i18n/t'

const STALE_MS = 15 * 60000
const METHODS = ['cash', 'transfer', 'pos', 'other']
const link = 'font-medium text-gray-900 underline underline-offset-2'

function ago(ms) {
  const min = Math.floor(ms / 60000)
  if (min < 1) return t('hnow.justNow')
  if (min < 60) return t('hnow.minAgo', { n: min })
  const h = Math.floor(min / 60)
  if (h < 24) return t('hnow.hourAgo', { n: h })
  return t('hnow.dayAgo', { n: Math.floor(h / 24) })
}

function span(ms) {
  const min = Math.floor(ms / 60000)
  if (min < 60) return t('hnow.forMin', { n: Math.max(min, 1) })
  const h = Math.floor(min / 60)
  return h < 48 ? t('hnow.forHour', { n: h }) : t('hnow.forDay', { n: Math.floor(h / 24) })
}

/** Owner and manager view of the whole hotel. Read-only, every number derived by domain/summary. */
export function HotelNow() {
  const { hotelId } = useSession()
  const now = useNow()
  const today = lagosToday(new Date(now))
  // Stable per day, so the ledger listener is not recreated on every tick.
  const sinceMs = useMemo(() => lagosDayStartMs(addDays(today, -30)), [today])
  const { rooms } = useRooms(hotelId)
  const { bookings } = useBookings(hotelId)
  const { entries } = useLedger(hotelId, { sinceMs })
  const { devices } = useDevices(hotelId)
  // Start of yesterday is always at or before 24 hours ago (discount rule of the attention list).
  const auditSince = useMemo(() => lagosDayStartMs(addDays(today, -1)), [today])
  const { entries: auditEntries } = useAudit(hotelId, { sinceMs: auditSince })
  const shiftsSince = useMemo(() => lagosDayStartMs(addDays(today, -7)), [today])
  const { shifts } = useClosedShifts(hotelId, shiftsSince)
  const sync = useSyncStatus()

  // Counted once per visit, for the whole hotel (never per person).
  const deviceId = auth.currentUser?.uid
  useEffect(() => {
    recordHotelNowOpen(hotelId, deviceId)
  }, [hotelId, deviceId])

  const snap = useMemo(
    () => hotelNow({ rooms, bookings, entries, devices, now, today }),
    [rooms, bookings, entries, devices, now, today],
  )

  const attention = useMemo(
    () => attentionItems({ rooms, bookings, entries, auditEntries, shifts, now, today }).length,
    [rooms, bookings, entries, auditEntries, shifts, now, today],
  )

  const me = auth.currentUser?.uid
  const others = snap.devices.filter((d) => d.id !== me && d.lastSeenMs != null)
  const desk = others[0] ?? null
  // Real connectivity, not the summary label: a queued write of this device must not hide it.
  const denied = sync.state === 'error'
  const offline = sync.offline === true
  const stale = denied || offline || (desk != null && desk.ageMs > STALE_MS)
  const moneyRows = METHODS.filter((m) => {
    const v = snap.money.byMethod[m]
    return v.verifiedKobo > 0 || v.reportedKobo > 0
  })

  return (
    <section className="space-y-5 px-4 py-4" aria-labelledby="hnow-title">
      <h1 id="hnow-title" className="text-2xl font-semibold text-gray-900">{t('hnow.title')}</h1>

      {stale && (
        <p role="status" className="rounded-lg border border-gray-400 bg-gray-50 p-3 text-sm font-medium text-gray-900">
          {denied ? t('hnow.staleNoAccess') : offline ? t('hnow.staleOffline') : t('hnow.staleDesk')}
        </p>
      )}

      {attention > 0 && (
        <p className="text-base text-gray-900">
          <Link to="../attention" className={`${link} inline-flex min-h-11 items-center`}>
            {t(attention === 1 ? 'hnow.attentionOne' : 'hnow.attentionMany', { count: attention })}
          </Link>
        </p>
      )}

      <p className="text-sm text-gray-800">
        {desk ? t('hnow.lastHeard', { age: ago(desk.ageMs) }) : t('hnow.noOtherDevice')}
      </p>

      {rooms.length === 0 ? (
        <p className="text-base text-gray-800">{t('hnow.noRooms')}</p>
      ) : (
        <div>
          <h2 className="text-lg font-semibold text-gray-900">{t('hnow.rooms')}</h2>
          <p className="mt-1 text-xl font-semibold text-gray-900">
            {t('hnow.occupancy', { occupied: snap.occupancy.occupied, sellable: snap.occupancy.sellable, percent: snap.occupancy.percent })}
          </p>
          <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-gray-800">
            {ROOM_STATUSES.filter((s) => snap.roomsByStatus[s]).map((s) => (
              <li key={s}>{`${statusLabel(s)}: ${snap.roomsByStatus[s]}`}</li>
            ))}
          </ul>
          <p className="mt-2 text-sm text-gray-800">
            {t('hnow.movement', { arrivals: snap.arrivals, departures: snap.departures, inHouse: snap.inHouse })}
          </p>
          {snap.dirtyRooms.length > 0 && (
            <ul className="mt-2 space-y-1 text-sm text-gray-800">
              {snap.dirtyRooms.map((r) => (
                <li key={r.id}>
                  {r.sinceMs == null
                    ? t('hnow.dirty', { number: r.number })
                    : t('hnow.dirtyFor', { number: r.number, span: span(Math.max(0, now - r.sinceMs)) })}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <div>
        <h2 className="text-lg font-semibold text-gray-900">{t('hnow.money')}</h2>
        {moneyRows.length === 0 ? (
          <p className="mt-1 text-sm text-gray-800">{t('hnow.noPayments')}</p>
        ) : (
          <ul className="mt-1 space-y-1 text-base text-gray-900">
            {moneyRows.map((m) => (
              <li key={m}>
                {t('hnow.moneyRow', {
                  method: t(`hnow.method.${m}`),
                  verified: formatNaira(snap.money.byMethod[m].verifiedKobo),
                  reported: formatNaira(snap.money.byMethod[m].reportedKobo),
                })}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div>
        <h2 className="text-lg font-semibold text-gray-900">{t('hnow.issues')}</h2>
        {snap.unverified.count === 0 && snap.conflicts === 0 ? (
          <p className="mt-1 text-sm text-gray-800">{t('hnow.noIssues')}</p>
        ) : (
          <ul className="mt-1 space-y-1 text-base text-gray-900">
            {snap.unverified.count > 0 && (
              <li>
                <Link to="../payments" className={link}>
                  {t(snap.unverified.count === 1 ? 'hnow.unverifiedOne' : 'hnow.unverifiedMany', {
                    count: snap.unverified.count,
                    age: span(snap.unverified.oldestAgeMs),
                  })}
                </Link>
              </li>
            )}
            {snap.conflicts > 0 && (
              <li>
                <Link to="../conflicts" className={link}>
                  {t(snap.conflicts === 1 ? 'hnow.conflictOne' : 'hnow.conflictMany', { count: snap.conflicts })}
                </Link>
              </li>
            )}
          </ul>
        )}
      </div>
    </section>
  )
}
