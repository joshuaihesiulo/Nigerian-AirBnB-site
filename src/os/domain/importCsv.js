// CSV import parsing and row validation. Pure: no framework, no Firebase, no logging of rows.
import { parseNairaInput } from './money'
import { normalisePhone } from './guest'
import { overlaps, ACTIVE_STATUSES } from './stay'

export const MAX_IMPORT_ROWS = 500
export const MAX_IMPORT_CHARS = 1024 * 1024
export const MAX_GUEST_NAME = 80
const ROOM_NUMBER = /^[A-Za-z0-9-]{1,10}$/

/**
 * RFC 4180 style parser. Strips a BOM, tolerates CRLF and LF, ignores fully blank lines.
 * Returns string[][]; the array also carries `lines`, the source line (1-based) each row starts on.
 */
export function parseCsv(text) {
  const raw = String(text ?? '')
  const src = raw.charCodeAt(0) === 0xfeff ? raw.slice(1) : raw
  const rows = []
  const lines = []
  let row = []
  let cell = ''
  let inQuotes = false
  let line = 1
  let rowLine = 1
  let wasQuoted = false
  let quoteLine = 0

  const endRow = () => {
    row.push(cell)
    const blank = row.length === 1 && !wasQuoted && row[0].trim() === ''
    if (!blank) {
      rows.push(row)
      lines.push(rowLine)
    }
    row = []
    cell = ''
    wasQuoted = false
  }

  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"'
          i++
        } else inQuotes = false
      } else {
        if (ch === '\n') line++
        cell += ch
      }
    } else if (ch === '"' && cell === '') {
      inQuotes = true
      wasQuoted = true
      quoteLine = line
    } else if (ch === ',') {
      row.push(cell)
      cell = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++
      endRow()
      line++
      rowLine = line
    } else cell += ch
  }
  if (cell !== '' || row.length > 0 || wasQuoted) endRow()
  Object.defineProperty(rows, 'lines', { value: lines, enumerable: false })
  // A quote that never closes would swallow the rest of the file into one cell: say so, do not guess.
  if (inQuotes) Object.defineProperty(rows, 'unterminatedLine', { value: quoteLine, enumerable: false })
  return rows
}

