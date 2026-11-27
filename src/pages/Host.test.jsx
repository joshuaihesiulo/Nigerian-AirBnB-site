import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'

const h = vi.hoisted(() => ({ waitUntilReady: null }))

vi.mock('../os/preload.js', () => ({ waitUntilReady: (...a) => h.waitUntilReady(...a) }))
vi.mock('../os/index.jsx', () => ({ default: () => null }))

import Host from './Host.jsx'

function renderHost() {
  return render(
    <MemoryRouter initialEntries={['/host']}>
      <Routes>
        <Route path="/host" element={<Host />} />
        <Route path="/host/os/*" element={<p>OS mounted</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  h.waitUntilReady = vi.fn(() => Promise.resolve())
  window.matchMedia = vi.fn((q) => ({
    matches: q.includes('prefers-reduced-motion'),
    media: q,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
})

afterEach(() => {
  delete window.matchMedia
})

describe('Host page', () => {
  it('shows the pitch and the Open Hotel OS button', () => {
    renderHost()
    expect(screen.getByRole('heading', { name: 'Run your hotel from one screen' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Open Hotel OS' })).toBeInTheDocument()
    expect(h.waitUntilReady).not.toHaveBeenCalled()
  })

  it('clicking Open Hotel OS loads the OS module, waits for readiness and navigates', async () => {
    let resolve
    h.waitUntilReady = vi.fn(() => new Promise((r) => (resolve = r)))
    renderHost()
    fireEvent.click(screen.getByRole('button', { name: 'Open Hotel OS' }))
    expect(screen.getByRole('status')).toBeInTheDocument()
    await waitFor(() => expect(h.waitUntilReady).toHaveBeenCalledTimes(1))
    expect(screen.queryByText('OS mounted')).toBeNull()
    resolve()
    expect(await screen.findByText('OS mounted')).toBeInTheDocument()
  })

  it('still opens the OS if the readiness check fails', async () => {
    h.waitUntilReady = vi.fn(() => Promise.reject(new Error('boom')))
    renderHost()
    fireEvent.click(screen.getByRole('button', { name: 'Open Hotel OS' }))
    expect(await screen.findByText('OS mounted')).toBeInTheDocument()
  })
})
