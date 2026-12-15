import { useEffect, useMemo, useState } from 'react'
import { getDocs } from 'firebase/firestore'
import { staffCol } from '../firebase/refs'
import { useSession } from '../state/SessionContext'
import { useRooms } from '../state/useRooms'
import { useBookings } from '../state/useBookings'
import { useLedger } from '../state/useLedger'
import { useAudit } from '../state/useAudit'
import { useRoomTypes } from '../state/useRoomTypes'
import { useNow } from '../state/useNow'
import { useSyncStatus } from '../state/useSyncStatus'
import { isManagerRole } from '../domain/roles'
import { addDays, lagosToday, lagosDayStartMs } from '../domain/dates'
import { formatNaira } from '../domain/money'
import {
  occupancyByWeekday, revenueByDay, revenueByRoomType, compareToSameWeekday, weekdayPattern, staffActivity, historyDays,
} from '../domain/insights'
import { t } from '../i18n/t'

const dayFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' })
const dateLabel = (date) => dayFmt.format(new Date(`${date}T00:00:00Z`))

/** Names for the staff activity list. A read only; ids are shown if it fails. */
function useStaffNames(hotelId) {
  const [names, setNames] = useState({})
  useEffect(() => {
    if (!hotelId) return undefined
    let live = true
    getDocs(staffCol(hotelId))
      .then((snap) => {
        // Keep only id and name; the rest of the staff documents is never held in state.
        if (live) setNames(Object.fromEntries(snap.docs.map((d) => [d.id, d.data().name ?? d.id])))
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [hotelId])
  return names
}

function InsightsBody({ hotelId }) {
  const now = useNow()
  const today = lagosToday(new Date(now))
  // Stable per day so the listeners are not recreated on every tick.
  const sinceMs = useMemo(() => lagosDayStartMs(addDays(today, -14)), [today])
  const auditSince = useMemo(() => lagosDayStartMs(addDays(today, -6)), [today])
  const { rooms, loading: roomsLoading } = useRooms(hotelId)
  const { bookings, loading: bookingsLoading, error: bookingsError } = useBookings(hotelId)
  const { entries, loading: ledgerLoading, error: ledgerError } = useLedger(hotelId, { sinceMs })
  const { entries: audit, loading: auditLoading, error: auditError } = useAudit(hotelId, { sinceMs: auditSince })
  const { types, loading: typesLoading } = useRoomTypes(hotelId)
  const typeSince = useMemo(() => lagosDayStartMs(addDays(today, -29)), [today])
  const { entries: typeEntries, loading: typeLedgerLoading, error: typeLedgerError } = useLedger(hotelId, { sinceMs: typeSince })
  const names = useStaffNames(hotelId)
  const sync = useSyncStatus()
  // useRooms exposes no error field, so a rooms failure cannot be shown here.
  const failed = !!(bookingsError || ledgerError || auditError || typeLedgerError)
  const loading = roomsLoading || bookingsLoading || ledgerLoading || auditLoading || typesLoading || typeLedgerLoading

  const money = useMemo(() => revenueByDay(entries, { today, days: 14 }), [entries, today])
  const compare = useMemo(() => compareToSameWeekday(entries, { today }), [entries, today])
  const byType = useMemo(() => revenueByRoomType(typeEntries, bookings, rooms, types, { today }), [typeEntries, bookings, rooms, types, today])
  const occupancy = useMemo(() => occupancyByWeekday(bookings, rooms, { today }), [bookings, rooms, today])
  const history = useMemo(() => historyDays(bookings, today), [bookings, today])
  const pattern = useMemo(() => weekdayPattern(occupancy, { historyDays: history }), [occupancy, history])
  const staff = useMemo(() => staffActivity(audit, { today, staffNames: names }), [audit, today, names])

  if (loading) return <p role="status" className="mt-4 text-base text-gray-800">{t('insights.loading')}</p>
  // An error is never shown as an empty hotel.
  if (failed) return <p role="alert" className="mt-4 text-base font-medium text-gray-900">{t('insights.loadError')}</p>

  const maxKobo = Math.max(1, ...money.map((r) => r.verifiedKobo + r.reportedKobo))
  const anyMoney = money.some((r) => r.verifiedKobo > 0 || r.reportedKobo > 0)
  const anyOccupancy = occupancy.some((w) => w.observedDays > 0)
  const day = (n) => t(`insights.days.${n}`)

  return (
    <div className="mt-4 space-y-8">
      {sync.offline === true && <p role="status" className="text-sm font-medium text-gray-900">{t('os.offlineCaveat')}</p>}
      <section aria-labelledby="ins-money">
        <h2 id="ins-money" className="text-lg font-semibold text-gray-900">{t('insights.money')}</h2>
        {!anyMoney ? (
          <p className="mt-1 text-sm text-gray-800">{t('insights.noMoney')}</p>
        ) : (
          <>
            <ul className="mt-2 space-y-2">
              {money.map((r) => (
                <li key={r.date}>
                  <p className="text-sm text-gray-900">
                    {t('insights.moneyRow', { date: dateLabel(r.date), verified: formatNaira(r.verifiedKobo), reported: formatNaira(r.reportedKobo) })}
                  </p>
                  <div className="mt-1 flex h-2 w-full overflow-hidden rounded bg-gray-100" aria-hidden="true">
                    <div className="bg-gray-900" style={{ width: `${(r.verifiedKobo / maxKobo) * 100}%` }} />
                    <div className="bg-gray-400" style={{ width: `${(r.reportedKobo / maxKobo) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-gray-700">{t('insights.moneyNote')}</p>
          </>
        )}
        <h3 className="mt-4 text-base font-semibold text-gray-900">{t('insights.compareTitle')}</h3>
        <p className="mt-1 text-sm text-gray-800">
          {compare.todayKobo === 0 && compare.lastWeekKobo === 0
            ? t('insights.compareNone')
            : compare.changePercent === null
              ? t('insights.compareNoBase', { today: formatNaira(compare.todayKobo) })
              : t('insights.compareFull', { today: formatNaira(compare.todayKobo), lastWeek: formatNaira(compare.lastWeekKobo) })}
        </p>
      </section>

      <section aria-labelledby="ins-type">
        <h2 id="ins-type" className="text-lg font-semibold text-gray-900">{t('insights.byType')}</h2>
        {byType.length === 0 ? (
          <p className="mt-1 text-sm text-gray-800">{t('insights.noByType')}</p>
        ) : (
          <>
            <ul className="mt-2 space-y-1 text-sm text-gray-900">
              {byType.map((r) => (
                <li key={r.typeId ?? 'unassigned'}>
                  {t('insights.byTypeRow', { type: r.name ?? t('insights.unassigned'), verified: formatNaira(r.verifiedKobo), reported: formatNaira(r.reportedKobo) })}
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-gray-700">{t('insights.byTypeNote')}</p>
          </>
        )}
      </section>

      <section aria-labelledby="ins-occ">
        <h2 id="ins-occ" className="text-lg font-semibold text-gray-900">{t('insights.occupancy')}</h2>
        {!anyOccupancy ? (
          <p className="mt-1 text-sm text-gray-800">{t('insights.noOccupancy')}</p>
        ) : (
          <>
            <ul className="mt-2 space-y-1 text-sm text-gray-900">
              {occupancy.map((w) => (
                <li key={w.weekday}>
                  {w.percent === null
                    ? t('insights.occFew', { day: day(w.weekday), observed: w.observedDays })
                    : t('insights.occRow', { day: day(w.weekday), percent: w.percent, occupied: w.occupiedNights, available: w.availableNights })}
                </li>
              ))}
            </ul>
            <p className="mt-2 text-xs text-gray-700">{t('insights.occNote')}</p>
          </>
        )}
      </section>

      <section aria-labelledby="ins-pattern">
        <h2 id="ins-pattern" className="text-lg font-semibold text-gray-900">{t('insights.pattern')}</h2>
        {pattern.kind === 'insufficient' && (
          <p className="mt-1 text-sm text-gray-800">{t('insights.patternInsufficient', { days: pattern.neededDays })}</p>
        )}
        {pattern.kind === 'flat' && <p className="mt-1 text-sm text-gray-800">{t('insights.patternFlat')}</p>}
        {pattern.kind === 'pattern' && (
          <div className="mt-1 space-y-1 text-sm text-gray-800">
            <p>{t('insights.patternBusy', { day: day(pattern.busiest), percent: pattern.busiestPercent })}</p>
            <p>{t('insights.patternQuiet', { day: day(pattern.quietest), percent: pattern.quietestPercent })}</p>
            <p>{t('insights.patternAdvice')}</p>
          </div>
        )}
      </section>

      <section aria-labelledby="ins-staff">
        <h2 id="ins-staff" className="text-lg font-semibold text-gray-900">{t('insights.staff')}</h2>
        {staff.length === 0 ? (
          <p className="mt-1 text-sm text-gray-800">{t('insights.noStaff')}</p>
        ) : (
          <ul className="mt-2 space-y-1 text-sm text-gray-900">
            {staff.map((s) => (
              <li key={s.staffId}>{t('insights.staffRow', { name: s.staffName, count: s.actions })}</li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

/** Owner and manager history from recorded data only. Read-only: no writes. */
export function InsightsPage() {
  const { hotelId, staff } = useSession()
  const allowed = isManagerRole(staff?.role)
  return (
    <section className="px-4 py-4" aria-labelledby="insights-title">
      <h1 id="insights-title" className="text-2xl font-semibold text-gray-900">{t('insights.title')}</h1>
      {allowed ? (
        <>
          <p className="mt-1 text-sm text-gray-800">{t('insights.intro')}</p>
          <InsightsBody hotelId={hotelId} />
        </>
      ) : (
        <p className="mt-3 text-base text-gray-800">{t('insights.noAccess')}</p>
      )}
    </section>
  )
}
