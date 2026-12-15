import { describe, it, expect } from 'vitest'
import {
  parseCsv, validateRoomRows, validateReservationRows, MAX_IMPORT_ROWS, MAX_IMPORT_CHARS, MAX_GUEST_NAME,
} from './importCsv'
import { toCsv } from './exportData'

describe('parseCsv', () => {
  it('parses plain rows', () => {
    expect(parseCsv('a,b\n1,2')).toEqual([['a', 'b'], ['1', '2']])
  })
  it('handles quoted commas and quotes inside quotes', () => {
    expect(parseCsv('n,note\n1,"a, b"\n2,"say ""hi"""')).toEqual([
      ['n', 'note'], ['1', 'a, b'], ['2', 'say "hi"'],
    ])
  })
  it('handles a newline inside quotes', () => {
    expect(parseCsv('a,b\n"x\ny",2')).toEqual([['a', 'b'], ['x\ny', '2']])
  })
  it('tolerates CRLF, a BOM, blank lines and a trailing newline', () => {
    expect(parseCsv('﻿a,b\r\n\r\n1,2\r\n   \r\n3,4\r\n')).toEqual([['a', 'b'], ['1', '2'], ['3', '4']])
  })
  it('keeps leading zeros and empty cells as text', () => {
    expect(parseCsv('p,q\n08012345678,\n,x')).toEqual([['p', 'q'], ['08012345678', ''], ['', 'x']])
  })
  it('returns [] for empty text and keeps source line numbers', () => {
    expect(parseCsv('')).toEqual([])
    expect(parseCsv('\n\n')).toEqual([])
    const rows = parseCsv('a,b\n\n1,2\n"x\ny",3\n4,5')
    expect(rows.lines).toEqual([1, 3, 4, 6])
  })
})

const types = [{ id: 'std', name: 'Standard', rateKobo: 2500000 }]
const opts = (o = {}) => ({ existingRoomNumbers: [], existingTypes: types, ...o })
const head = ['number', 'floor', 'type', 'rate']

