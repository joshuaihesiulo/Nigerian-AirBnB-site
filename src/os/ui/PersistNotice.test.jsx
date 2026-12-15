import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, waitFor, act } from '@testing-library/react'
import { PersistNotice } from './PersistNotice'
import { resetPersistRequest } from '../state/requestPersist'

const WARNING = /This browser may clear saved data when space runs low/

const original = Object.getOwnPropertyDescriptor(globalThis.navigator, 'storage')

function setStorage(value) {
  Object.defineProperty(globalThis.navigator, 'storage', { value, configurable: true })
}

// Let pending promise callbacks run inside act so React state updates land.
const flush = () => act(async () => {
  await Promise.resolve()
  await Promise.resolve()
  await Promise.resolve()
})

beforeEach(() => {
  resetPersistRequest()
})

afterEach(() => {
  if (original) Object.defineProperty(globalThis.navigator, 'storage', original)
  else delete globalThis.navigator.storage
})

describe('PersistNotice', () => {
  it('shows a one-line warning when persist() resolves false', async () => {
    const persist = vi.fn().mockResolvedValue(false)
    setStorage({ persist, persisted: vi.fn().mockResolvedValue(false) })
    render(<PersistNotice />)
    const note = await screen.findByText(WARNING)
    expect(note).toBeInTheDocument()
    // Colour is not the only signal: there is a text label too.
    expect(screen.getByText('Warning:')).toBeInTheDocument()
    expect(persist).toHaveBeenCalledTimes(1)
  })

  it('renders nothing when persist() resolves true', async () => {
    const persist = vi.fn().mockResolvedValue(true)
    setStorage({ persist, persisted: vi.fn().mockResolvedValue(false) })
    const { container } = render(<PersistNotice />)
    await waitFor(() => expect(persist).toHaveBeenCalledTimes(1))
    await flush()
    expect(container).toBeEmptyDOMElement()
  })

  it('skips persist() when storage is already persisted', async () => {
    const persist = vi.fn().mockResolvedValue(false)
    const persisted = vi.fn().mockResolvedValue(true)
    setStorage({ persist, persisted })
    const { container } = render(<PersistNotice />)
    await waitFor(() => expect(persisted).toHaveBeenCalledTimes(1))
    await flush()
    expect(persist).not.toHaveBeenCalled()
    expect(container).toBeEmptyDOMElement()
  })

  it('renders nothing when navigator.storage is missing', async () => {
    setStorage(undefined)
    const { container } = render(<PersistNotice />)
    await flush()
    expect(container).toBeEmptyDOMElement()
  })

  it('renders nothing when persist is missing', async () => {
    setStorage({})
    const { container } = render(<PersistNotice />)
    await flush()
    expect(container).toBeEmptyDOMElement()
  })

  it('renders nothing when persist() rejects', async () => {
    const persist = vi.fn().mockRejectedValue(new Error('nope'))
    setStorage({ persist })
    const { container } = render(<PersistNotice />)
    await waitFor(() => expect(persist).toHaveBeenCalledTimes(1))
    await flush()
    expect(container).toBeEmptyDOMElement()
  })

  it('renders nothing when persisted() rejects and does not crash', async () => {
    const persist = vi.fn().mockResolvedValue(true)
    setStorage({ persist, persisted: vi.fn().mockRejectedValue(new Error('nope')) })
    const { container } = render(<PersistNotice />)
    await flush()
    expect(container).toBeEmptyDOMElement()
  })

  it('calls persist() only once across re-renders and remounts', async () => {
    const persist = vi.fn().mockResolvedValue(false)
    setStorage({ persist })
    const { rerender, unmount } = render(<PersistNotice />)
    rerender(<PersistNotice />)
    rerender(<PersistNotice />)
    await screen.findByText(WARNING)
    unmount()
    render(<PersistNotice />)
    // A remount (for example after lock and unlock) reuses the first answer.
    await screen.findByText(WARNING)
    expect(persist).toHaveBeenCalledTimes(1)
  })
})
