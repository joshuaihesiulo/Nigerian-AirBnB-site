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
    expect(screen.getAllByRole('button', { name: 'Open Hotel OS' })[0]).toBeInTheDocument()
    expect(h.waitUntilReady).not.toHaveBeenCalled()
  })

  it('clicking Open Hotel OS loads the OS module, waits for readiness and navigates', async () => {
    let resolve
    h.waitUntilReady = vi.fn(() => new Promise((r) => (resolve = r)))
    renderHost()
    fireEvent.click(screen.getAllByRole('button', { name: 'Open Hotel OS' })[0])
    expect(screen.getByRole('status')).toBeInTheDocument()
    await waitFor(() => expect(h.waitUntilReady).toHaveBeenCalledTimes(1))
    expect(screen.queryByText('OS mounted')).toBeNull()
    resolve()
    expect(await screen.findByText('OS mounted')).toBeInTheDocument()
  })

  it('still opens the OS if the readiness check fails', async () => {
    h.waitUntilReady = vi.fn(() => Promise.reject(new Error('boom')))
    renderHost()
    fireEvent.click(screen.getAllByRole('button', { name: 'Open Hotel OS' })[0])
    expect(await screen.findByText('OS mounted')).toBeInTheDocument()
  })

  it('has exactly one h1 and an ordered outline', () => {
    renderHost()
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getAllByRole('heading', { level: 2 }).length).toBeGreaterThanOrEqual(7)
  })

  it('says Saved on this phone in the offline section', () => {
    renderHost()
    expect(document.body.textContent).toContain('Saved on this phone')
  })

  it('clicking both Open buttons mounts only one transition', async () => {
    h.waitUntilReady = vi.fn(() => new Promise(() => {}))
    renderHost()
    const buttons = screen.getAllByRole('button', { name: 'Open Hotel OS' })
    expect(buttons).toHaveLength(2)
    fireEvent.click(buttons[0])
    fireEvent.click(buttons[1])
    expect(screen.getAllByRole('status')).toHaveLength(1)
  })

  it('shows no digit anywhere on the page', () => {
    renderHost()
    expect(document.body.textContent).not.toMatch(/\d/)
  })
})