describe('validateRoomRows', () => {
  it('accepts valid rows, upper-cases numbers and parses the rate', () => {
    const r = validateRoomRows([head, ['a1', '1', 'Deluxe', '35,000.50']], opts())
    expect(r.errors).toEqual([])
    expect(r.valid).toEqual([{ line: 2, number: 'A1', floor: 1, typeName: 'Deluxe', rateKobo: 3500050, typeId: null }])
  })
  it('matches an existing type by name or id, case-insensitive, and uses its rate when blank', () => {
    const r = validateRoomRows([head, ['101', '1', 'standard', ''], ['102', '1', 'std', '']], opts())
    expect(r.errors).toEqual([])
    expect(r.valid.map((v) => [v.typeId, v.typeName, v.rateKobo])).toEqual([
      ['std', 'Standard', 2500000], ['std', 'Standard', 2500000],
    ])
  })
  it('reports a rate that disagrees with an existing type', () => {
    const r = validateRoomRows([head, ['101', '1', 'Standard', '9000']], opts())
    expect(r.valid).toEqual([])
    expect(r.errors[0]).toMatchObject({ line: 2, key: 'import.err.rateMismatch' })
  })
  it('needs a rate for a new type, and a positive one', () => {
    const r = validateRoomRows([head, ['1', '1', 'Suite', ''], ['2', '1', 'Suite', '0'], ['3', '1', 'Suite', 'abc']], opts())
    expect(r.valid).toEqual([])
    expect(r.errors.map((e) => [e.line, e.key])).toEqual([
      [2, 'import.err.rate'], [3, 'import.err.rate'], [4, 'import.err.rate'],
    ])
  })
  it('flags two different rates for the same new type in one file', () => {
    const r = validateRoomRows([head, ['1', '1', 'Suite', '50000'], ['2', '1', 'suite', '60000']], opts())
    expect(r.valid.map((v) => v.number)).toEqual(['1'])
    expect(r.errors[0]).toMatchObject({ line: 3, key: 'import.err.rateMismatch' })
  })
  it('reports duplicate numbers in the file and against existing rooms, never overwriting', () => {
    const r = validateRoomRows(
      [head, ['101', '1', 'Standard', ''], ['101', '1', 'Standard', ''], ['102', '1', 'Standard', '']],
      opts({ existingRoomNumbers: ['102'] }),
    )
    expect(r.valid.map((v) => v.number)).toEqual(['101'])
    expect(r.errors.map((e) => [e.line, e.key])).toEqual([[3, 'import.err.dupInFile'], [4, 'import.err.roomExists']])
  })
  it('rejects bad numbers and floors', () => {
    const r = validateRoomRows(
      [head, ['', '1', 'Standard', ''], ['a/b', '1', 'Standard', ''], ['12345678901', '1', 'Standard', ''], ['5', 'x', 'Standard', ''], ['6', '-1', 'Standard', ''], ['7', '', 'Standard', '']],
      opts(),
    )
    expect(r.valid).toEqual([])
    expect(r.errors.map((e) => e.key)).toEqual([
      'import.err.number', 'import.err.number', 'import.err.number', 'import.err.floor', 'import.err.floor', 'import.err.floor',
    ])
  })
  it('requires a type', () => {
    const r = validateRoomRows([head, ['5', '1', '', '100']], opts())
    expect(r.errors[0]).toMatchObject({ line: 2, key: 'import.err.type' })
  })
  it('accepts header case and spacing differences', () => {
    const r = validateRoomRows([[' Number ', 'FLOOR', 'Type ', 'Rate'], ['9', '2', 'Standard', '']], opts())
    expect(r.errors).toEqual([])
    expect(r.valid).toHaveLength(1)
  })
  it('re-imports an export: typeId header, extra export columns ignored', () => {
    const csv = toCsv([{ id: '101', number: '101', floor: 1, typeId: 'std', status: 'vacant_clean', updatedBy: 'x' }], ['id', 'number', 'floor', 'typeId', 'status', 'updatedBy'])
    const r = validateRoomRows(parseCsv(csv), opts())
    expect(r.errors).toEqual([])
    expect(r.valid[0]).toMatchObject({ number: '101', floor: 1, typeId: 'std', rateKobo: 2500000 })
  })
  it('reports a missing header column once and writes nothing', () => {
    const r = validateRoomRows([['number', 'floor'], ['1', '1']], opts())
    expect(r.valid).toEqual([])
    expect(r.errors).toEqual([{ line: 1, key: 'import.err.header', params: { missing: 'type' } }])
  })
  it('handles missing and extra columns per row', () => {
    const r = validateRoomRows([head, ['1', '1'], ['2', '1', 'Standard', '', 'junk']], opts())
    expect(r.errors.map((e) => [e.line, e.key])).toEqual([[2, 'import.err.type'], [3, 'import.err.extraColumns']])
  })
  it('rejects more than the row limit with one message', () => {
    const rows = [head]
    for (let i = 0; i < MAX_IMPORT_ROWS + 1; i++) rows.push([`R${i}`, '1', 'Standard', ''])
    const r = validateRoomRows(rows, opts())
    expect(r.valid).toEqual([])
    expect(r.errors).toEqual([{ line: 0, key: 'import.err.tooManyRows', params: { max: MAX_IMPORT_ROWS } }])
  })
  it('uses source line numbers when blank lines were skipped', () => {
    const rows = parseCsv('number,floor,type,rate\n\n\nx/y,1,Standard,')
    const r = validateRoomRows(rows, opts())
    expect(r.errors[0].line).toBe(4)
  })
})

