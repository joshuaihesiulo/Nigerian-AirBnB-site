import { useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useStayCtx } from '../state/useStayCtx'
import { useLedger } from '../state/useLedger'
import { useRooms } from '../state/useRooms'
import { paymentStatus } from '../domain/folio'
import { formatNaira } from '../domain/money'
import { t } from '../i18n/t'
import { VerifySheet } from './stay/FolioSheets'

const MIN = 60000
const HOUR = 60 * MIN

/** "30 min ago", "5 h ago", "2 d ago". */
function ageText(clientAt, now = Date.now()) {
  const ms = Math.max(0, now - (clientAt || now))
  if (ms < MIN) return t('queue.age.now')
  if (ms < HOUR) return t('queue.age.min', { n: Math.floor(ms / MIN) })
  if (ms < 24 * HOUR) return t('queue.age.hour', { n: Math.floor(ms / HOUR) })
  return t('queue.age.day', { n: Math.floor(ms / (24 * HOUR)) })
}

const btn =
  'min-h-[44px] rounded-lg border border-gray-300 bg-white px-3 text-sm font-medium text-gray-900 hover:bg-gray-50'

export function UnverifiedQueue() {
  const { ctx, hotelId, settings, bookings } = useStayCtx()
  const { entries, all, loading } = useLedger(hotelId, { unverified: true })
  const { rooms } = useRooms(hotelId)
  const [sheet, setSheet] = useState(null)
  const openerRef = useRef(null)

  const bookingById = useMemo(() => new Map(bookings.map((b) => [b.id, b])), [bookings])
  const roomNumber = useMemo(() => new Map(rooms.map((r) => [r.id, r.number])), [rooms])
  const accountLabel = (id) => settings.paymentAccounts?.find((a) => a.id === id)?.label

  const open = (payment, result, el) => {
    openerRef.current = el
    setSheet({ payment, result })
  }
  const returnFocus = () => {
    if (openerRef.current?.isConnected) openerRef.current.focus()
  }

  return (
    <section className="px-4 py-4" aria-labelledby="queue-title">
      <h1 id="queue-title" className="text-2xl font-semibold text-gray-900">
        {t('queue.title')}
      </h1>
      <p className="mt-1 text-sm text-gray-700">{t('queue.hint')}</p>
      {loading && <p className="mt-4 text-sm text-gray-700">{t('board.loading')}</p>}
      {!loading && entries.length === 0 && <p className="mt-4 text-sm text-gray-900">{t('queue.empty')}</p>}
      <ul className="mt-4 grid gap-3">
        {entries.map((p) => {
          const booking = bookingById.get(p.bookingId)
          const amount = formatNaira(p.amountKobo)
          const method = t(`pay.method.${p.method}`)
          const status = paymentStatus(p, all ?? entries)
          const room = booking ? roomNumber.get(booking.roomId) : null
          return (
            <li key={p.id} className="rounded-xl border border-gray-200 bg-white p-3">
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-lg font-semibold text-gray-900">{amount}</span>
                <span className="text-sm text-gray-700">{ageText(p.clientAt)}</span>
              </div>
              <p className="mt-1 text-sm font-semibold text-gray-900">{t(`folio.status.${status}`)}</p>
              <p className="mt-1 text-sm text-gray-800">
                {[method, accountLabel(p.accountId), p.reference].filter(Boolean).join(' · ')}
              </p>
              <p className="mt-1 text-sm text-gray-800">
                {booking ? (
                  <Link to={`../stay/${booking.id}`} relative="path" className="font-medium underline">
                    {booking.ref}
                  </Link>
                ) : (
                  t('queue.unknownBooking')
                )}
                {room ? ` · ${t('conflict.room', { number: room })}` : ''}
                {booking?.guestName ? ` · ${booking.guestName}` : ''}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  aria-label={t('folio.verifyFor', { amount, method })}
                  onClick={(e) => open(p, 'verified', e.currentTarget)}
                  className={btn}
                >
                  {t('folio.markVerified')}
                </button>
                <button
                  type="button"
                  aria-label={t('folio.rejectFor', { amount, method })}
                  onClick={(e) => open(p, 'rejected', e.currentTarget)}
                  className={btn}
                >
                  {t('folio.markRejected')}
                </button>
              </div>
            </li>
          )
        })}
      </ul>
      {sheet && (
        <VerifySheet
          ctx={ctx}
          booking={bookingById.get(sheet.payment.bookingId) ?? { id: sheet.payment.bookingId, ref: '' }}
          payment={sheet.payment}
          result={sheet.result}
          onSaved={() => setSheet(null)}
          onClose={() => setSheet(null)}
          returnFocus={returnFocus}
        />
      )}
    </section>
  )
}
