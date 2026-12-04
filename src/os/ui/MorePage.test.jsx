import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const h = vi.hoisted(() => ({ session: null }))
vi.mock('../state/SessionContext', () => ({ useSession: () => h.session }))

import { MorePage } from './MorePage'
import { MORE_LINKS } from './moreLinks'
import { t } from '../i18n/t'

const view = () => render(<MemoryRouter><MorePage /></MemoryRouter>)

beforeEach(() => {
  h.session = { staff: { id: 's', role: 'owner' } }
})

describe('MorePage', () => {
  it('lists every MORE_LINKS entry for an owner', () => {
    view()
    for (const l of MORE_LINKS) expect(screen.getByRole('link', { name: t(l.labelKey) })).toBeInTheDocument()
  })

  it('hides role-restricted links from reception and shows the empty text', () => {
    h.session = { staff: { id: 's', role: 'reception' } }
    view()
    for (const l of MORE_LINKS.filter((x) => x.roles && !x.roles.includes('reception'))) {
      expect(screen.queryByRole('link', { name: t(l.labelKey) })).toBeNull()
    }
    expect(screen.queryByRole('link')).toBeNull()
    expect(screen.getByText('Nothing else here yet.')).toBeInTheDocument()
  })
})
