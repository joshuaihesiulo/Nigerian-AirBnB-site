import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, act } from '@testing-library/react'

const h = vi.hoisted(() => ({
  session: null,
  rooms: { rooms: [], loading: false, fromCache: false },
  types: { types: [], loading: false },
  importRooms: vi.fn(),
}))

vi.mock('../firebase/client', () => ({ db: {}, auth: { currentUser: { uid: 'dev1' } } }))
vi.mock('../state/SessionContext', () => ({ useSession: () => h.session }))
vi.mock('../state/useRooms', () => ({ useRooms: () => h.rooms }))
vi.mock('../state/useRoomTypes', () => ({ useRoomTypes: () => h.types }))
vi.mock('../state/importActions', () => ({ importRooms: (...a) => h.importRooms(...a) }))

import { ImportRooms } from './ImportRooms'

const CSV = 'number,floor,type,rate\n201,2,Standard,\n202,2,Suite,60000\n201,2,Standard,\nx/y,2,Standard,\n'

beforeEach(() => {
  h.importRooms.mockReset().mockImplementation(async (_h, rows) => ({
    id: null, created: rows.length, committed: Promise.resolve({ savedRooms: rows.length, failedRooms: 0 }),
  }))
  h.session = { hotelId: 'h1', deviceRole: 'owner', staff: { id: 'own', name: 'Ola', role: 'owner' } }
  h.types = { types: [{ id: 'std', name: 'Standard', rateKobo: 2500000, capacity: 2 }], loading: false }
  h.rooms = { rooms: [{ id: '101', number: '101' }], loading: false, fromCache: false }
})

const paste = (text) => fireEvent.change(screen.getByLabelText('Or paste the rows here'), { target: { value: text } })
const check = () => fireEvent.click(screen.getByRole('button', { name: 'Check the file' }))

