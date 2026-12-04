import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'

const h = vi.hoisted(() => ({ session: { practice: false, endPractice: vi.fn() } }))
vi.mock('../state/SessionContext', () => ({ useSession: () => h.session }))

import { PracticeBanner } from './PracticeBanner'

beforeEach(() => {
  h.session = { practice: false, endPractice: vi.fn() }
})

describe('PracticeBanner', () => {
  it('is absent normally', () => {
    const { container } = render(<PracticeBanner />)
    expect(container).toBeEmptyDOMElement()
  })

  it('shows the text and an Exit button while practising', () => {
    h.session = { practice: true, endPractice: vi.fn() }
    render(<PracticeBanner />)
    expect(screen.getByText('Practice mode')).toBeInTheDocument()
    expect(screen.getByText(/Nothing here is real/)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Exit practice' }))
    expect(h.session.endPractice).toHaveBeenCalledTimes(1)
  })
})
