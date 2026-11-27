import { describe, it, expect, beforeEach } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import { SyncBar } from './SyncBar'
import { reportSnapshot, reportListenerError, resetSyncStore } from '../state/useSyncStatus'

beforeEach(() => {
  resetSyncStore()
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => true })
})

describe('SyncBar', () => {
  it('announces the honest label as text in a polite status region', () => {
    render(<SyncBar />)
    const bar = screen.getByRole('status')
    expect(bar).toHaveAttribute('aria-live', 'polite')
    expect(bar).toHaveTextContent('Saved on this phone')
    expect(bar).toHaveAttribute('data-state', 'offline')
  })

  it('shows waiting changes', () => {
    render(<SyncBar />)
    act(() => reportSnapshot('rooms', { fromCache: false, hasPendingWrites: true, pendingDocs: 3 }))
    expect(screen.getByRole('status')).toHaveTextContent('3 changes waiting')
  })

  it('shows the no-access text when a listener is denied', () => {
    render(<SyncBar />)
    act(() => reportListenerError('rooms', 'permission-denied'))
    const bar = screen.getByRole('status')
    expect(bar).toHaveTextContent('This device cannot reach the hotel data')
    expect(bar).toHaveAttribute('data-state', 'error')
  })
})
