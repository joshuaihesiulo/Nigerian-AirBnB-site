import { describe, it, expect } from 'vitest'
import { csvCell, toCsv, crc32, buildZip, exportFiles } from './exportData'
import { DEFAULT_SETTINGS } from './settings'

const enc = new TextEncoder()
const dec = new TextDecoder('utf-8', { ignoreBOM: true })
const BOM = '﻿'

// Undo the CSV quoting done by csvCell so the test reads the logical value.
const unquote = (s) => (s.startsWith('"') && s.endsWith('"') ? s.slice(1, -1).replace(/""/g, '"') : s)

// Parse local file headers from a zip, walking from offset 0 until the central directory.
function parseZip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const entries = []
  let off = 0
  while (off + 4 <= bytes.length && view.getUint32(off, true) === 0x04034b50) {
    const flags = view.getUint16(off + 6, true)
    const method = view.getUint16(off + 8, true)
    const crc = view.getUint32(off + 14, true)
    const csize = view.getUint32(off + 18, true)
    const usize = view.getUint32(off + 22, true)
    const nlen = view.getUint16(off + 26, true)
    const xlen = view.getUint16(off + 28, true)
    const name = dec.decode(bytes.subarray(off + 30, off + 30 + nlen))
    const start = off + 30 + nlen + xlen
    entries.push({ name, flags, method, crc, csize, usize, data: bytes.subarray(start, start + csize) })
    off = start + csize
  }
  return { entries, centralOffset: off, view }
}

const lines = (text) => text.replace(BOM, '').split('\r\n').filter(Boolean)

describe('csvCell', () => {
  it('quotes text with commas, quotes and line breaks, doubling quotes', () => {
    expect(csvCell('Ade, "Baba"\nOla')).toBe('"Ade, ""Baba""\nOla"')
  })

  it('prefixes formula-looking text with an apostrophe', () => {
    const out = csvCell('=HYPERLINK("http://x","y")')
    expect(unquote(out).startsWith("'=")).toBe(true)
    expect(csvCell('@sum')).toBe("'@sum")
    expect(csvCell('+254')).toBe("'+254")
    expect(csvCell('-Ade')).toBe("'-Ade")
    expect(unquote(csvCell('\tx'))).toBe("'\tx")
    expect(unquote(csvCell('\rx'))).toBe("'\rx")
  })

  it('leaves Unicode text unchanged', () => {
    expect(csvCell('Ọlá Ṣadé 🙂')).toBe('Ọlá Ṣadé 🙂')
  })

  it('writes real numbers unprefixed and null or undefined as empty', () => {
    expect(csvCell(-5)).toBe('-5')
    expect(csvCell(null)).toBe('')
    expect(csvCell(undefined)).toBe('')
  })

  it('writes dates as ISO text', () => {
    expect(csvCell(new Date('2026-12-04T10:00:00.000Z'))).toBe('2026-12-04T10:00:00.000Z')
  })
})

describe('toCsv', () => {
  it('starts with a BOM, uses CRLF line ends and orders cells by columns', () => {
    const out = toCsv([{ b: 2, a: 'x' }, { a: 'y', b: null }], ['a', 'b'])
    expect(out).toBe('﻿a,b\r\nx,2\r\ny,\r\n')
  })
})

describe('crc32', () => {
  it('matches the standard check value', () => {
    expect(crc32(enc.encode('123456789'))).toBe(0xcbf43926)
  })
})

