import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useSession } from '../state/SessionContext'
import { useRooms } from '../state/useRooms'
import { useBookings } from '../state/useBookings'
import { useLedger } from '../state/useLedger'
import { useHotel } from '../state/useHotel'
import { findConflicts } from '../domain/stay'
import { lagosToday } from '../domain/dates'
import { setRoomStatus } from '../state/roomActions'
import { allowedTargets, isManagerRole } from '../domain/roles'
import { isAvailable } from '../domain/roomStatus'
import { t } from '../i18n/t'
import { ModalSheet } from './ModalSheet'
import { WalkInSheet } from './stay/WalkInSheet'

const statusText = (s) => t(`room.status.${s}`)

// Colour supports the text label; it never carries the meaning alone.
// Only existing gray-* and primary-* tokens.
const TILE = {
  vacant_clean: 'border-gray-300 bg-white text-gray-900',
  inspected: 'border-gray-500 bg-white text-gray-900',
  occupied: 'border-gray-800 bg-gray-800 text-white',
  dirty: 'border-primary-300 bg-primary-50 text-primary-900',
  cleaning: 'border-dashed border-primary-400 bg-white text-primary-900',
  out_of_order: 'border-gray-400 bg-gray-200 text-gray-800',
}

const ERROR_CODES = ['badTransition', 'notAllowed', 'noRoom']

// Only a clean (or inspected) room can be sold: "vacant is not available" (HK-01).
const canCheckIn = (status) => isAvailable(status)

function StatusSheet({ room, role, onChoose, onCheckIn, onClose, returnFocus }) {
  const options = allowedTargets(role, room.status)
  return (
    <ModalSheet labelledBy="room-sheet-title" onClose={onClose} returnFocus={returnFocus}>
      <h2 id="room-sheet-title" className="text-xl font-semibold text-gray-900">
        {t('board.roomTitle', { number: room.number })}
      </h2>
      <p className="mt-1 text-sm text-gray-700">{t('board.current', { status: statusText(room.status) })}</p>
      {canCheckIn(room.status) && (
        <button
          type="button"
          onClick={onCheckIn}
          className="mt-4 min-h-[48px] w-full rounded-lg bg-primary-500 px-4 text-base font-semibold text-white hover:bg-primary-600"
        >
          {t('board.checkIn')}
        </button>
      )}
      {options.length === 0 ? (
        <p className="mt-4 text-sm text-gray-700">{t('board.noChanges')}</p>
      ) : (
        <>
          <p className="mt-4 text-sm font-medium text-gray-800">{t('board.changeTo')}</p>
          <div className="mt-2 grid gap-2">
            {options.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => onChoose(s)}
                className="min-h-[48px] w-full rounded-lg border border-gray-300 bg-white px-4 text-left text-base font-medium text-gray-900 hover:bg-gray-50"
              >
                {statusText(s)}
              </button>
            ))}
          </div>
        </>
      )}
      <button
        type="button"
        onClick={onClose}
        className="mt-4 min-h-[44px] w-full rounded-lg text-sm font-medium text-gray-700 underline"
      >
        {t('board.cancel')}
      </button>
    </ModalSheet>
  )
}

