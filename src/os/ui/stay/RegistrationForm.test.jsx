import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { RegistrationForm } from './RegistrationForm'
import { DEFAULT_SETTINGS } from '../../domain/settings'

const FIELDS = DEFAULT_SETTINGS.registrationFields

describe('RegistrationForm', () => {
  it('does not repeat name and phone, which the sheet asks for itself', () => {
    render(<RegistrationForm fields={FIELDS} values={{}} onChange={() => {}} />)
    expect(screen.queryByLabelText(/Full name/)).toBeNull()
    expect(screen.queryByLabelText(/Phone number/)).toBeNull()
  })

  it('is collapsed by default when nothing extra is required, and Fill in now opens it', () => {
    render(<RegistrationForm fields={FIELDS} values={{}} onChange={() => {}} />)
    expect(screen.queryByLabelText('Address')).toBeNull()
    const toggle = screen.getByRole('button', { name: 'Fill in now' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(toggle)
    expect(screen.getByLabelText('Address')).toBeInTheDocument()
    expect(screen.getByLabelText('State of origin')).toBeInTheDocument()
    expect(screen.getByLabelText('Next of kin')).toBeInTheDocument()
    expect(screen.getByLabelText('Purpose of visit')).toBeInTheDocument()
  })

  it('Complete later collapses the fields again and keeps what was typed', () => {
    const onChange = vi.fn()
    render(<RegistrationForm fields={FIELDS} values={{ address: '12 Marina' }} onChange={onChange} />)
    fireEvent.click(screen.getByRole('button', { name: 'Fill in now' }))
    expect(screen.getByLabelText('Address')).toHaveValue('12 Marina')
    fireEvent.click(screen.getByRole('button', { name: 'Complete later' }))
    expect(screen.queryByLabelText('Address')).toBeNull()
  })

  it('reports field changes by key', () => {
    const onChange = vi.fn()
    render(<RegistrationForm fields={FIELDS} values={{}} onChange={onChange} />)
    fireEvent.click(screen.getByRole('button', { name: 'Fill in now' }))
    fireEvent.change(screen.getByLabelText('Address'), { target: { value: '5 Allen Ave' } })
    expect(onChange).toHaveBeenCalledWith('address', '5 Allen Ave')
  })

  it('stays open, with no collapse button, when the hotel requires an extra field', () => {
    const fields = FIELDS.map((f) => (f.key === 'address' ? { ...f, required: true } : f))
    render(<RegistrationForm fields={fields} values={{}} onChange={() => {}} />)
    expect(screen.queryByRole('button', { name: 'Complete later' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Fill in now' })).toBeNull()
    const input = screen.getByLabelText(/Address/)
    expect(input).toBeRequired()
    expect(screen.getByText('(required)')).toBeInTheDocument()
  })

  it('toggle button is at least 44px tall', () => {
    render(<RegistrationForm fields={FIELDS} values={{}} onChange={() => {}} />)
    expect(screen.getByRole('button', { name: 'Fill in now' }).className).toContain('min-h-[44px]')
  })
})