const rooms = [
  { id: '101', number: '101', typeId: 'std' },
  { id: '102', number: '102', typeId: 'std' },
  { id: '103', number: '103', typeId: 'none' },
]
const rhead = ['guest_name', 'phone', 'room', 'arrival', 'departure']
const ropts = (o = {}) => ({ rooms, roomTypes: types, existingBookings: [], today: '2026-12-14', ...o })

describe('validateReservationRows', () => {
  it('builds reservation action input with the room type rate and a normalised phone', () => {
    const r = validateReservationRows([rhead, ['Ada Obi', '08012345678', '101', '2026-12-20', '2026-12-22']], ropts())
    expect(r.errors).toEqual([])
    expect(r.conflicts).toEqual([])
    expect(r.valid).toEqual([{
      line: 2, source: 'other', roomId: '101', roomTypeId: 'std', rateKobo: 2500000,
      arrival: '2026-12-20', departure: '2026-12-22', guest: { name: 'Ada Obi', phone: '2348012345678' },
    }])
  })
  it('keeps leading zeros: a phone typed without the zero still fails cleanly, with the zero passes', () => {
    const bad = validateReservationRows([rhead, ['A', '12345', '101', '2026-12-20', '2026-12-21']], ropts())
    expect(bad.errors[0]).toMatchObject({ line: 2, key: 'import.err.phone' })
  })
  it('allows arrival today but not in the past', () => {
    const r = validateReservationRows(
      [rhead, ['A', '08012345678', '101', '2026-12-14', '2026-12-15'], ['B', '08012345678', '102', '2026-12-13', '2026-12-15']],
      ropts(),
    )
    expect(r.valid.map((v) => v.line)).toEqual([2])
    expect(r.errors[0]).toMatchObject({ line: 3, key: 'import.err.pastArrival' })
  })
  it('requires departure after arrival and real calendar dates', () => {
    const r = validateReservationRows(
      [rhead,
        ['A', '08012345678', '101', '2026-12-20', '2026-12-20'],
        ['B', '08012345678', '101', '2026-02-30', '2026-03-02'],
        ['C', '08012345678', '101', '20/12/2026', '2026-12-22']],
      ropts(),
    )
    expect(r.valid).toEqual([])
    expect(r.errors.map((e) => e.key)).toEqual(['import.err.dates', 'import.err.date', 'import.err.date'])
  })
  it('requires name and an existing room', () => {
    const r = validateReservationRows(
      [rhead, ['', '08012345678', '101', '2026-12-20', '2026-12-21'], ['A', '08012345678', '999', '2026-12-20', '2026-12-21']],
      ropts(),
    )
    expect(r.errors.map((e) => e.key)).toEqual(['import.err.name', 'import.err.noRoom'])
  })
  it('errors when the room has no known rate', () => {
    const r = validateReservationRows([rhead, ['A', '08012345678', '103', '2026-12-20', '2026-12-21']], ropts())
    expect(r.errors[0]).toMatchObject({ key: 'import.err.noRate' })
  })
  it('flags overlap with an existing active booking as a conflict, back-to-back is fine', () => {
    const existing = [
      { id: 'b1', ref: 'FD-0001', roomId: '101', arrival: '2026-12-20', departure: '2026-12-23', status: 'reserved' },
      { id: 'b2', ref: 'FD-0002', roomId: '102', arrival: '2026-12-20', departure: '2026-12-23', status: 'cancelled' },
    ]
    const r = validateReservationRows(
      [rhead,
        ['A', '08012345678', '101', '2026-12-22', '2026-12-25'],
        ['B', '08012345678', '101', '2026-12-23', '2026-12-25'],
        ['C', '08012345678', '102', '2026-12-21', '2026-12-22']],
      ropts({ existingBookings: existing }),
    )
    expect(r.valid.map((v) => v.line)).toEqual([3, 4])
    expect(r.conflicts).toEqual([{ line: 2, roomId: '101', with: 'existing', otherRef: 'FD-0001' }])
    expect(r.errors).toEqual([])
  })
  it('flags rows overlapping an earlier row in the same file', () => {
    const r = validateReservationRows(
      [rhead, ['A', '08012345678', '101', '2026-12-20', '2026-12-23'], ['B', '08022222222', '101', '2026-12-22', '2026-12-24']],
      ropts(),
    )
    expect(r.valid.map((v) => v.line)).toEqual([2])
    expect(r.conflicts).toEqual([{ line: 3, roomId: '101', with: 'row', otherLine: 2 }])
  })
  it('does not let an errored or conflicting row block later rows', () => {
    const r = validateReservationRows(
      [rhead, ['', '08012345678', '101', '2026-12-20', '2026-12-23'], ['B', '08022222222', '101', '2026-12-21', '2026-12-24']],
      ropts(),
    )
    expect(r.valid.map((v) => v.line)).toEqual([3])
  })
  it('handles quoted names with commas via parseCsv', () => {
    const rows = parseCsv('guest_name,phone,room,arrival,departure\r\n"Obi, Ada",08012345678,101,2026-12-20,2026-12-21\r\n')
    const r = validateReservationRows(rows, ropts())
    expect(r.valid[0].guest.name).toBe('Obi, Ada')
  })
  it('reports missing header columns and the row limit', () => {
    expect(validateReservationRows([['guest_name', 'phone']], ropts()).errors[0]).toMatchObject({
      line: 1, key: 'import.err.header',
    })
    const rows = [rhead]
    for (let i = 0; i < MAX_IMPORT_ROWS + 1; i++) rows.push(['A', '08012345678', '101', '2026-12-20', '2026-12-21'])
    expect(validateReservationRows(rows, ropts()).errors[0].key).toBe('import.err.tooManyRows')
  })
})

