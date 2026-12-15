import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const h = vi.hoisted(() => ({ session: null, start: vi.fn(async () => {}) }))
vi.mock('../state/SessionContext', () => ({ useSession: () => h.session }))

import { MorePage } from './MorePage'
import { MORE_LINKS } from './moreLinks'
import { t } from '../i18n/t'

const view = () => render(<MemoryRouter><MorePage /></MemoryRouter>)

beforeEach(() => {
  h.start.mockClear()
  h.session = { staff: { id: 's', role: 'owner' }, practice: false, startPractice: h.start, resetPractice: vi.fn() }
})

describe('MorePage practice entry', () => {
  it('starts practice only after the confirm sheet', async () => {
    view()
    fireEvent.click(screen.getByRole('button', { name: 'Practice mode' }))
    expect(h.start).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Start practice' }))
    await waitFor(() => expect(h.start).toHaveBeenCalledTimes(1))
  })

  it('offers reset instead of start while practising', () => {
    h.session = { ...h.session, practice: true }
    view()
    expect(screen.getByRole('button', { name: 'Reset practice' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Practice mode' })).toBeNull()
  })
})

describe('MorePage', () => {
  it('lists every MORE_LINKS entry for an owner', () => {
    view()
    for (const l of MORE_LINKS) expect(screen.getByRole('link', { name: t(l.labelKey) })).toBeInTheDocument()
  })

  it('hides role-restricted links from reception and shows the empty text', () => {
    h.session = { ...h.session, staff: { id: 's', role: 'reception' } }
    view()
    for (const l of MORE_LINKS.filter((x) => x.roles && !x.roles.includes('reception'))) {
      expect(screen.queryByRole('link', { name: t(l.labelKey) })).toBeNull()
    }
    expect(screen.getByRole('link', { name: 'Shift' })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Insights' })).toBeNull()
    expect(screen.queryByRole('link', { name: 'Attention' })).toBeNull()
  })

  it('shows Insights and Attention to a manager', () => {
    h.session = { ...h.session, staff: { id: 's', role: 'manager' } }
    view()
    expect(screen.getByRole('link', { name: 'Insights' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Attention' })).toBeInTheDocument()
  })

  it('shows the setup guide, staff and import links to a manager and hides them from reception', () => {
    h.session = { ...h.session, staff: { id: 's', role: 'manager' } }
    const { unmount } = view()
    for (const name of ['Setup guide', 'Staff and PINs', 'Import rooms', 'Import reservations']) {
      expect(screen.getByRole('link', { name })).toBeInTheDocument()
    }
    expect(screen.getByRole('link', { name: 'Import rooms' }).getAttribute('href')).toBe('/import/rooms')
    unmount()
    h.session = { ...h.session, staff: { id: 's', role: 'reception' } }
    view()
    for (const name of ['Setup guide', 'Staff and PINs', 'Import rooms', 'Import reservations']) {
      expect(screen.queryByRole('link', { name })).toBeNull()
    }
  })
})