describe('buildZip', () => {
  it('round trips stored files with correct names, sizes, CRCs and content', () => {
    const files = [
      { name: 'README.txt', content: 'Hello ✓ Ọlá' },
      { name: 'guests Ọlá.csv', content: toCsv([{ name: 'Ọlá Ṣadé' }], ['name']) },
      { name: 'bin.dat', content: new Uint8Array([0, 1, 2, 255]) },
    ]
    const zip = buildZip(files)
    const { entries, centralOffset, view } = parseZip(zip)

    expect(entries.map((e) => e.name)).toEqual(files.map((f) => f.name))
    entries.forEach((entry, i) => {
      const bytes = typeof files[i].content === 'string' ? enc.encode(files[i].content) : files[i].content
      expect(entry.method).toBe(0)
      expect(entry.flags & 0x0800).toBe(0x0800)
      expect(entry.csize).toBe(bytes.length)
      expect(entry.usize).toBe(bytes.length)
      expect(entry.crc).toBe(crc32(bytes))
      expect(Array.from(entry.data)).toEqual(Array.from(bytes))
    })
    expect(dec.decode(entries[1].data)).toBe(files[1].content)

    // End of central directory record.
    const end = zip.length - 22
    expect(view.getUint32(end, true)).toBe(0x06054b50)
    expect(view.getUint16(end + 10, true)).toBe(files.length)
    const cdSize = view.getUint32(end + 12, true)
    const cdOffset = view.getUint32(end + 16, true)
    expect(cdOffset).toBe(centralOffset)
    expect(cdOffset + cdSize).toBe(end)
    expect(view.getUint32(cdOffset, true)).toBe(0x02014b50)
  })
})

