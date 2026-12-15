import { useMemo, useRef, useState } from 'react'
import { useStayCtx } from '../state/useStayCtx'
import { useRooms } from '../state/useRooms'
import { useDevices } from '../state/useDevices'
import { findConflicts } from '../domain/stay'
import { t } from '../i18n/t'
import { MoveSheet } from './stay/StaySheets'

const btn =
  'min-h-[44px] rounded-lg border border-gray-300 bg-white px-3 text-sm font-medium text-gray-900 hover:bg-gray-50'

export function ConflictInbox() {
  const { ctx, hotelId, bookings } = useStayCtx()
  const { rooms } = useRooms(hotelId)
  const { labels } = useDevices(hotelId)
  const [moving, setMoving] = useState(null)
  const openerRef = useRef(null)
  const conflicts = useMemo(() => findConflicts(bookings), [bookings])
  const roomNumber = (id) => rooms.find((r) => r.id === id)?.number ?? id
  const returnFocus = () => {
    if (openerRef.current?.isConnected) openerRef.current.focus()
  }
  // Looked up again each render, so the sheet follows the live data.
  const target = moving ? bookings.find((b) => b.id === moving) : null

  const side = (b) => (
    <div className="rounded-lg border border-gray-200 p-3">
      <p className="text-base font-semibold text-gray-900">
        {b.ref} · {b.guestName}
      </p>
      <p className="mt-1 text-sm text-gray-800">
        {b.arrival} to {b.departure} · {t(`stay.status.${b.status}`)}
      </p>
      <p className="mt-1 text-sm text-gray-700">{t('conflict.madeOn', { device: labels[b.deviceId] ?? b.deviceId ?? '?' })}</p>
      <button
        type="button"
        aria-label={t('conflict.moveFor', { ref: b.ref })}
        onClick={(e) => {
          openerRef.current = e.currentTarget
          setMoving(b.id)
        }}
        className={`mt-2 ${btn}`}
      >
        {t('conflict.move')}
      </button>
    </div>
  )

  return (
    <section className="px-4 py-4" aria-labelledby="conflicts-title">
      <h1 id="conflicts-title" className="text-2xl font-semibold text-gray-900">
        {t('conflict.title')}
      </h1>
      <p className="mt-1 text-sm text-gray-700">{t('conflict.hint')}</p>
      {conflicts.length === 0 && <p className="mt-4 text-sm text-gray-900">{t('conflict.none')}</p>}
      <ul className="mt-4 grid gap-3">
        {conflicts.map((c) => (
          <li key={`${c.a.id}|${c.b.id}`} className="rounded-xl border-2 border-gray-800 bg-white p-3">
            <h2 className="text-lg font-semibold text-gray-900">
              {t('conflict.room', { number: roomNumber(c.roomId) })} · {t('board.doubleBooked')}
            </h2>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {side(c.a)}
              {side(c.b)}
            </div>
          </li>
        ))}
      </ul>
      {target && (
        <MoveSheet
          ctx={ctx}
          booking={target}
          rooms={rooms}
          bookings={bookings}
          onSaved={() => setMoving(null)}
          onClose={() => setMoving(null)}
          returnFocus={returnFocus}
        />
      )}
    </section>
  )
}