export function RoomBoard() {
  const { hotelId, staff } = useSession()
  const { rooms, loading } = useRooms(hotelId)
  const [openId, setOpenId] = useState(null)
  const [walkInId, setWalkInId] = useState(null)
  const [notice, setNotice] = useState(null)
  const [error, setError] = useState(null)
  const latestCheckIn = useRef(0)
  const role = staff?.role
  const navigate = useNavigate()
  const { bookings } = useBookings(hotelId)
  const { entries: unverified } = useLedger(hotelId, { unverified: true })
  const { settings } = useHotel(hotelId)

  // Per room: the guest line, the payment gate and the double-booking flag, all as text.
  const badges = useMemo(() => {
    const today = lagosToday()
    const doubleBooked = new Set(findConflicts(bookings).map((c) => c.roomId))
    const reportedBy = new Set(unverified.filter((p) => p.amountKobo > 0).map((p) => p.bookingId))
    const out = new Map()
    for (const b of bookings) {
      let entry = out.get(b.roomId)
      if (!entry) {
        entry = { lines: [], stayId: null }
        out.set(b.roomId, entry)
      }
      if (b.status === 'in_house') {
        entry.stayId = b.id
        entry.lines.push(t('board.leaves', { guest: b.guestName, date: b.departure }))
        if (settings.roomReadyAfterVerified && reportedBy.has(b.id)) entry.lines.push(t('board.awaitingPayment'))
      } else if (b.status === 'reserved' && b.arrival === today) {
        entry.lines.push(t('board.arrivingToday', { guest: b.guestName }))
      }
    }
    for (const id of doubleBooked) {
      const entry = out.get(id) ?? { lines: [], stayId: null }
      entry.lines.push(t('board.doubleBooked'))
      out.set(id, entry)
    }
    return out
  }, [bookings, unverified, settings.roomReadyAfterVerified])
  const open = rooms.find((r) => r.id === openId) ?? null
  const walkInRoom = rooms.find((r) => r.id === walkInId) ?? null
  const openerRef = useRef(null)
  const headingRef = useRef(null)

  const returnFocus = useCallback(() => {
    const tile = openerRef.current
    if (tile && tile.isConnected) tile.focus()
    else headingRef.current?.focus()
  }, [])

  // The open room vanished from the list (deleted on another device): close the
  // sheet and say so, rather than leaving a sheet for a room that is gone.
  useEffect(() => {
    if (openId !== null && !open) {
      setOpenId(null)
      setError(t('board.roomGone'))
    }
  }, [openId, open])

  useEffect(() => {
    if (walkInId !== null && !walkInRoom) {
      setWalkInId(null)
      setError(t('board.roomGone'))
    }
  }, [walkInId, walkInRoom])

  const closeWalkIn = useCallback(() => setWalkInId(null), [])

  function startCheckIn() {
    setWalkInId(openId)
    setOpenId(null)
  }

  // The sheet has already closed (the batch is queued). Say "Saved on this phone" now and
  // "saved" only when the server acknowledges; a later rejection is shown as an alert.
  // The notice also offers "Record payment now": the stay page opens with the payment form.
  function checkedIn(number, { id: bookingId, committed }) {
    const id = ++latestCheckIn.current
    setWalkInId(null)
    setError(null)
    setNotice({ text: t('walkin.queued', { number }), bookingId })
    Promise.resolve(committed).then(
      () => {
        if (id === latestCheckIn.current) setNotice({ text: t('walkin.saved', { number }), bookingId })
      },
      () => {
        setNotice(null)
        setError(t('walkin.saveFailed', { number }))
      },
    )
  }

  function choose(next) {
    const room = open
    setOpenId(null)
    setError(null)
    // Do not await: offline the promise waits for the server; the sync bar shows the queue.
    setRoomStatus(hotelId, room.id, next, staff.id, { from: room.status, role }).catch((e) => {
      const key = ERROR_CODES.includes(e?.code) ? `board.error.${e.code}` : 'board.error.generic'
      setError(t(key))
    })
  }

  return (
    <section className="px-4 py-4" aria-labelledby="board-title">
      <h1 id="board-title" ref={headingRef} tabIndex={-1} className="text-2xl font-semibold text-gray-900">
        {t('board.title')}
      </h1>

      {error && (
        <div role="alert" className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-primary-300 bg-primary-50 px-3 py-2 text-sm text-primary-900">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="min-h-[44px] px-2 font-medium underline">
            {t('board.dismiss')}
          </button>
        </div>
      )}

      {notice && (
        <div
          role="status"
          className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-gray-300 bg-gray-50 px-3 py-2 text-sm text-gray-900"
        >
          <span>{notice.text}</span>
          {notice.bookingId && (
            <Link
              to={`../stay/${notice.bookingId}?pay=1`}
              relative="path"
              className="inline-flex min-h-[44px] items-center rounded-lg border border-gray-300 bg-white px-3 font-medium text-gray-900 hover:bg-gray-100"
            >
              {t('walkin.recordPayment')}
            </Link>
          )}
        </div>
      )}

      {loading && <p className="mt-4 text-sm text-gray-700">{t('board.loading')}</p>}

      {!loading && rooms.length === 0 && (
        <p className="mt-4 text-sm text-gray-700">
          {t('board.empty')}{' '}
          {isManagerRole(role) && (
            <Link to="../setup" relative="path" className="font-medium text-gray-900 underline">
              {t('board.emptySetup')}
            </Link>
          )}
        </p>
      )}

      <ul className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
        {rooms.map((room) => {
          const badge = badges.get(room.id)
          const lines = badge?.lines ?? []
          const base = t('board.roomLabel', { number: room.number, status: statusText(room.status) })
          return (
            <li key={room.id}>
              <button
                type="button"
                aria-label={lines.length ? `${base}. ${lines.join('. ')}` : base}
                onClick={(e) => {
                  if (room.status === 'occupied' && badge?.stayId) {
                    navigate(`../stay/${badge.stayId}`, { relative: 'path' })
                    return
                  }
                  openerRef.current = e.currentTarget
                  setOpenId(room.id)
                }}
                data-status={room.status}
                className={`flex min-h-[88px] w-full flex-col items-start justify-between rounded-xl border-2 p-3 text-left ${TILE[room.status] ?? TILE.vacant_clean}`}
              >
                <span className="text-2xl font-semibold leading-none">{room.number}</span>
                <span className="text-sm font-medium">{statusText(room.status)}</span>
                {lines.map((line) => (
                  <span key={line} className="mt-1 text-xs font-semibold">
                    {line}
                  </span>
                ))}
              </button>
            </li>
          )
        })}
      </ul>

      {open && (
        <StatusSheet
          room={open}
          role={role}
          onChoose={choose}
          onCheckIn={startCheckIn}
          onClose={() => setOpenId(null)}
          returnFocus={returnFocus}
        />
      )}

      {walkInRoom && (
        <WalkInSheet
          room={walkInRoom}
          onClose={closeWalkIn}
          onCheckedIn={(result) => checkedIn(walkInRoom.number, result)}
          returnFocus={returnFocus}
        />
      )}
    </section>
  )
}
