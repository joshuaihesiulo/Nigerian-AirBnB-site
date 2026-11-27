import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import Navbar from './Navbar.jsx'

describe('Navbar', () => {
  it('every Become a host link points to /host', () => {
    render(
      <MemoryRouter>
        <Navbar />
      </MemoryRouter>,
    )
    const links = screen.getAllByRole('link', { name: 'Become a host', hidden: true })
    expect(links.length).toBeGreaterThan(0)
    links.forEach((a) => expect(a).toHaveAttribute('href', '/host'))
  })
})
