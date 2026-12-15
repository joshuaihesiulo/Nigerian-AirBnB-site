import { useMemo, useState } from 'react'
import { useSession } from '../state/SessionContext'
import { useAudit } from '../state/useAudit'
import { useBookings } from '../state/useBookings'
import { useRooms } from '../state/useRooms'
import { filterAudit } from '../domain/audit'
import { isManagerRole } from '../domain/roles'
import { formatNaira } from '../domain/money'
import { t } from '../i18n/t'

const field =
  'min-h-[44px] w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-base focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-200'
const clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', hour: '2-digit', minute: '2-digit' })
// A filter value that matches nothing (an unknown booking ref or room number).
const NONE = '__none__'

function label(prefix, value) {
  const key = `${prefix}${value}`
  const text = t(key)
  return text === key ? String(value) : text
}

export function AuditPage() {
  const { hotelId, staff } = useSession()
  const { entries } = useAudit(hotelId, { sinceMs: 0 })
  const { bookings } = useBookings(hotelId)
  const { rooms } = useRooms(hotelId)
  const [bookingText, setBookingText] = useState('')
  const [roomText, setRoomText] = useState('')
  const [day, setDay] = useState('')
  const manager = isManagerRole(staff?.role)

  const refById = useMemo(() => new Map(bookings.map((b) => [b.id, b.ref ?? b.id])), [bookings])
  const numberById = useMemo(() => new Map(rooms.map((r) => [r.id, r.number ?? r.id])), [rooms])

  const rows = useMemo(() => {
    const ref = bookingText.trim().toLowerCase()
    const num = roomText.trim().toLowerCase()
    const bookingId = ref ? (bookings.find((b) => String(b.ref ?? b.id).toLowerCase() === ref)?.id ?? NONE) : undefined
    const roomId = num ? (rooms.find((r) => String(r.number ?? r.id).toLowerCase() === num)?.id ?? NONE) : undefined
    return filterAudit(entries, {
      bookingId,
      roomId,
      day: day || undefined,
      staffId: manager ? undefined : (staff?.id ?? NONE),
    })
  }, [entries, bookings, rooms, bookingText, roomText, day, manager, staff])

  function rowText(e) {
    const parts = [clock.format(e.clientAt), label('audit.action.', e.action)]
    if (e.bookingId) parts.push(refById.get(e.bookingId) ?? e.bookingId)
    else if (e.roomId) parts.push(t('audit.roomLabel', { number: numberById.get(e.roomId) ?? e.roomId }))
    const s = e.summary
    if (s && Number.isInteger(s.amountKobo)) {
      parts.push(`${formatNaira(s.amountKobo)}${s.method ? ' ' + label('audit.method.', s.method) : ''}`)
    }
    // Who approved an override is self-asserted (the PIN is checked on the device), so show it.
    const approver = s && (s.approvedBy ?? s.overriddenBy)
    if (approver) parts.push(t('audit.approvedBy', { staff: approver }))
    if (s && typeof s.changed === 'string' && s.changed) parts.push(t('audit.changed', { fields: s.changed }))
    return parts.join(' · ')
  }

  return (
    <section className="px-4 py-4" aria-labelledby="audit-title">
      <h1 id="audit-title" className="text-2xl font-semibold text-gray-900">{t('audit.title')}</h1>
      {!manager && <p className="mt-1 text-sm text-gray-800">{t('audit.ownOnly')}</p>}
      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-gray-800">{t('audit.filterBooking')}</span>
          <input className={field} value={bookingText} onChange={(e) => setBookingText(e.target.value)} />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-gray-800">{t('audit.filterRoom')}</span>
          <input className={field} value={roomText} onChange={(e) => setRoomText(e.target.value)} />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-gray-800">{t('audit.filterDate')}</span>
          <input className={field} type="date" value={day} onChange={(e) => setDay(e.target.value)} />
        </label>
      </div>
      {rows.length === 0 ? (
        <p className="mt-4 text-base text-gray-800">{t('audit.empty')}</p>
      ) : (
        <ul className="mt-4 divide-y divide-gray-200 rounded-lg border border-gray-200">
          {rows.map((e) => (
            <li key={e.id} className="px-4 py-3 text-sm text-gray-900">{rowText(e)}</li>
          ))}
        </ul>
      )}
    </section>
  )
}