const lineOf = (rows, i) => rows.lines?.[i] ?? i + 1
const norm = (h) => String(h ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_')
const cellAt = (row, idx) => String(row[idx] ?? '').trim()

function indexHeader(rows, required, aliases = {}) {
  const head = (rows[0] ?? []).map(norm)
  const idx = {}
  const missing = []
  for (const key of required) {
    let at = head.indexOf(key)
    if (at < 0) for (const a of aliases[key] ?? []) if (at < 0) at = head.indexOf(a)
    if (at < 0) missing.push(key)
    else idx[key] = at
  }
  return { idx, missing, width: head.length }
}

const headerError = (missing) => ({ line: 1, key: 'import.err.header', params: { missing: missing.join(', ') } })
const unterminated = (rows) => ({ line: rows.unterminatedLine, key: 'import.err.unterminatedQuote' })
const tooMany = () => ({ line: 0, key: 'import.err.tooManyRows', params: { max: MAX_IMPORT_ROWS } })

function validDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false
  const d = new Date(`${s}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s
}

/** Rooms: header number,floor,type,rate. `typeId` is accepted for `type` so an rooms.csv export re-imports. */
export function validateRoomRows(rows, { existingRoomNumbers = [], existingTypes = [] } = {}) {
  const valid = []
  const errors = []
  if (!rows?.length) return { valid, errors: [headerError(['number', 'floor', 'type'])] }
  if (rows.unterminatedLine) return { valid, errors: [unterminated(rows)] }
  const { idx, missing } = indexHeader(rows, ['number', 'floor', 'type'], { type: ['typeid', 'type_id'] })
  if (missing.length) return { valid, errors: [headerError(missing)] }
  if (rows.length - 1 > MAX_IMPORT_ROWS) return { valid, errors: [tooMany()] }
  const rateIdx = (rows[0] ?? []).map(norm).indexOf('rate')
  const width = Math.max(...Object.values(idx), rateIdx) + 1
  const headWidth = rows[0].length

  const taken = new Set(existingRoomNumbers.map((n) => String(n).toUpperCase()))
  const seen = new Map()
  const newTypes = new Map() // lower-case name -> { rateKobo }

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i]
    const line = lineOf(rows, i)
    const err = (key, params) => errors.push({ line, key, ...(params ? { params } : {}) })
    if (row.length > Math.max(headWidth, width) && row.slice(Math.max(headWidth, width)).some((c) => String(c).trim())) {
      err('import.err.extraColumns')
      continue
    }
    const number = cellAt(row, idx.number).toUpperCase()
    if (!ROOM_NUMBER.test(number)) { err('import.err.number'); continue }
    const floorText = cellAt(row, idx.floor)
    if (!/^\d{1,3}$/.test(floorText)) { err('import.err.floor'); continue }
    const typeText = cellAt(row, idx.type)
    if (!typeText) { err('import.err.type'); continue }
    if (seen.has(number)) { err('import.err.dupInFile', { number, firstLine: seen.get(number) }); continue }
    if (taken.has(number)) { err('import.err.roomExists', { number }); continue }

    const rateText = rateIdx >= 0 ? cellAt(row, rateIdx) : ''
    const lower = typeText.toLowerCase()
    const existing = existingTypes.find((ty) => ty.id === typeText || String(ty.name).trim().toLowerCase() === lower)
    let typeName
    let rateKobo
    let typeId = null
    if (existing) {
      typeName = existing.name
      typeId = existing.id
      rateKobo = existing.rateKobo
      if (rateText) {
        const p = parseNairaInput(rateText)
        if (!p.ok || p.kobo <= 0) { err('import.err.rate'); continue }
        if (p.kobo !== existing.rateKobo) { err('import.err.rateMismatch', { type: existing.name }); continue }
      }
    } else {
      const p = parseNairaInput(rateText)
      if (!p.ok || p.kobo <= 0) { err('import.err.rate'); continue }
      const prior = newTypes.get(lower)
      if (prior && prior.rateKobo !== p.kobo) { err('import.err.rateMismatch', { type: prior.name }); continue }
      if (!prior) newTypes.set(lower, { name: typeText, rateKobo: p.kobo })
      typeName = prior ? prior.name : typeText
      rateKobo = p.kobo
    }
    seen.set(number, line)
    valid.push({ line, number, floor: Number(floorText), typeName, rateKobo, typeId })
  }
  return { valid, errors }
}

/**
 * Reservations: header guest_name,phone,room,arrival,departure. The rate is the room type's rate.
 * Overlaps with active existing bookings or earlier valid rows are conflicts, never valid.
 */
export function validateReservationRows(rows, { rooms = [], roomTypes = [], existingBookings = [], today } = {}) {
  const valid = []
  const conflicts = []
  const errors = []
  if (!rows?.length) return { valid, conflicts, errors: [headerError(['guest_name', 'phone', 'room', 'arrival', 'departure'])] }
  if (rows.unterminatedLine) return { valid, conflicts, errors: [unterminated(rows)] }
  const { idx, missing } = indexHeader(rows, ['guest_name', 'phone', 'room', 'arrival', 'departure'])
  if (missing.length) return { valid, conflicts, errors: [headerError(missing)] }
  if (rows.length - 1 > MAX_IMPORT_ROWS) return { valid, conflicts, errors: [tooMany()] }

  const byNumber = new Map(rooms.map((r) => [String(r.number ?? r.id).toUpperCase(), r]))
  const typeById = new Map(roomTypes.map((ty) => [ty.id, ty]))
  const active = existingBookings.filter((b) => ACTIVE_STATUSES.includes(b.status))

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i]
    const line = lineOf(rows, i)
    const err = (key, params) => errors.push({ line, key, ...(params ? { params } : {}) })
    const headWidth = rows[0].length
    if (row.length > headWidth && row.slice(headWidth).some((c) => String(c).trim())) { err('import.err.extraColumns'); continue }
    const name = cellAt(row, idx.guest_name)
    if (!name) { err('import.err.name'); continue }
    if (name.length > MAX_GUEST_NAME) { err('import.err.nameLong', { max: MAX_GUEST_NAME }); continue }
    const phone = normalisePhone(cellAt(row, idx.phone))
    if (!phone) { err('import.err.phone'); continue }
    const room = byNumber.get(cellAt(row, idx.room).toUpperCase())
    if (!room) { err('import.err.noRoom'); continue }
    const arrival = cellAt(row, idx.arrival)
    const departure = cellAt(row, idx.departure)
    if (!validDate(arrival) || !validDate(departure)) { err('import.err.date'); continue }
    if (departure <= arrival) { err('import.err.dates'); continue }
    if (today && arrival < today) { err('import.err.pastArrival'); continue }
    const type = typeById.get(room.typeId)
    if (!type || !Number.isInteger(type.rateKobo) || type.rateKobo <= 0) { err('import.err.noRate'); continue }

    const range = { arrival, departure }
    const hit = active.find((b) => b.roomId === room.id && overlaps(b, range))
    if (hit) {
      conflicts.push({ line, roomId: room.id, with: 'existing', otherRef: hit.ref ?? hit.id })
      continue
    }
    const earlier = valid.find((v) => v.roomId === room.id && overlaps(v, range))
    if (earlier) {
      conflicts.push({ line, roomId: room.id, with: 'row', otherLine: earlier.line })
      continue
    }
    valid.push({
      line, source: 'other', roomId: room.id, roomTypeId: room.typeId, rateKobo: type.rateKobo,
      arrival, departure, guest: { name, phone },
    })
  }
  return { valid, conflicts, errors }
}
