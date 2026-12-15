import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { ConsentNotice, CONSENT_VERSION } from './ConsentNotice'

describe('ConsentNotice', () => {
  it('shows the notice text and one unchecked checkbox labelled Guest agrees', () => {
    render(<ConsentNotice checked={false} onChange={() => {}} />)
    expect(
      screen.getByText(
        'We record your name, phone and the details on this form to register your stay, as the law requires. We keep them safe and do not share them for marketing.',
      ),
    ).toBeInTheDocument()
    const box = screen.getByRole('checkbox', { name: 'Guest agrees' })
    expect(box).not.toBeChecked()
    expect(screen.getAllByRole('checkbox')).toHaveLength(1)
  })

  it('reports the new value when ticked', () => {
    const onChange = vi.fn()
    render(<ConsentNotice checked={false} onChange={onChange} />)
    fireEvent.click(screen.getByRole('checkbox', { name: 'Guest agrees' }))
    expect(onChange).toHaveBeenCalledWith(true)
  })

  it('reflects the checked prop and the consent version is 1', () => {
    render(<ConsentNotice checked onChange={() => {}} />)
    expect(screen.getByRole('checkbox', { name: 'Guest agrees' })).toBeChecked()
    expect(CONSENT_VERSION).toBe(1)
  })

  it('has a tap target of at least 44px', () => {
    render(<ConsentNotice checked={false} onChange={() => {}} />)
    expect(screen.getByText('Guest agrees').closest('label').className).toContain('min-h-[44px]')
  })
})
