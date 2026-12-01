import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { StayPagePlaceholder } from './StayPagePlaceholder'

// Replaced by the real stay page in Plan 2 Task 8.
describe('StayPagePlaceholder', () => {
  it('shows a heading with the booking id from the route', () => {
    render(
      <MemoryRouter initialEntries={['/host/os/stay/abc123']}>
        <Routes>
          <Route path="/host/os/stay/:bookingId" element={<StayPagePlaceholder />} />
        </Routes>
      </MemoryRouter>,
    )
    expect(screen.getByRole('heading', { name: 'Booking abc123' })).toBeInTheDocument()
  })
})
