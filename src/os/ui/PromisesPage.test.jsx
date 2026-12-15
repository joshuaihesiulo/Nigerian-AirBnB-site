import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { PromisesPage } from './PromisesPage'

afterEach(() => vi.restoreAllMocks())

describe('PromisesPage', () => {
  it('renders exactly six commitments and the signature lines with no raw keys', () => {
    const { container } = render(<PromisesPage />)
    expect(screen.getAllByRole('listitem')).toHaveLength(6)
    expect(screen.getByText(/Hotel owner/)).toBeInTheDocument()
    expect(screen.getByText(/Founder/)).toBeInTheDocument()
    expect(screen.getByText(/Date/)).toBeInTheDocument()
    expect(container.textContent).not.toMatch(/promises\.|checklist\./)
  })

  it('states the key promises in plain words', () => {
    render(<PromisesPage />)
    expect(screen.getByText(/The pilot is free/)).toBeInTheDocument()
    expect(screen.getByText(/Cash you record is never charged/)).toBeInTheDocument()
    expect(screen.getByText(/90 days notice/)).toBeInTheDocument()
  })

  it('promises no fee mechanism that does not exist: no fee in the pilot, future fees agreed in writing', () => {
    render(<PromisesPage />)
    expect(screen.getByText(/There is no fee during the pilot/)).toBeInTheDocument()
    expect(screen.getByText(/agreed with you in writing first/)).toBeInTheDocument()
    expect(screen.queryByText(/A fee applies only to payments/)).toBeNull()
  })

  it('shows an on-screen draft warning until the fee wording is reviewed', () => {
    render(<PromisesPage />)
    expect(screen.getByRole('note')).toHaveTextContent(/waiting for legal review/)
  })

  it('Print calls window.print', () => {
    const spy = vi.spyOn(window, 'print').mockImplementation(() => {})
    render(<PromisesPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Print' }))
    expect(spy).toHaveBeenCalledTimes(1)
  })
})
