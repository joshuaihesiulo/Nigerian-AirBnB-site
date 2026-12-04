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
    expect(screen.getByText(/never charged/)).toBeInTheDocument()
    expect(screen.getByText(/90 days notice/)).toBeInTheDocument()
  })

  it('Print calls window.print', () => {
    const spy = vi.spyOn(window, 'print').mockImplementation(() => {})
    render(<PromisesPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Print' }))
    expect(spy).toHaveBeenCalledTimes(1)
  })
})
