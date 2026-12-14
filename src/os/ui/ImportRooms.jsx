import { useEffect, useMemo, useRef, useState } from 'react'
import { auth } from '../firebase/client'
import { useSession } from '../state/SessionContext'
import { useRooms } from '../state/useRooms'
import { useRoomTypes } from '../state/useRoomTypes'
import { importRooms } from '../state/importActions'
import { isManagerRole } from '../domain/roles'
import { parseCsv, validateRoomRows } from '../domain/importCsv'
import { formatNaira } from '../domain/money'
import { t } from '../i18n/t'
import { CsvInput } from './importShared'
import { OWNER_DEVICES, countText, gateMessage, primaryBtn, problemText } from './importHelpers'

const TEMPLATE = 'number,floor,type,rate\r\n'

/** Import rooms from a CSV: preview, explicit confirm, owner device only. Rows stay in this component's state. */
export function ImportRooms() {
  const { hotelId, deviceRole, staff, practice } = useSession()
  const staffAllowed = isManagerRole(staff?.role)
  const ownerDevice = OWNER_DEVICES.includes(deviceRole)
  const open = staffAllowed && ownerDevice && !practice
  const { rooms, loading, fromCache } = useRooms(open ? hotelId : null)
  const { types } = useRoomTypes(open ? hotelId : null)

  // The duplicate check is only trusted against a room list the server has confirmed: a room id is
  // its number, so a clash would overwrite an existing room. Stay ready through a brief drop.
  const serverNow = !loading && fromCache === false
  const [confirmedFor, setConfirmedFor] = useState(null)
  useEffect(() => {
    if (serverNow && hotelId) setConfirmedFor(hotelId)
  }, [serverNow, hotelId])
  const ready = serverNow || (hotelId != null && confirmedFor === hotelId)

  const [text, setTextState] = useState('')
  const [checked, setChecked] = useState(null)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState(null)
  const [outcome, setOutcome] = useState(null)
  const busyRef = useRef(false)

  // A preview is only valid for the room list it was checked against. Throw it away when the
  // rooms or the server-confirmed state change, so stale rows are never written.
  const roomKey = rooms.map((r) => String(r.number ?? r.id)).sort().join('|')
  useEffect(() => {
    setChecked(null)
  }, [roomKey, ready])
  const live = useRef({ rooms, types, ready })
  useEffect(() => {
    live.current = { rooms, types, ready }
  })
  const ctx = useMemo(() => ({ staffId: staff?.id, deviceId: auth.currentUser?.uid }), [staff])

  const heading = <h1 id="import-rooms-title" className="text-2xl font-semibold text-gray-900">{t('import.rooms.title')}</h1>
  const refusal = practice
    ? t('import.practiceBlocked')
    : gateMessage({ staffAllowed, ownerDevice, notAllowedKey: 'import.rooms.notAllowed' })
  if (refusal) {
    return (
      <section className="space-y-3 px-4 py-4" aria-labelledby="import-rooms-title">
        {heading}
        <p className="text-sm text-gray-700">{refusal}</p>
      </section>
    )
  }

  function setText(v) {
    setTextState(v)
    setChecked(null) // an edited file must be checked again
  }

  function check() {
    setOutcome(null)
    setNote(null)
    const rows = parseCsv(text)
    setChecked(validateRoomRows(rows, { existingRoomNumbers: rooms.map((r) => r.number ?? r.id), existingTypes: types }))
  }

  async function confirm() {
    if (busyRef.current || !checked?.valid.length || !ready) return
    busyRef.current = true
    setBusy(true)
    try {
      // Check again against the newest room list: a row whose room now exists is skipped, never overwritten.
      const cur = live.current
      if (!cur.ready) return
      const fresh = validateRoomRows(parseCsv(text), {
        existingRoomNumbers: cur.rooms.map((r) => r.number ?? r.id),
        existingTypes: cur.types,
      })
      const skipped = checked.valid.length - fresh.valid.length
      if (fresh.valid.length === 0) {
        setChecked(null)
        setOutcome({ savedRooms: 0, failedRooms: 0, savedTypes: 0, failedTypes: 0, skipped })
        return
      }
      const res = await importRooms(hotelId, fresh.valid, ctx)
      setTextState('')
      setChecked(null)
      setNote(t('sync.savedOnPhone'))
      res.committed.then((r) => {
        setNote(null)
        setOutcome({ ...r, skipped })
      })
    } catch {
      setNote(null)
      setOutcome({ savedRooms: 0, failedRooms: checked.valid.length, savedTypes: 0, failedTypes: 0, skipped: 0 })
    } finally {
      busyRef.current = false
      setBusy(false)
    }
  }

  const problems = checked?.errors.length ?? 0
  return (
    <section className="space-y-4 px-4 py-4" aria-labelledby="import-rooms-title">
      {heading}
      <p className="text-sm text-gray-700">{t('import.rooms.intro')}</p>
      {!ready && <p className="text-sm text-gray-700">{t('import.waitServer')}</p>}
      <CsvInput id="rooms" text={text} setText={setText} onCheck={check} disabled={!ready} template={TEMPLATE} templateName="rooms-template.csv" />

      {checked && (
        <div className="space-y-3 rounded-xl border border-gray-200 p-4">
          <p className="text-base font-medium text-gray-900">{countText('import.rooms.ready', checked.valid.length)}</p>
          {problems > 0 && <p className="text-sm text-gray-900">{countText('import.problems', problems)}</p>}
          {checked.errors.length > 0 && (
            <ul className="list-disc space-y-1 pl-5 text-sm text-gray-900">
              {checked.errors.map((e, i) => <li key={i}>{problemText(e)}</li>)}
            </ul>
          )}
          {checked.valid.length > 0 && (
            <ul className="divide-y divide-gray-100 text-sm text-gray-800">
              {checked.valid.map((r) => (
                <li key={r.number} className="py-1">
                  {t('import.rooms.line', { number: r.number, floor: r.floor, type: r.typeName, rate: formatNaira(r.rateKobo) })}
                </li>
              ))}
            </ul>
          )}
          {checked.valid.length > 0 && (
            <button type="button" className={primaryBtn} disabled={busy || !ready} onClick={confirm}>
              {countText('import.rooms.confirm', checked.valid.length)}
            </button>
          )}
        </div>
      )}

      <p aria-live="polite" className="min-h-[1.25rem] text-sm text-gray-700">{note}</p>
      {outcome && (
        <div className="space-y-2">
          {outcome.savedRooms > 0 && <p className="text-base font-medium text-gray-900">{countText('import.rooms.saved', outcome.savedRooms)}</p>}
          {outcome.skipped > 0 && <p className="text-sm text-gray-900">{countText('import.rooms.skipped', outcome.skipped)}</p>}
          {outcome.failedTypes > 0 && (
            <p role="alert" className="rounded-lg border border-primary-300 bg-primary-50 px-3 py-2 text-sm text-primary-900">
              {countText('import.rooms.typesFailed', outcome.failedTypes)} {t('import.rooms.noneWritten')}
            </p>
          )}
          {outcome.failedRooms > 0 && !outcome.failedTypes && (
            <p role="alert" className="rounded-lg border border-primary-300 bg-primary-50 px-3 py-2 text-sm text-primary-900">
              {countText('import.rooms.failed', outcome.failedRooms)}
            </p>
          )}
        </div>
      )}
    </section>
  )
}
