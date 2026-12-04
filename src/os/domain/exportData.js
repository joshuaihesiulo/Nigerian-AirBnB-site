// Export builders: CSV, a store-only ZIP and the export file set. Pure, no framework or Firebase.
import { paymentStatus } from './folio'
import { formatNaira, koboToNairaText, sumKobo } from './money'
import { DEFAULT_SETTINGS } from './settings'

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

function guestRegisterHtml({ hotelName, bookings, guests, roomNumber, fields, atIso }) {
  const guestById = new Map(guests.map((g) => [g.id, g]))
  const rows = [...bookings]
    .sort((a, b) => byText(a.arrival, b.arrival) || byText(a.id, b.id))
    .map((b) => {
      const guest = guestById.get(b.guestId) ?? {}
      const cells = fields.map((f) => {
        const v = guest[f.key] ?? (f.key === 'name' ? b.guestName : undefined)
        return `<td>${esc(v)}</td>`
      })
      return `<tr><td>${esc(b.id)}</td><td>${esc(b.arrival)}</td><td>${esc(b.departure)}</td><td>${esc(roomNumber.get(b.roomId) ?? b.roomId)}</td>${cells.join('')}</tr>`
    })
  const head = ['Booking', 'Arrival', 'Departure', 'Room', ...fields.map((f) => f.label ?? f.key)]
    .map((h) => `<th>${esc(h)}</th>`)
    .join('')
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Guest register: ${esc(hotelName)}</title>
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
<h1>Guest register: ${esc(hotelName)}</h1>
<p>Exported ${esc(atIso)}. Ordered by arrival date. Use Save as PDF in the print dialog to make a PDF.</p>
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

  const guestCols = [...new Set(['name', 'phone', 'consentAt', ...fields.map((f) => f.key)])]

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
    ['Rooms', rooms.length],
    ['Bookings', bookings.length],
    ['Guests', guests.length],
    ['Ledger entries', ledger.length],
    ['Audit entries', audit.length],
  ]
  const readme = [
    `${hotelName} data export`,
    `Exported at: ${atIso}`,
    '',
    'Files',
    'rooms.csv            Rooms and their status.',
    'guests.csv           Guest details and the registration fields the hotel asks for.',
    'bookings.csv         Every booking (stay) with dates and status.',
    'folio_lines.csv      Every ledger entry: charges, discounts, payments, reversals and verifications. Amounts in kobo.',
    'payments.csv         Payments with the status worked out from the ledger, and the amount in naira.',
    'audit.csv            Audit entries.',
    'guest_register.html  Printable guest register by arrival. Open it in a browser and choose Save as PDF.',
    '',
    'Counts',
    ...counts.map(([label, n]) => `${label}: ${n}`),
    '',
    `Verified payments total: ${formatNaira(verifiedKobo)}`,
    '',
    'amountKobo is in kobo (100 kobo = 1 naira). amount_naira is naira as a plain number for spreadsheets.',
    'Records are never edited or deleted. A correction appears as a reversal entry.',
    '',
  ].join('\r\n')

  return [
    { name: 'README.txt', content: readme },
    { name: 'rooms.csv', content: toCsv(rooms, ['id', 'number', 'status']) },
    { name: 'guests.csv', content: toCsv(guests, guestCols) },
    {
      name: 'bookings.csv',
      content: toCsv(bookings, ['id', 'guestName', 'roomId', 'arrival', 'departure', 'status', 'source', 'rateKobo']),
    },
    {
      name: 'folio_lines.csv',
      content: toCsv(ledger, ['id', 'bookingId', 'kind', 'method', 'amountKobo', 'targetId', 'result', 'clientAt']),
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
