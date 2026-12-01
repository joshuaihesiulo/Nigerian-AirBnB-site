import { folioSummary } from '../../domain/folio'
import { nightsBetween } from '../../domain/dates'
import { formatNaira } from '../../domain/money'
import { t } from '../../i18n/t'
import { describeLine, lineAmount } from './lineText'

/** The lines a guest should see: reversed lines and the reversal entries themselves are left out. */
export function receiptLines(entries) {
  return folioSummary(entries).lines.filter((l) => !l.reversed && l.kind !== 'reversal')
}

/** One receipt line as plain text. Payments say their status in words. */
export function receiptLineText(line, accounts) {
  const base = `${describeLine(line, accounts)}: ${lineAmount(line)}`
  return line.kind === 'payment' ? `${base} (${t(`folio.status.${line.status}`)})` : base
}

/** The receipt as plain text for WhatsApp. Money is formatted from kobo; nothing is computed here. */
export function buildReceiptText({ hotelName, booking, roomNumber, entries, accounts = [] }) {
  const summary = folioSummary(entries)
  const nights = nightsBetween(booking.arrival, booking.departure)
  const out = [
    hotelName || t('receipt.hotelFallback'),
    t('receipt.title', { ref: booking.ref }),
    t('receipt.guest', { name: booking.guestName }),
    t('receipt.room', { number: roomNumber }),
    t('receipt.stay', { arrival: booking.arrival, departure: booking.departure, count: nights }),
    '',
    ...receiptLines(entries).map((l) => receiptLineText(l, accounts)),
    '',
    `${t('folio.charges')}: ${formatNaira(summary.chargesKobo)}`,
  ]
  if (summary.discountsKobo > 0) out.push(`${t('folio.discounts')}: −${formatNaira(summary.discountsKobo)}`)
  if (summary.reportedKobo > 0) out.push(t('folio.notVerified', { amount: formatNaira(summary.reportedKobo) }))
  const balance = summary.balanceKobo
  out.push(`${balance < 0 ? t('folio.credit') : t('folio.balance')}: ${formatNaira(Math.abs(balance))}`)
  return out.join('\n')
}

/** wa.me link with the receipt as the message. Without a phone the staff member picks the chat. */
export function whatsappUrl(phone, text) {
  return `https://wa.me/${phone ?? ''}?text=${encodeURIComponent(text)}`
}
