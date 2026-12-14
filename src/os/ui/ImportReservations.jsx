import { useMemo, useRef, useState } from 'react'
import { auth } from '../firebase/client'
import { useSession } from '../state/SessionContext'
import { useRooms } from '../state/useRooms'
import { useRoomTypes } from '../state/useRoomTypes'
import { useBookings } from '../state/useBookings'
import { importReservations } from '../state/importActions'
import { isManagerRole } from '../domain/roles'
import { lagosToday } from '../domain/dates'
import { parseCsv, validateReservationRows } from '../domain/importCsv'
import { t } from '../i18n/t'
import { CsvInput } from './importShared'
import { OWNER_DEVICES, countText, gateMessage, primaryBtn, problemText } from './importHelpers'

const TEMPLATE = 'guest_name,phone,room,arrival,departure\r\n'

function conflictText(c) {
  const message = c.with === 'row'
    ? t('import.conflict.row', { room: c.roomId, other: c.otherLine })
    : t('import.conflict.existing', { room: c.roomId, ref: c.otherRef })
  return t('import.row', { line: c.line, message })
}

function failText(f) {
  const key = `import.fail.${f.code}`
  const message = t(key) !== key ? t(key) : t('import.fail.unknown')
  return t('import.row', { line: f.line, message })
}

/** Import future reservations from a CSV: preview, explicit confirm, owner device only. No money is imported. */
export function ImportReservations() {
  const { hotelId, deviceRole, staff, practice } = useSession()
  const staffAllowed = isManagerRole(staff?.role)
  const ownerDevice = OWNER_DEVICES.includes(deviceRole)
  const open = staffAllowed && ownerDevice && !practice
  const { rooms, loading: roomsLoading } = useRooms(open ? hotelId : null)
  const { types, loading: typesLoading } = useRoomTypes(open ? hotelId : null)
  const { bookings, loading: bookingsLoading } = useBookings(open ? hotelId : null)
  const ready = !roomsLoading && !typesLoading && !bookingsLoading

  const [text, setTextState] = useState('')
  const [checked, setChecked] = useState(null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState(null)
  const [outcome, setOutcome] = useState(null)
  const busyRef = useRef(false)
  const ctx = useMemo(() => ({ staffId: staff?.id, deviceId: auth.currentUser?.uid }), [staff])

  const heading = <h1 id="import-res-title" className="text-2xl font-semibold text-gray-900">{t('import.res.title')}</h1>
  const refusal = practice
    ? t('import.practiceBlocked')
    : gateMessage({ staffAllowed, ownerDevice, notAllowedKey: 'import.res.notAllowed' })
  if (refusal) {
    return (
      <section className="space-y-3 px-4 py-4" aria-labelledby="import-res-title">
        {heading}
        <p className="text-sm text-gray-700">{refusal}</p>
      </section>
    )
  }

  function setText(v) {
    setTextState(v)
    setChecked(null)
  }

  function check() {
    if (!ready) return
    setOutcome(null)
    setNote(null)
    setChecked(
      validateReservationRows(parseCsv(text), {
        rooms, roomTypes: types, existingBookings: bookings, today: lagosToday(),
      }),
    )
  }

  async function confirm() {
    if (busyRef.current || !checked?.valid.length) return
    busyRef.current = true
    setBusy(true)
    try {
      const res = await importReservations(hotelId, checked.valid, ctx)
      setTextState('')
      setChecked(null)
      setNote(t('sync.savedOnPhone'))
      setOutcome({ failedRows: res.failed, saved: null, notSaved: 0 })
      res.committed.then((r) => {
        setNote(null)
        setOutcome({ failedRows: res.failed, saved: r.saved, notSaved: r.failed })
      })
    } catch {
      setNote(null)
      setOutcome({ failedRows: checked.valid.map((r) => ({ line: r.line, code: 'unknown' })), saved: 0, notSaved: 0 })
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  const problems = checked?.errors.length ?? 0
  const conflicts = checked?.conflicts.length ?? 0
  return (
    <section className="space-y-4 px-4 py-4" aria-labelledby="import-res-title">
      {heading}
      <p className="text-sm text-gray-700">{t('import.res.intro')}</p>
      {!ready && <p className="text-sm text-gray-700">{t('import.loading')}</p>}
      <CsvInput
        id="res" text={text} setText={setText} onCheck={check} disabled={!ready}
        template={TEMPLATE} templateName="reservations-template.csv"
      />

      {checked && (
        <div className="space-y-3 rounded-xl border border-gray-200 p-4">
          <p className="text-base font-medium text-gray-900">{countText('import.res.ready', checked.valid.length)}</p>
          {conflicts > 0 && <p className="text-sm text-gray-900">{countText('import.conflicts', conflicts)}</p>}
          {problems > 0 && <p className="text-sm text-gray-900">{countText('import.problems', problems)}</p>}
          {(checked.conflicts.length > 0 || checked.errors.length > 0) && (
            <ul className="list-disc space-y-1 pl-5 text-sm text-gray-900">
              {checked.conflicts.map((c) => <li key={`c${c.line}`}>{conflictText(c)}</li>)}
              {checked.errors.map((e, i) => <li key={`e${i}`}>{problemText(e)}</li>)}
            </ul>
          )}
          {checked.valid.length > 0 && (
            <ul className="divide-y divide-gray-100 text-sm text-gray-800">
              {checked.valid.map((r) => (
                <li key={r.line} className="py-1">
                  {t('import.res.line', { name: r.guest.name, room: r.roomId, arrival: r.arrival, departure: r.departure })}
                </li>
              ))}
            </ul>
          )}
          {checked.valid.length > 0 && (
            <button type="button" className={primaryBtn} disabled={busy} onClick={confirm}>
              {countText('import.res.confirm', checked.valid.length)}
            </button>
          )}
        </div>
      )}

      <p aria-live="polite" className="min-h-[1.25rem] text-sm text-gray-700">{note}</p>
      {outcome && (
        <div className="space-y-2">
          {outcome.saved > 0 && <p className="text-base font-medium text-gray-900">{countText('import.res.saved', outcome.saved)}</p>}
          {(outcome.failedRows.length > 0 || outcome.notSaved > 0) && (
            <div role="alert" className="space-y-1 rounded-lg border border-primary-300 bg-primary-50 px-3 py-2 text-sm text-primary-900">
              {outcome.notSaved > 0 && <p>{countText('import.res.failed', outcome.notSaved)}</p>}
              {outcome.failedRows.length > 0 && (
                <ul className="list-disc pl-5">
                  {outcome.failedRows.map((f) => <li key={f.line}>{failText(f)}</li>)}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  )
}
