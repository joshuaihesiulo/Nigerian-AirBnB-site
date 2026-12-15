import { folioSummary } from '../../domain/folio'
import { nightsBetween } from '../../domain/dates'
import { formatNaira } from '../../domain/money'
import { t } from '../../i18n/t'
import { buildReceiptText, receiptLines, whatsappUrl } from './receiptText'
import { describeLine, lineAmount } from './lineText'

const action =
  'inline-flex min-h-[44px] items-center justify-center rounded-lg border border-gray-300 bg-white px-4 text-sm font-semibold text-gray-900 hover:bg-gray-50'

/**
 * A print-friendly receipt. The OS shell (sync bar, nav) is hidden when printing by a
 * print:hidden class on the shell header, and this view hides its own buttons the same way.
 * Reversed lines and reversal entries are not shown: the guest sees what stands.
 */
export function Receipt({ hotelName, booking, roomNumber, entries, accounts = [], onClose }) {
  const summary = folioSummary(entries)
  const lines = receiptLines(entries)
  const nights = nightsBetween(booking.arrival, booking.departure)
  const balance = summary.balanceKobo
  const text = buildReceiptText({ hotelName, booking, roomNumber, entries, accounts })

  return (
    <div className="px-4 py-4">
      <article
        aria-labelledby="receipt-title"
        className="mx-auto max-w-lg rounded-xl border border-gray-200 bg-white p-4 print:border-0 print:p-0"
      >
        <p className="text-xl font-semibold text-gray-900">{hotelName || t('receipt.hotelFallback')}</p>
        <h1 id="receipt-title" className="mt-1 text-lg font-semibold text-gray-900">
          {t('receipt.title', { ref: booking.ref })}
        </h1>
        <p className="mt-2 text-base text-gray-900">{t('receipt.guest', { name: booking.guestName })}</p>
        <p className="text-base text-gray-900">{t('receipt.room', { number: roomNumber })}</p>
        <p className="text-base text-gray-900">
          {t('receipt.stay', { arrival: booking.arrival, departure: booking.departure, count: nights })}
        </p>

        <ul className="mt-4 divide-y divide-gray-200 border-y border-gray-200">
          {lines.map((line) => (
            <li key={line.id} className="flex items-baseline justify-between gap-3 py-2">
              <span className="min-w-0 break-words text-base text-gray-900">
                {describeLine(line, accounts)}
                {line.kind === 'payment' && (
                  <span className="ml-2 text-sm font-semibold">{t(`folio.status.${line.status}`)}</span>
                )}
              </span>
              <span className="shrink-0 text-base font-semibold text-gray-900">{lineAmount(line)}</span>
            </li>
          ))}
        </ul>

        <dl className="mt-3 grid gap-1 text-base text-gray-900">
          <div className="flex justify-between gap-2">
            <dt>{t('folio.charges')}</dt>
            <dd>{formatNaira(summary.chargesKobo)}</dd>
          </div>
          {summary.discountsKobo > 0 && (
            <div className="flex justify-between gap-2">
              <dt>{t('folio.discounts')}</dt>
              <dd>{`−${formatNaira(summary.discountsKobo)}`}</dd>
            </div>
          )}
          {summary.reportedKobo > 0 && (
            <div className="font-semibold">
              <dt>{t('folio.notVerified', { amount: formatNaira(summary.reportedKobo) })}</dt>
            </div>
          )}
          <div
            data-testid="receipt-balance"
            className="mt-1 flex justify-between gap-2 border-t border-gray-300 pt-2 text-xl font-semibold"
          >
            <dt>{balance < 0 ? t('folio.credit') : t('folio.balance')}</dt>
            <dd>{formatNaira(Math.abs(balance))}</dd>
          </div>
        </dl>
        {summary.reportedKobo > 0 && <p className="mt-2 text-sm text-gray-700">{t('receipt.statusNote')}</p>}
      </article>

      <div className="mx-auto mt-4 grid max-w-lg gap-2 print:hidden sm:grid-cols-3">
        <a href={whatsappUrl(booking.guestPhone, text)} target="_blank" rel="noopener noreferrer" className={action}>
          {t('receipt.whatsapp')}
        </a>
        <button type="button" onClick={() => window.print()} className={action}>
          {t('receipt.print')}
        </button>
        <button type="button" onClick={onClose} className={action}>
          {t('receipt.back')}
        </button>
      </div>
    </div>
  )
}
