import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { useSession } from '../state/SessionContext'
import { useRooms } from '../state/useRooms'
import { setRoomStatus } from '../state/roomActions'
import { allowedTargets, isManagerRole } from '../domain/roles'
import { t } from '../i18n/t'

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

const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

const ERROR_CODES = ['badTransition', 'notAllowed', 'noRoom']

// A modal sheet: rendered on <body>, the rest of the page is inert while it is
// open, focus starts on the first button, Tab stays inside, and on close focus
// goes back to wherever returnFocus says (the tile that opened it).
function StatusSheet({ room, role, onChoose, onClose, returnFocus }) {
  const options = allowedTargets(role, room.status)
  const overlayRef = useRef(null)
  const dialogRef = useRef(null)

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  useEffect(() => {
    const overlay = overlayRef.current
    const madeInert = []
    Array.from(document.body.children).forEach((el) => {
      if (el === overlay || el.hasAttribute('inert')) return
      el.setAttribute('inert', '')
      madeInert.push(el)
    })
    const first = dialogRef.current?.querySelector(FOCUSABLE)
    ;(first ?? dialogRef.current)?.focus()
    return () => {
      madeInert.forEach((el) => el.removeAttribute('inert'))
      returnFocus()
    }
  }, [returnFocus])

  function trapTab(e) {
    if (e.key !== 'Tab') return
    const items = Array.from(dialogRef.current.querySelectorAll(FOCUSABLE))
    if (items.length === 0) return
    const first = items[0]
    const last = items[items.length - 1]
    const inside = dialogRef.current.contains(document.activeElement)
    if (e.shiftKey && (document.activeElement === first || !inside)) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && (document.activeElement === last || !inside)) {
      e.preventDefault()
      first.focus()
    }
  }

  return createPortal(
    <div
      ref={overlayRef}
      className="fixed inset-0 z-40 flex items-end justify-center bg-gray-900/40 sm:items-center"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="room-sheet-title"
        tabIndex={-1}
        onKeyDown={trapTab}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-t-2xl bg-white p-4 shadow-lg sm:rounded-2xl"
      >
        <h2 id="room-sheet-title" className="text-xl font-semibold text-gray-900">
          {t('board.roomTitle', { number: room.number })}
        </h2>
        <p className="mt-1 text-sm text-gray-700">{t('board.current', { status: statusText(room.status) })}</p>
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
      </div>
    </div>,
    document.body,
  )
}

export function RoomBoard() {
  const { hotelId, staff } = useSession()
  const { rooms, loading } = useRooms(hotelId)
  const [openId, setOpenId] = useState(null)
  const [error, setError] = useState(null)
  const role = staff?.role
  const open = rooms.find((r) => r.id === openId) ?? null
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
        {rooms.map((room) => (
          <li key={room.id}>
            <button
              type="button"
              aria-label={t('board.roomLabel', { number: room.number, status: statusText(room.status) })}
              onClick={(e) => {
                openerRef.current = e.currentTarget
                setOpenId(room.id)
              }}
              data-status={room.status}
              className={`flex min-h-[88px] w-full flex-col items-start justify-between rounded-xl border-2 p-3 text-left ${TILE[room.status] ?? TILE.vacant_clean}`}
            >
              <span className="text-2xl font-semibold leading-none">{room.number}</span>
              <span className="text-sm font-medium">{statusText(room.status)}</span>
            </button>
          </li>
        ))}
      </ul>

      {open && (
        <StatusSheet
          room={open}
          role={role}
          onChoose={choose}
          onClose={() => setOpenId(null)}
          returnFocus={returnFocus}
        />
      )}
    </section>
  )
}
