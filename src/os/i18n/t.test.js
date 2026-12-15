import { describe, it, expect, vi, afterEach } from 'vitest'
import { t } from './t'

afterEach(() => vi.restoreAllMocks())

describe('t', () => {
  it('returns the english string for a known key', () => {
    expect(t('signIn.title')).toBe('Sign in this device')
  })

  it('fills {vars}', () => {
    expect(t('pin.locked', { seconds: 42 })).toContain('42')
  })

  it('returns the key and warns in dev for an unknown key', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(t('no.such.key')).toBe('no.such.key')
    expect(warn).toHaveBeenCalled()
  })
})
