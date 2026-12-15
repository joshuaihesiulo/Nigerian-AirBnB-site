import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { auth } from '../firebase/client'
import { useSession } from '../state/SessionContext'
import { useShifts } from '../state/useShifts'
import { useLedger } from '../state/useLedger'
import { useNow } from '../state/useNow'
import { openShift, closeShift } from '../state/shiftActions'
import { shiftTotals, expectedCashKobo } from '../domain/summary'
import { addDays, lagosToday, lagosDayStartMs } from '../domain/dates'
import { formatNaira, parseNairaInput } from '../domain/money'
import { t } from '../i18n/t'

const field =
  'min-h-[44px] w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-base focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-200'
const primary =
  'min-h-[44px] rounded-lg bg-gray-900 px-4 text-base font-medium text-white hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-50'
const METHODS = ['cash', 'transfer', 'pos', 'other']

const clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', hour: '2-digit', minute: '2-digit' })
const dayFmt = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', day: 'numeric', month: 'short', year: 'numeric' })

function differenceText(counted, expected) {
  const diff = counted - expected
  if (diff === 0) return t('shift.matches')
  return diff < 0 ? t('shift.short', { amount: formatNaira(-diff) }) : t('shift.over', { amount: formatNaira(diff) })
}

function OpenForm({ ctx }) {
  const [amount, setAmount] = useState('')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  async function submit(e) {
    e.preventDefault()
    if (busy) return
    const parsed = parseNairaInput(amount)
    if (!parsed.ok) return setError(t('shift.err.badAmount'))
    setError(null)
    setBusy(true)
    try {
      const { committed } = await openShift(ctx, { openingCashKobo: parsed.kobo })
      committed.catch(() => {})
    } catch (err) {
      setBusy(false)
      setError(t(`shift.err.${err.code}`) === `shift.err.${err.code}` ? t('shift.err.generic') : t(`shift.err.${err.code}`))
    }
  }

  return (
    <form onSubmit={submit} className="mt-4 space-y-3" noValidate>
      <p className="text-base text-gray-800">{t('shift.noOpen')}</p>
      <label className="block">
        <span className="mb-1 block text-sm font-medium text-gray-800">{t('shift.openingCash')}</span>
        <input className={field} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
      </label>
      {error && <p role="alert" className="text-sm font-medium text-red-700">{error}</p>}
      <button type="submit" disabled={busy} className={primary}>{t('shift.open')}</button>
    </form>
  )
}

function CloseForm({ ctx, shift, entries, totals, expected, ledgerReady, ledgerError }) {
  const [counted, setCounted] = useState('')
  const [pin, setPin] = useState('')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const parsed = parseNairaInput(counted)

  async function submit(e) {
    e.preventDefault()
    // Expected cash is written once and never corrected: never close on a ledger not yet read.
    if (busy || !ledgerReady) return
    if (!parsed.ok) return setError(t('shift.err.badAmount'))
    setError(null)
    setBusy(true)
    try {
      const { committed } = await closeShift(ctx, shift, { countedCashKobo: parsed.kobo, entries, pin })
      committed.catch(() => {})
    } catch (err) {
      setBusy(false)
      const key = `shift.err.${err.code}`
      setError(t(key) === key ? t('shift.err.generic') : t(key))
    }
  }

  return (
    <form onSubmit={submit} className="mt-4 space-y-3" noValidate>
      <label className="block">
        <span className="mb-1 block text-sm font-medium text-gray-800">{t('shift.counted')}</span>
        <input className={field} inputMode="decimal" value={counted} onChange={(e) => setCounted(e.target.value)} />
      </label>
      <p className="text-base font-semibold text-gray-900" aria-live="polite">
        {parsed.ok ? differenceText(parsed.kobo, expected) : ''}
      </p>
      <label className="block">
        <span className="mb-1 block text-sm font-medium text-gray-800">{t('shift.pin')}</span>
        <input
          className={field}
          type="password"
          inputMode="numeric"
          autoComplete="off"
          value={pin}
          onChange={(e) => setPin(e.target.value)}
        />
      </label>
      {error && <p role="alert" className="text-sm font-medium text-red-700">{error}</p>}
      {!ledgerReady && (
        <p className="text-sm font-medium text-gray-900">{ledgerError ? t('shift.ledgerError') : t('shift.ledgerLoading')}</p>
      )}
      <button type="submit" disabled={busy || !ledgerReady} className={primary}>{t('shift.close')}</button>
      <p className="text-xs text-gray-700">{t('shift.unverifiedNote', { count: totals.unverifiedIds.length })}</p>
    </form>
  )
}

