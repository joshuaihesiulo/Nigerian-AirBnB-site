import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { DEFAULT_SETTINGS } from '../domain/settings'

const h = vi.hoisted(() => ({ session: null, save: vi.fn() }))

vi.mock('../state/SessionContext', () => ({ useSession: () => h.session }))
vi.mock('../firebase/client', () => ({ auth: { currentUser: { uid: 'dev1' } } }))
vi.mock('../state/useHotel', () => ({ useHotel: () => ({ hotel: null, settings: DEFAULT_SETTINGS, loading: false }) }))
vi.mock('../state/settingsActions', () => ({ saveSettings: (...a) => h.save(...a) }))

import { SettingsPage } from './SettingsPage'

beforeEach(() => {
  h.save.mockReset()
  h.save.mockImplementation(() => ({ committed: new Promise(() => {}) }))
  h.session = { hotelId: 'h1', deviceRole: 'owner', staff: { id: 's', role: 'owner' } }
})

describe('SettingsPage', () => {
  it('saves a new required registration field', () => {
    render(<SettingsPage />)
    fireEvent.click(screen.getByRole('button', { name: 'Add field' }))
    const labels = screen.getAllByLabelText('Field label')
    fireEvent.change(labels[labels.length - 1], { target: { value: 'Vehicle plate' } })
    const required = screen.getAllByLabelText('Required')
    fireEvent.click(required[required.length - 1])
    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }))
    expect(h.save).toHaveBeenCalledTimes(1)
    const [hotelId, saved, who] = h.save.mock.calls[0]
    expect(hotelId).toBe('h1')
    expect(who).toEqual({ staffId: 's', deviceId: 'dev1' })
    expect(saved.registrationFields.at(-1)).toMatchObject({ label: 'Vehicle plate', required: true })
    expect(screen.getByRole('status')).toHaveTextContent('Saved on this phone')
  })

  it('rejects a threshold of abc and saves nothing', () => {
    render(<SettingsPage />)
    fireEvent.change(screen.getByLabelText(/Discounts above this amount/), { target: { value: 'abc' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }))
    expect(screen.getByRole('alert')).toHaveTextContent('Enter the threshold')
    expect(h.save).not.toHaveBeenCalled()
  })

  it('saves the threshold as kobo', () => {
    render(<SettingsPage />)
    fireEvent.change(screen.getByLabelText(/Discounts above this amount/), { target: { value: '7500' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save settings' }))
    expect(h.save.mock.calls[0][1].discountPinThresholdKobo).toBe(750000)
  })

  it('is read-only with an explanation on a device that cannot write settings', () => {
    h.session = { hotelId: 'h1', deviceRole: 'reception', staff: { id: 's', role: 'manager' } }
    render(<SettingsPage />)
    expect(screen.getByText(/Only the owner device can change settings/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Save settings' })).toBeNull()
    expect(screen.getByLabelText(/Discounts above this amount/)).toBeDisabled()
  })
})
