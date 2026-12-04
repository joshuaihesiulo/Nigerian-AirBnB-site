import { useMemo, useState } from 'react'
import { auth } from '../firebase/client'
import { useSession } from '../state/SessionContext'
import { useRooms } from '../state/useRooms'
import { useRoomTypes } from '../state/useRoomTypes'
import { useHotel } from '../state/useHotel'
import { useDevices } from '../state/useDevices'
import { useBookings } from '../state/useBookings'
import { useLedger } from '../state/useLedger'
import { useNow } from '../state/useNow'
import { useChecklist } from '../state/useChecklist'
import { setChecklistItem, savePaperCheck } from '../state/checklistActions'
import { CHECKLIST_ITEMS, checklistStatus, paperCheckResult } from '../domain/checklist'
import { dailyMoney } from '../domain/summary'
import { lagosToday, lagosDayStartMs, lagosDayEndMs } from '../domain/dates'
import { formatNaira, parseNairaInput } from '../domain/money'
import { t } from '../i18n/t'

const field =
  'min-h-[44px] w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-base focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-200'
const primary =
  'min-h-[44px] rounded-lg bg-gray-900 px-4 text-base font-medium text-white hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-50'
const secondary =
  'min-h-[44px] rounded-lg border border-gray-400 bg-white px-4 text-sm font-medium text-gray-900 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50'

function errText(prefix, err) {
  const key = `${prefix}.${err?.code}`
  return t(key) === key ? t(`${prefix}.generic`) : t(key)
}

function differenceLines({ guestDiff, cashDiffKobo, matches }) {
  if (matches) return [t('paper.matches')]
  const lines = []
  if (guestDiff !== 0) lines.push(t(guestDiff > 0 ? 'paper.guestsMore' : 'paper.guestsLess', { n: Math.abs(guestDiff) }))
  if (cashDiffKobo !== 0) lines.push(t(cashDiffKobo < 0 ? 'paper.cashShort' : 'paper.cashOver', { amount: formatNaira(Math.abs(cashDiffKobo)) }))
  return lines
}

function PaperCheck({ ctx, day, system, saved }) {
  const [guests, setGuests] = useState('')
  const [cash, setCash] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  const paperGuests = /^\d+$/.test(guests.trim()) ? Number(guests.trim()) : null
  const parsedCash = parseNairaInput(cash)
  const result = paperGuests !== null && parsedCash.ok
    ? paperCheckResult({ paperGuests, paperCashKobo: parsedCash.kobo, systemGuests: system.guests, systemCashKobo: system.cashKobo })
    : null

  async function submit(e) {
    e.preventDefault()
    if (busy) return
    if (paperGuests === null || !parsedCash.ok) return setError(t('paper.err.badAmount'))
    setError(null)
    setBusy(true)
    try {
      const { committed } = await savePaperCheck(ctx, {
        day, paperGuests, paperCashKobo: parsedCash.kobo, systemGuests: system.guests, systemCashKobo: system.cashKobo, note,
      })
      committed.catch(() => {})
      setBusy(false)
    } catch (err) {
      setBusy(false)
      setError(errText('paper.err', err))
    }
  }

  return (
    <form onSubmit={submit} className="mt-3 space-y-3" noValidate>
      <p className="text-sm text-gray-800">{t('paper.intro', { day })}</p>
      <p className="text-base font-medium text-gray-900">
        {t('paper.system', { guests: system.guests, cash: formatNaira(system.cashKobo) })}
      </p>
      <label className="block">
        <span className="mb-1 block text-sm font-medium text-gray-800">{t('paper.guests')}</span>
        <input className={field} inputMode="numeric" value={guests} onChange={(e) => setGuests(e.target.value)} />
      </label>
      <label className="block">
        <span className="mb-1 block text-sm font-medium text-gray-800">{t('paper.cash')}</span>
        <input className={field} inputMode="decimal" value={cash} onChange={(e) => setCash(e.target.value)} />
      </label>
      <div aria-live="polite" className="text-base font-semibold text-gray-900">
        {result && differenceLines(result).map((line) => <p key={line}>{line}</p>)}
      </div>
      <label className="block">
        <span className="mb-1 block text-sm font-medium text-gray-800">{t('paper.note')}</span>
        <input className={field} value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
      </label>
      {error && <p role="alert" className="text-sm font-medium text-red-700">{error}</p>}
      <button type="submit" disabled={busy} className={primary}>{t('paper.save')}</button>
      {saved && <p className="text-sm text-gray-800">{t('paper.saved', { day })}</p>}
    </form>
  )
}