export function ShiftPage() {
  const { hotelId, staff } = useSession()
  const deviceId = auth.currentUser?.uid
  const now = useNow()
  const { openShift: open, recent, loading: shiftsLoading, error: shiftsError } = useShifts(hotelId, deviceId)
  // A payment from an earlier shift may be reversed now, so look back 30 days (stable per day).
  const sinceMs = useMemo(() => (open ? lagosDayStartMs(addDays(lagosToday(new Date(now)), -30)) : null), [open, now])
  const { entries, loading: ledgerLoading, error: ledgerError } = useLedger(hotelId, { sinceMs })
  const ledgerReady = !ledgerLoading && !ledgerError
  const ctx = useMemo(() => ({ hotelId, staffId: staff?.id, role: staff?.role, deviceId }), [hotelId, staff, deviceId])

  const totals = useMemo(
    () => (open ? shiftTotals(entries, { deviceId: open.deviceId, fromMs: open.openedAt, toMs: now + 1 }) : null),
    [open, entries, now],
  )
  const expected = open ? expectedCashKobo(open.openingCashKobo, totals) : 0
  const unverified = totals ? entries.filter((e) => totals.unverifiedIds.includes(e.id)) : []

  return (
    <section className="px-4 py-4" aria-labelledby="shift-title">
      <h1 id="shift-title" className="text-2xl font-semibold text-gray-900">{t('shift.title')}</h1>

      {/* Never offer Open before this device's shifts are known: that could open a second shift. */}
      {!open && shiftsLoading ? (
        <p className="mt-4 text-base text-gray-800">{t('shift.loading')}</p>
      ) : !open && shiftsError ? (
        <p role="alert" className="mt-4 text-sm font-medium text-red-700">{t('shift.loadError')}</p>
      ) : !open ? (
        <OpenForm ctx={ctx} />
      ) : (
        <div className="mt-4 space-y-4">
          <p className="text-base text-gray-800">
            {t('shift.openedAt', { time: clock.format(open.openedAt), float: formatNaira(open.openingCashKobo) })}
          </p>
          <p className="text-xl font-semibold text-gray-900">{t('shift.expected', { amount: formatNaira(expected) })}</p>
          <ul className="space-y-1 text-base text-gray-900">
            {METHODS.map((m) => (
              <li key={m}>{t('shift.methodRow', { method: t(`hnow.method.${m}`), amount: formatNaira(totals.byMethod[m].receivedKobo) })}</li>
            ))}
          </ul>
          {totals.cashReversedKobo > 0 && (
            <p className="text-sm text-gray-800">{t('shift.reversedCash', { amount: formatNaira(totals.cashReversedKobo) })}</p>
          )}
          {unverified.length > 0 && (
            <div>
              <h2 className="text-lg font-semibold text-gray-900">{t('shift.unverified')}</h2>
              <ul className="mt-1 space-y-1 text-base">
                {unverified.map((e) => (
                  <li key={e.id}>
                    <Link to={`../stay/${e.bookingId}`} className="font-medium text-gray-900 underline underline-offset-2">
                      {t('shift.unverifiedRow', { method: t(`hnow.method.${e.method}`), amount: formatNaira(e.amountKobo) })}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <CloseForm
            key={open.id}
            ctx={ctx}
            shift={open}
            entries={entries}
            totals={totals}
            expected={expected}
            ledgerReady={ledgerReady}
            ledgerError={!!ledgerError}
          />
        </div>
      )}

      <h2 className="mt-8 text-lg font-semibold text-gray-900">{t('shift.history')}</h2>
      {recent.length === 0 ? (
        <p className="mt-1 text-sm text-gray-800">{t('shift.noHistory')}</p>
      ) : (
        <ul className="mt-2 divide-y divide-gray-200 rounded-lg border border-gray-200">
          {recent.map((s) => (
            <li key={s.id} className="px-4 py-3 text-sm text-gray-900">
              {t('shift.historyRow', {
                date: dayFmt.format(s.closedAt),
                from: clock.format(s.openedAt),
                to: clock.format(s.closedAt),
                diff: differenceText(s.countedCashKobo, s.expectedCashKobo),
              })}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
