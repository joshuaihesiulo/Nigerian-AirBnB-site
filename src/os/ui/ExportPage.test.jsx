import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

const h = vi.hoisted(() => ({ role: 'owner', read: vi.fn(), zip: vi.fn() }))

vi.mock('../state/SessionContext', () => ({ useSession: () => ({ hotelId: 'h1', staff: { id: 's', role: h.role } }) }))
vi.mock('../state/exportActions', () => ({ readAllForExport: (...a) => h.read(...a), downloadZip: (...a) => h.zip(...a) }))

import { ExportPage } from './ExportPage'
import { lagosToday } from '../domain/dates'

const data = { hotel: { name: 'H' }, settings: { registrationFields: [] }, rooms: [], bookings: [], guests: [], ledger: [], audit: [] }

beforeEach(() => {
  h.role = 'owner'
  h.read.mockReset()
  h.zip.mockReset()
  h.read.mockResolvedValue(data)
})

describe('ExportPage', () => {
  it('exports the eight files in one download and says it works offline', async () => {
    render(<ExportPage />)
    expect(screen.getByText('Works offline from this device')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Export everything' }))
    await waitFor(() => expect(h.zip).toHaveBeenCalledTimes(1))
    const [files, name] = h.zip.mock.calls[0]
    expect(files.map((f) => f.name)).toEqual([
      'README.txt', 'rooms.csv', 'guests.csv', 'bookings.csv', 'folio_lines.csv', 'payments.csv', 'audit.csv', 'guest_register.html',
    ])
    expect(name).toBe(`hotel-export-h1-${lagosToday()}.zip`)
  })

  it('a read failure shows an alert and downloads nothing', async () => {
    h.read.mockRejectedValue(new Error('x'))
    render(<ExportPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Export everything' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(h.zip).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Export everything' })).not.toBeDisabled()
  })

  it('disables the button while busy', async () => {
    h.read.mockReturnValue(new Promise(() => {}))
    render(<ExportPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Export everything' }))
    expect(await screen.findByRole('button', { name: 'Preparing export' })).toBeDisabled()
    expect(h.read).toHaveBeenCalledTimes(1)
  })

  it('is for managers only', () => {
    h.role = 'reception'
    render(<ExportPage />)
    expect(screen.getByText('Only a manager or owner can open this page.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Export everything' })).toBeNull()
  })
})