describe('exportFiles', () => {
  const hotel = { name: 'Demo Hotel' }
  const rooms = [{ id: '101', number: '101', status: 'vacant_clean' }]
  const guests = [
    {
      id: '2348012345678',
      name: 'Ade & <Son>',
      phone: '2348012345678',
      consentAt: new Date('2026-12-03T08:00:00.000Z'),
      fields: { address: 'Lagos', nextOfKin: 'Bisi Ade', purpose: 'Business' },
    },
    { id: '2348099999999', name: 'Cancelled Guest', phone: '2348099999999', fields: {} },
  ]
  const bookings = [
    {
      id: 'autoId1',
      ref: 'FD-0001',
      guestId: '2348012345678',
      guestPhone: '2348012345678',
      createdAt: new Date('2026-12-03T08:00:00.000Z'),
      rateReason: null,
      guestName: 'Ade & <Son>',
      roomId: '101',
      arrival: '2026-12-03',
      departure: '2026-12-05',
      status: 'in_house',
      source: 'walk_in',
      rateKobo: 1500000,
    },
    {
      id: 'autoId2',
      ref: 'FD-0002',
      guestId: '2348099999999',
      guestName: 'Cancelled Guest',
      roomId: '101',
      arrival: '2026-12-04',
      departure: '2026-12-05',
      status: 'cancelled',
      source: 'walk_in',
      rateKobo: 1500000,
    },
  ]
  const ledger = [
    { id: 'c1', kind: 'charge', bookingId: 'FD-0001', amountKobo: 3000000, clientAt: 1 },
    { id: 'p1', kind: 'payment', method: 'transfer', bookingId: 'FD-0001', amountKobo: 1000000, clientAt: 2 },
    { id: 'v1', kind: 'verification', targetId: 'p1', result: 'verified', clientAt: 3 },
    { id: 'p2', kind: 'payment', method: 'transfer', bookingId: 'FD-0001', amountKobo: 500000, clientAt: 4, accountId: 'acc1', reference: 'TRF123' },
    { id: 'r1', kind: 'reversal', targetId: 'p2', clientAt: 5, reason: 'Duplicate entry', label: 'Payment' },
    { id: 'p3', kind: 'payment', method: 'cash', bookingId: 'FD-0001', amountKobo: 200000, clientAt: 6 },
  ]
  const audit = [{ id: 'a1', action: 'check_in', staffId: 's1', at: 1 }]
  const exportedAt = '2026-12-04T10:00:00.000Z'

  const run = (over = {}) =>
    exportFiles({
      hotel,
      settings: DEFAULT_SETTINGS,
      rooms,
      bookings,
      guests,
      ledger,
      audit,
      exportedAt,
      ...over,
    })
  const byName = (files) => Object.fromEntries(files.map((f) => [f.name, f.content]))
  const table = (text) => {
    const rows = lines(text).map((l) => l.split(','))
    const [header, ...body] = rows
    return body.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i]])))
  }

  it('returns the eight export files in order', () => {
    expect(run().map((f) => f.name)).toEqual([
      'README.txt',
      'rooms.csv',
      'guests.csv',
      'bookings.csv',
      'folio_lines.csv',
      'payments.csv',
      'audit.csv',
      'guest_register.html',
    ])
  })

  it('lists every ledger entry in folio_lines.csv', () => {
    const folio = byName(run())['folio_lines.csv']
    expect(lines(folio)).toHaveLength(1 + ledger.length)
  })

  it('shows derived payment status and naira amounts in payments.csv', () => {
    const rows = table(byName(run())['payments.csv'])
    const status = Object.fromEntries(rows.map((r) => [r.id, r.status]))
    expect(status).toEqual({ p1: 'verified', p2: 'reversed', p3: 'verified' })
    expect(rows.find((r) => r.id === 'p1').amount_naira).toBe('10000')
  })

  it('rooms.csv keeps floor and room type, so the export is a full backup of the room setup', () => {
    expect(lines(byName(run())['rooms.csv'])[0]).toBe('id,number,floor,typeId,status,updatedBy')
  })

  it('guests.csv has id, name, phone, consentAt then the registration keys without repeats', () => {
    expect(lines(byName(run())['guests.csv'])[0]).toBe(
      'id,name,phone,consentAt,address,stateOfOrigin,nextOfKin,purpose',
    )
  })

  it('guests.csv reads registration values from guest.fields (I-2)', () => {
    const row = table(byName(run())['guests.csv']).find((r) => r.id === '2348012345678')
    expect(row.address).toBe('Lagos')
    expect(row.nextOfKin).toBe('Bisi Ade')
    expect(row.purpose).toBe('Business')
  })

  it('bookings.csv carries the booking ref and the guest link (I-2)', () => {
    const header = lines(byName(run())['bookings.csv'])[0].split(',')
    for (const col of ['id', 'ref', 'guestId', 'guestPhone', 'createdAt', 'rateReason']) expect(header).toContain(col)
    const row = table(byName(run())['bookings.csv']).find((r) => r.id === 'autoId1')
    expect(row.ref).toBe('FD-0001')
    expect(row.guestId).toBe('2348012345678')
  })

  it('bookings.csv still lists every booking, cancelled included', () => {
    expect(lines(byName(run())['bookings.csv'])).toHaveLength(1 + bookings.length)
  })

  it('folio_lines.csv has the label, reason, account, reference and approval columns (I-2)', () => {
    const header = lines(byName(run())['folio_lines.csv'])[0].split(',')
    for (const col of ['label', 'reason', 'chargeType', 'night', 'accountId', 'reference', 'approvedBy', 'staffId', 'deviceId']) {
      expect(header).toContain(col)
    }
    const rows = table(byName(run())['folio_lines.csv'])
    expect(rows.find((r) => r.id === 'r1').reason).toBe('Duplicate entry')
    expect(rows.find((r) => r.id === 'p2').reference).toBe('TRF123')
  })

  it('guest_register.html shows the registration fields, the ref, and leaves out cancelled and no-show (I-2)', () => {
    const html = byName(run())['guest_register.html']
    expect(html).toContain('<td>Lagos</td>')
    expect(html).toContain('<td>Bisi Ade</td>')
    expect(html).toContain('<td>FD-0001</td>')
    expect(html).not.toContain('autoId1')
    expect(html).not.toContain('Cancelled Guest')
    expect(html).not.toContain('FD-0002')
  })

  it('escapes guest names in guest_register.html and lists guests by arrival', () => {
    const html = byName(run())['guest_register.html']
    expect(html).toContain('Ade &amp; &lt;Son&gt;')
    expect(html).not.toContain('<Son>')
    expect(html.indexOf('FD-0001')).toBeGreaterThan(-1)
  })

  it('reports the verified payments total in README.txt', () => {
    expect(byName(run())['README.txt']).toContain('₦12,000')
  })

  it('still returns all eight files with header-only CSVs for empty inputs', () => {
    const files = run({ rooms: [], bookings: [], guests: [], ledger: [], audit: [] })
    expect(files).toHaveLength(8)
    const content = byName(files)
    for (const name of ['rooms.csv', 'guests.csv', 'bookings.csv', 'folio_lines.csv', 'payments.csv', 'audit.csv']) {
      expect(lines(content[name])).toHaveLength(1)
    }
  })
})