describe('hardening', () => {
  it('an unterminated quote is one explicit whole-file error naming the line it started on', () => {
    const rows = parseCsv('number,floor,type,rate\n101,1,"Standard,\n102,1,Standard,\n')
    const r = validateRoomRows(rows, opts())
    expect(r.valid).toEqual([])
    expect(r.errors).toEqual([{ line: 2, key: 'import.err.unterminatedQuote' }])
    const res = validateReservationRows(parseCsv('guest_name,phone,room,arrival,departure\n"Ada,0801,101,2026-12-20,2026-12-21'), ropts())
    expect(res.valid).toEqual([])
    expect(res.errors[0]).toMatchObject({ line: 2, key: 'import.err.unterminatedQuote' })
  })
  it('a balanced file has no unterminated flag', () => {
    expect(parseCsv('a,b\n"x",y').unterminatedLine).toBeUndefined()
  })
  it('reservation rows with extra non-empty columns are rejected like room rows', () => {
    const r = validateReservationRows(
      [rhead, ['A', '08012345678', '101', '2026-12-20', '2026-12-21', 'junk'], ['B', '08022222222', '102', '2026-12-20', '2026-12-21', '']],
      ropts(),
    )
    expect(r.errors).toEqual([{ line: 2, key: 'import.err.extraColumns' }])
    expect(r.valid.map((v) => v.line)).toEqual([3])
  })
  it('rejects a guest name over the limit but accepts one at the limit', () => {
    const r = validateReservationRows(
      [rhead,
        ['A'.repeat(MAX_GUEST_NAME + 1), '08012345678', '101', '2026-12-20', '2026-12-21'],
        ['A'.repeat(MAX_GUEST_NAME), '08022222222', '102', '2026-12-20', '2026-12-21']],
      ropts(),
    )
    expect(r.errors).toEqual([{ line: 2, key: 'import.err.nameLong', params: { max: MAX_GUEST_NAME } }])
    expect(r.valid.map((v) => v.line)).toEqual([3])
  })
  it('exports a 1 MB character cap and the 80 character name cap', () => {
    expect(MAX_IMPORT_CHARS).toBe(1024 * 1024)
    expect(MAX_GUEST_NAME).toBe(80)
  })
})
