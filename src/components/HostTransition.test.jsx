import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, act } from '@testing-library/react'
import HostTransition from './HostTransition.jsx'

function setReducedMotion(reduced) {
  window.matchMedia = vi.fn((q) => ({
    matches: reduced && q.includes('prefers-reduced-motion'),
    media: q,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
  }))
}

beforeEach(() => {
  vi.useFakeTimers()
  setReducedMotion(false)
})

afterEach(() => {
  vi.useRealTimers()
  delete window.matchMedia
})

describe('HostTransition', () => {
  it('stays visible while not ready, even long past minMs', () => {
    const onDone = vi.fn()
    render(<HostTransition ready={false} onDone={onDone} />)
    act(() => vi.advanceTimersByTime(10000))
    expect(screen.getByRole('status')).toBeInTheDocument()
    expect(screen.getByText('Solace')).toBeInTheDocument()
    expect(onDone).not.toHaveBeenCalled()
  })

  it('when ready before minMs, waits for minMs and then calls onDone once', () => {
    const onDone = vi.fn()
    const { rerender } = render(<HostTransition ready={false} minMs={1400} onDone={onDone} />)
    rerender(<HostTransition ready minMs={1400} onDone={onDone} />)
    act(() => vi.advanceTimersByTime(1300))
    expect(onDone).not.toHaveBeenCalled()
    expect(screen.getByRole('status')).toBeInTheDocument()
    // minMs passes, then the short exit animation runs.
    act(() => vi.advanceTimersByTime(200))
    act(() => vi.advanceTimersByTime(1000))
    expect(onDone).toHaveBeenCalledTimes(1)
    rerender(<HostTransition ready minMs={1400} onDone={onDone} />)
    act(() => vi.advanceTimersByTime(5000))
    expect(onDone).toHaveBeenCalledTimes(1)
  })

  it('when ready after minMs, calls onDone after ready', () => {
    const onDone = vi.fn()
    const { rerender } = render(<HostTransition ready={false} onDone={onDone} />)
    act(() => vi.advanceTimersByTime(3000))
    expect(onDone).not.toHaveBeenCalled()
    rerender(<HostTransition ready onDone={onDone} />)
    act(() => vi.advanceTimersByTime(1000))
    expect(onDone).toHaveBeenCalledTimes(1)
  })

  it('with prefers-reduced-motion, onDone fires as soon as ready is true', () => {
    setReducedMotion(true)
    const onDone = vi.fn()
    const { rerender } = render(<HostTransition ready={false} onDone={onDone} />)
    expect(onDone).not.toHaveBeenCalled()
    rerender(<HostTransition ready onDone={onDone} />)
    expect(onDone).toHaveBeenCalledTimes(1)
  })

  it('works when matchMedia is missing', () => {
    delete window.matchMedia
    const onDone = vi.fn()
    render(<HostTransition ready={false} onDone={onDone} />)
    expect(screen.getByRole('status')).toHaveAccessibleName('Opening Hotel OS')
  })
})