describe('ImportRooms', () => {
  it('reception staff see a refusal and nothing else', () => {
    h.session = { hotelId: 'h1', deviceRole: 'owner', staff: { id: 'r', name: 'Ada', role: 'reception' } }
    render(<ImportRooms />)
    expect(screen.getByText('Only a manager or owner can import rooms.')).toBeInTheDocument()
    expect(screen.queryByLabelText('Or paste the rows here')).toBeNull()
  })
  it('a manager on a non-owner device is told to use the owner device, with no import controls', () => {
    h.session = { hotelId: 'h1', deviceRole: 'reception', staff: { id: 'm', name: 'Mo', role: 'manager' } }
    render(<ImportRooms />)
    expect(screen.getByText(/use the owner device/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Check the file' })).toBeNull()
  })
  it('previews rows with an error text per bad row and writes nothing until confirmed', () => {
    render(<ImportRooms />)
    paste(CSV)
    check()
    expect(screen.getByText(/2 rooms ready/i)).toBeInTheDocument()
    expect(screen.getByText(/2 rows have problems/i)).toBeInTheDocument()
    expect(screen.getByText(/Row 4: .*listed twice/i)).toBeInTheDocument()
    expect(screen.getByText(/Row 5: .*room number/i)).toBeInTheDocument()
    expect(h.importRooms).not.toHaveBeenCalled()
  })
  it('confirm writes only the valid rows, once, even on a double click, and then clears the rows', async () => {
    render(<ImportRooms />)
    paste(CSV)
    check()
    const btn = screen.getByRole('button', { name: 'Import 2 rooms' })
    await act(async () => {
      fireEvent.click(btn)
      fireEvent.click(btn)
    })
    expect(h.importRooms).toHaveBeenCalledTimes(1)
    const [hotel, rows, ctx] = h.importRooms.mock.calls[0]
    expect(hotel).toBe('h1')
    expect(rows.map((r) => r.number)).toEqual(['201', '202'])
    expect(ctx).toMatchObject({ staffId: 'own', deviceId: 'dev1' })
    expect(await screen.findByText(/2 rooms saved/i)).toBeInTheDocument()
    expect(screen.getByLabelText('Or paste the rows here')).toHaveValue('')
    expect(screen.queryByRole('button', { name: /Import \d+ rooms/ })).toBeNull()
  })
  it('says Saved on this phone before the server answers', async () => {
    h.importRooms.mockImplementation(async (_h, rows) => ({ id: null, created: rows.length, committed: new Promise(() => {}) }))
    render(<ImportRooms />)
    paste(CSV)
    check()
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Import 2 rooms' })))
    expect(screen.getByText('Saved on this phone')).toBeInTheDocument()
    expect(screen.queryByText(/rooms saved/i)).toBeNull()
  })
  it('reports a partly failed import in numbers', async () => {
    h.importRooms.mockImplementation(async () => ({ id: null, created: 2, committed: Promise.resolve({ savedRooms: 1, failedRooms: 1 }) }))
    render(<ImportRooms />)
    paste(CSV)
    check()
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Import 2 rooms' })))
    expect(await screen.findByRole('alert')).toHaveTextContent(/1 room did not save/i)
  })
  it('does not allow confirming until the server has confirmed the room list', () => {
    h.rooms = { rooms: [], loading: false, fromCache: true }
    render(<ImportRooms />)
    expect(screen.getByText(/needs the internet/i)).toBeInTheDocument()
    paste(CSV)
    expect(screen.getByRole('button', { name: 'Check the file' })).toBeDisabled()
    expect(screen.queryByRole('button', { name: /Import \d+ rooms/ })).toBeNull()
  })
  it('throws away a preview made against an older room list (stale-preview case: cache only, then server, then another device adds a room)', () => {
    h.rooms = { rooms: [], loading: false, fromCache: true }
    const { rerender } = render(<ImportRooms />)
    h.rooms = { rooms: [], loading: false, fromCache: false }
    rerender(<ImportRooms />)
    paste(CSV)
    check()
    expect(screen.getByRole('button', { name: 'Import 2 rooms' })).toBeInTheDocument()
    // Another device adds room 201 before this one confirms.
    h.rooms = { rooms: [{ id: '201', number: '201' }], loading: false, fromCache: false }
    rerender(<ImportRooms />)
    expect(screen.queryByRole('button', { name: /Import \d+ rooms/ })).toBeNull()
    expect(h.importRooms).not.toHaveBeenCalled()
    check()
    expect(screen.getByRole('button', { name: 'Import 1 room' })).toBeInTheDocument()
  })
  it('is blocked in practice mode', () => {
    h.session = { ...h.session, practice: true }
    render(<ImportRooms />)
    expect(screen.getByText(/not available in practice mode/i)).toBeInTheDocument()
    expect(screen.queryByLabelText('Or paste the rows here')).toBeNull()
  })
  it('refuses pasted text over 1 MB without making a preview', () => {
    render(<ImportRooms />)
    paste('x'.repeat(1024 * 1024 + 1))
    check()
    expect(screen.getByText(/too big/i)).toBeInTheDocument()
    expect(screen.queryByText(/rooms? ready/i)).toBeNull()
  })
  it('says no rooms were written when the new room types did not save', async () => {
    h.importRooms.mockImplementation(async () => ({
      id: 'imp1', created: 2, committed: Promise.resolve({ savedRooms: 0, failedRooms: 2, savedTypes: 0, failedTypes: 1 }),
    }))
    render(<ImportRooms />)
    paste(CSV)
    check()
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Import 2 rooms' })))
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(/1 room type did not save/i)
    expect(alert).toHaveTextContent(/no rooms were written/i)
  })
  it('rejects a file over 500 rows with one clear message and no import button', () => {
    render(<ImportRooms />)
    paste('number,floor,type,rate\n' + Array.from({ length: 501 }, (_, i) => `R${i},1,Standard,`).join('\n'))
    check()
    expect(screen.getByText(/more than 500 rows/i)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Import \d+ rooms/ })).toBeNull()
  })
  it('reads a chosen file', async () => {
    render(<ImportRooms />)
    const file = { name: 'rooms.csv', size: 40, text: async () => 'number,floor,type,rate\n301,3,Standard,\n' }
    await act(async () => fireEvent.change(screen.getByLabelText('Choose a CSV file'), { target: { files: [file] } }))
    check()
    expect(screen.getByRole('button', { name: 'Import 1 room' })).toBeInTheDocument()
  })
  it('offers a template with only the header row', () => {
    render(<ImportRooms />)
    const link = screen.getByRole('link', { name: 'Download a blank template' })
    expect(link).toHaveAttribute('download', 'rooms-template.csv')
    expect(decodeURIComponent(link.getAttribute('href'))).toContain('number,floor,type,rate')
  })
})