/** Pilot readiness for the founders, plus the daily paper-versus-system check. Owner and founder devices only. */
export function FounderChecklist() {
  const { hotelId, deviceRole, staff } = useSession()
  const allowed = deviceRole === 'owner' || deviceRole === 'founder'
  const now = useNow()
  const day = lagosToday(new Date(now))
  const dayStart = useMemo(() => lagosDayStartMs(day), [day])
  const dayEnd = useMemo(() => lagosDayEndMs(day), [day])
  const gate = allowed ? hotelId : null
  const { rooms } = useRooms(gate)
  const { types } = useRoomTypes(gate)
  const { hotel } = useHotel(gate)
  const { devices } = useDevices(gate)
  const { bookings } = useBookings(gate)
  const { entries } = useLedger(gate, { sinceMs: dayStart })
  const { manual, paperChecks, staffCount } = useChecklist(gate)
  const [error, setError] = useState(null)
  const [busyKey, setBusyKey] = useState(null)
  const ctx = useMemo(() => ({ hotelId, staffId: staff?.id, role: staff?.role, deviceId: auth.currentUser?.uid }), [hotelId, staff])

  const status = useMemo(
    () => checklistStatus({
      rooms, roomTypes: types, settingsSaved: Boolean(hotel?.settings), staffCount,
      deviceCount: devices.length, bookingCount: bookings.length, manual,
    }),
    [rooms, types, hotel, staffCount, devices, bookings, manual],
  )
  const system = useMemo(() => {
    const money = dailyMoney(entries, { fromMs: dayStart, toMs: dayEnd })
    return {
      guests: bookings.filter((b) => b.arrival === day && b.status !== 'cancelled' && b.status !== 'no_show').length,
      cashKobo: money.byMethod.cash.verifiedKobo + money.byMethod.cash.reportedKobo,
    }
  }, [entries, bookings, day, dayStart, dayEnd])

  if (!allowed) {
    return (
      <section className="px-4 py-4" aria-labelledby="checklist-title">
        <h1 id="checklist-title" className="text-2xl font-semibold text-gray-900">{t('checklist.title')}</h1>
        <p className="mt-3 text-base text-gray-800">{t('checklist.restricted')}</p>
      </section>
    )
  }

  async function toggle(key, done) {
    if (busyKey) return
    setError(null)
    setBusyKey(key)
    try {
      const { committed } = await setChecklistItem(ctx, key, done)
      committed.catch(() => {})
    } catch (err) {
      setError(errText('checklist.err', err))
    }
    setBusyKey(null)
  }

  return (
    <section className="space-y-6 px-4 py-4" aria-labelledby="checklist-title">
      <h1 id="checklist-title" className="text-2xl font-semibold text-gray-900">{t('checklist.title')}</h1>
      {error && <p role="alert" className="text-sm font-medium text-red-700">{error}</p>}
      <ul className="divide-y divide-gray-200 rounded-lg border border-gray-200">
        {CHECKLIST_ITEMS.map((item) => {
          const s = status.find((x) => x.key === item.key)
          const label = t(item.labelKey)
          return (
            <li key={item.key} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
              <div>
                <p className="text-base text-gray-900">{label}</p>
                <p className="text-sm font-medium text-gray-800">
                  {s.done ? t('checklist.done') : t('checklist.notDone')}
                  {item.auto ? `. ${t('checklist.auto')}` : ''}
                </p>
              </div>
              {!item.auto && (
                <button
                  type="button"
                  className={secondary}
                  disabled={busyKey === item.key}
                  aria-label={t(s.done ? 'checklist.markNotDone' : 'checklist.markDone', { item: label })}
                  onClick={() => toggle(item.key, !s.done)}
                >
                  {t(s.done ? 'checklist.markNotDone' : 'checklist.markDone', { item: label })}
                </button>
              )}
            </li>
          )
        })}
      </ul>

      <div>
        <h2 className="text-lg font-semibold text-gray-900">{t('paper.title')}</h2>
        <PaperCheck
          key={day}
          ctx={ctx}
          day={day}
          system={{ guests: system.guests, cashKobo: system.cashKobo }}
          saved={Boolean(paperChecks[day])}
        />
      </div>
    </section>
  )
}
