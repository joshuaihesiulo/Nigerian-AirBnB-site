import { describe, it, expect } from 'vitest'
import { roomsCol, devicesDoc, hotelDoc, roomTypesCol, staffCol, ledgerCol } from './refs'

describe('refs', () => {
  it('builds paths under hotels/{id}', () => {
    expect(hotelDoc('h1').path).toBe('hotels/h1')
    expect(roomsCol('h1').path).toBe('hotels/h1/rooms')
    expect(roomTypesCol('h1').path).toBe('hotels/h1/roomTypes')
    expect(staffCol('h1').path).toBe('hotels/h1/staff')
    expect(ledgerCol('h1').path).toBe('hotels/h1/ledger')
    expect(devicesDoc('h1', 'u9').path).toBe('hotels/h1/devices/u9')
  })
})
