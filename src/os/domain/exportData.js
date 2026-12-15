// Export builders: CSV, a store-only ZIP and the export file set. Pure, no framework or Firebase.
import { paymentStatus } from './folio'
import { formatNaira, koboToNairaText, sumKobo } from './money'
import { DEFAULT_SETTINGS } from './settings'
import { t } from '../i18n/t'

const te = new TextEncoder()
const FORMULA_START = new Set(['=', '+', '-', '@', '\t', '\r'])

/** One CSV cell. Text that could run as a formula gets a leading apostrophe. */
export function csvCell(value) {
  if (value === null || value === undefined) return ''
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  let text
  if (value instanceof Date) text = value.toISOString()
  else if (typeof value.toDate === 'function') text = value.toDate().toISOString()
  else if (typeof value === 'object') text = JSON.stringify(value)
  else text = String(value)
  if (text.length && FORMULA_START.has(text[0])) text = `'${text}`
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

/** CSV text with a UTF-8 BOM (so Excel reads Nigerian names correctly) and CRLF line ends. */
export function toCsv(rows, columns) {
  const lines = [columns.map(csvCell).join(',')]
  for (const row of rows) lines.push(columns.map((c) => csvCell(row[c])).join(','))
  return '﻿' + lines.join('\r\n') + '\r\n'
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

/** CRC-32 (IEEE, as used by ZIP). */
export function crc32(bytes) {
  let c = 0xffffffff
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function dosDateTime(d) {
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | Math.floor(d.getSeconds() / 2)
  const date = (Math.max(0, d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()
  return { time, date }
}

const SIG_LOCAL = 0x04034b50
const SIG_CENTRAL = 0x02014b50
const SIG_END = 0x06054b50
const FLAG_UTF8 = 0x0800 // general purpose bit 11: names are UTF-8

/** Store-only ZIP (no compression). Names and text content are UTF-8. */
export function buildZip(files) {
  const { time, date } = dosDateTime(new Date())
  const parts = files.map((f) => {
    const name = te.encode(f.name)
    const data = typeof f.content === 'string' ? te.encode(f.content) : f.content
    return { name, data, crc: crc32(data) }
  })

  let localSize = 0
  let centralSize = 0
  for (const p of parts) {
    localSize += 30 + p.name.length + p.data.length
    centralSize += 46 + p.name.length
  }
  const out = new Uint8Array(localSize + centralSize + 22)
  const view = new DataView(out.buffer)

  const offsets = []
  let off = 0
  for (const p of parts) {
    offsets.push(off)
    view.setUint32(off, SIG_LOCAL, true)
    view.setUint16(off + 4, 20, true) // version needed
    view.setUint16(off + 6, FLAG_UTF8, true)
    view.setUint16(off + 8, 0, true) // method: stored
    view.setUint16(off + 10, time, true)
    view.setUint16(off + 12, date, true)
    view.setUint32(off + 14, p.crc, true)
    view.setUint32(off + 18, p.data.length, true)
    view.setUint32(off + 22, p.data.length, true)
    view.setUint16(off + 26, p.name.length, true)
    view.setUint16(off + 28, 0, true) // extra length
    out.set(p.name, off + 30)
    out.set(p.data, off + 30 + p.name.length)
    off += 30 + p.name.length + p.data.length
  }

  const cdStart = off
  parts.forEach((p, i) => {
    view.setUint32(off, SIG_CENTRAL, true)
    view.setUint16(off + 4, 20, true) // version made by
    view.setUint16(off + 6, 20, true) // version needed
    view.setUint16(off + 8, FLAG_UTF8, true)
    view.setUint16(off + 10, 0, true)
    view.setUint16(off + 12, time, true)
    view.setUint16(off + 14, date, true)
    view.setUint32(off + 16, p.crc, true)
    view.setUint32(off + 20, p.data.length, true)
    view.setUint32(off + 24, p.data.length, true)
    view.setUint16(off + 28, p.name.length, true)
    view.setUint16(off + 30, 0, true) // extra length
    view.setUint16(off + 32, 0, true) // comment length
    view.setUint16(off + 34, 0, true) // disk number
    view.setUint16(off + 36, 0, true) // internal attributes
    view.setUint32(off + 38, 0, true) // external attributes
    view.setUint32(off + 42, offsets[i], true)
    out.set(p.name, off + 46)
    off += 46 + p.name.length
  })

  const cdSize = off - cdStart
  view.setUint32(off, SIG_END, true)
  view.setUint16(off + 4, 0, true)
  view.setUint16(off + 6, 0, true)
  view.setUint16(off + 8, parts.length, true)
  view.setUint16(off + 10, parts.length, true)
  view.setUint32(off + 12, cdSize, true)
  view.setUint32(off + 16, cdStart, true)
  view.setUint16(off + 20, 0, true)
  return out
}

const esc = (v) =>
  String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')

const byText = (a, b) => String(a).localeCompare(String(b))

// The same rule as the in-app register: a cancelled or no-show booking never stayed.
const NOT_ARRIVED = ['cancelled', 'no_show']

function registerCell(guest, booking, key) {
  if (key === 'name') return guest.name ?? booking.guestName
  if (key === 'phone') return guest.phone ?? booking.guestPhone
  return guest.fields?.[key] ?? guest[key]
}

function guestRegisterHtml({ hotelName, bookings, guests, roomNumber, fields, atIso }) {
  const guestById = new Map(guests.map((g) => [g.id, g]))
  const rows = bookings
    .filter((b) => !NOT_ARRIVED.includes(b.status))
    .sort((a, b) => byText(a.arrival, b.arrival) || byText(a.id, b.id))
    .map((b) => {
      const guest = guestById.get(b.guestId) ?? {}
      const cells = fields.map((f) => `<td>${esc(registerCell(guest, b, f.key))}</td>`)
      return `<tr><td>${esc(b.ref ?? b.id)}</td><td>${esc(b.arrival)}</td><td>${esc(b.departure)}</td><td>${esc(roomNumber.get(b.roomId) ?? b.roomId)}</td>${cells.join('')}</tr>`
    })
  const head = [
    t('register.col.booking'),
    t('register.col.arrival'),
    t('register.col.departure'),
    t('register.col.room'),
    ...fields.map((f) => f.label ?? f.key),
  ]
    .map((h) => `<th>${esc(h)}</th>`)
    .join('')
  const title = esc(t('export.register.title', { hotel: hotelName }))
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
  body { font-family: system-ui, sans-serif; color: #111; margin: 16px; }
  h1 { font-size: 18px; margin: 0 0 4px; }
  p { font-size: 12px; margin: 0 0 12px; }
  table { border-collapse: collapse; width: 100%; font-size: 12px; }
  th, td { border: 1px solid #999; padding: 4px 6px; text-align: left; vertical-align: top; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; }
  @media print { body { margin: 8mm; } }
</style>
</head>
<body>
<h1>${title}</h1>
<p>${esc(t('export.register.intro', { at: atIso }))}</p>
<table>
<thead><tr>${head}</tr></thead>
<tbody>
${rows.join('\n')}
</tbody>
</table>
</body>
</html>
`
}

/** The export file set: { name, content }[] with exactly the eight files the owner export promises. */
export function exportFiles({ hotel, settings, rooms = [], bookings = [], guests = [], ledger = [], audit = [], exportedAt }) {
  const atIso = (exportedAt ? new Date(exportedAt) : new Date()).toISOString()
  const hotelName = hotel?.name ?? ''
  const fields = settings?.registrationFields ?? DEFAULT_SETTINGS.registrationFields
  const roomNumber = new Map(rooms.map((r) => [r.id, r.number ?? r.id]))

  const guestCols = [...new Set(['id', 'name', 'phone', 'consentAt', ...fields.map((f) => f.key)])]
  // Registration values live under guest.fields; the top-level identity wins over a field of the same name.
  const guestRows = guests.map((g) => ({ ...(g.fields ?? {}), id: g.id, name: g.name, phone: g.phone, consentAt: g.consentAt }))

  const payments = ledger
    .filter((e) => e.kind === 'payment')
    .map((p) => ({
      id: p.id,
      bookingId: p.bookingId,
      method: p.method,
      status: paymentStatus(p, ledger),
      amountKobo: p.amountKobo,
      amount_naira: koboToNairaText(p.amountKobo),
      clientAt: p.clientAt,
    }))
  const verifiedKobo = sumKobo(payments.filter((p) => p.status === 'verified').map((p) => p.amountKobo))

  const auditCols = []
  for (const row of audit) for (const k of Object.keys(row)) if (!auditCols.includes(k)) auditCols.push(k)

  const counts = [
    [t('export.readme.count.rooms'), rooms.length],
    [t('export.readme.count.bookings'), bookings.length],
    [t('export.readme.count.guests'), guests.length],
    [t('export.readme.count.ledger'), ledger.length],
    [t('export.readme.count.audit'), audit.length],
  ]
  const fileLines = ['rooms.csv', 'guests.csv', 'bookings.csv', 'folio_lines.csv', 'payments.csv', 'audit.csv', 'guest_register.html']
    .map((name) => `${name.padEnd(21)}${t(`export.readme.file.${name}`)}`)
  const readme = [
    t('export.readme.title', { hotel: hotelName }),
    t('export.readme.at', { at: atIso }),
    '',
    t('export.readme.files'),
    ...fileLines,
    '',
    t('export.readme.counts'),
    ...counts.map(([label, n]) => `${label}: ${n}`),
    '',
    t('export.readme.verified', { amount: formatNaira(verifiedKobo) }),
    '',
    t('export.readme.kobo'),
    t('export.readme.appendOnly'),
    '',
  ].join('\r\n')

  return [
    { name: 'README.txt', content: readme },
    { name: 'rooms.csv', content: toCsv(rooms, ['id', 'number', 'floor', 'typeId', 'status', 'updatedBy']) },
    { name: 'guests.csv', content: toCsv(guestRows, guestCols) },
    {
      name: 'bookings.csv',
      content: toCsv(bookings, [
        'id', 'ref', 'guestId', 'guestName', 'guestPhone', 'roomId', 'roomTypeId', 'arrival', 'departure', 'status',
        'source', 'rateKobo', 'rateReason', 'notes', 'createdAt', 'createdBy', 'deviceId',
      ]),
    },
    {
      name: 'folio_lines.csv',
      content: toCsv(ledger, [
        'id', 'bookingId', 'kind', 'label', 'chargeType', 'night', 'method', 'amountKobo', 'accountId', 'reference',
        'reason', 'targetId', 'result', 'approvedBy', 'staffId', 'deviceId', 'clientAt', 'at',
      ]),
    },
    {
      name: 'payments.csv',
      content: toCsv(payments, ['id', 'bookingId', 'method', 'status', 'amountKobo', 'amount_naira', 'clientAt']),
    },
    { name: 'audit.csv', content: toCsv(audit, auditCols.length ? auditCols : ['id']) },
    {
      name: 'guest_register.html',
      content: guestRegisterHtml({ hotelName, bookings, guests, roomNumber, fields, atIso }),
    },
  ]
}
