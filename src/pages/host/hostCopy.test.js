import { describe, it, expect } from 'vitest'
import { COPY } from './hostCopy.js'

function flattenCopy(v) {
  if (typeof v === 'string') return [v]
  if (Array.isArray(v)) return v.flatMap(flattenCopy)
  if (v && typeof v === 'object') return Object.values(v).flatMap(flattenCopy)
  return []
}

describe('host landing copy', () => {
  const all = flattenCopy(COPY)

  it('keeps the agreed headline and buttons', () => {
    expect(COPY.hero.title).toBe('Run your hotel from one screen')
    expect(COPY.hero.open).toBe('Open Hotel OS')
    expect(COPY.closing.open).toBe('Open Hotel OS')
  })

  it('has the expected shape', () => {
    expect(COPY.days.steps).toHaveLength(4)
    expect(COPY.owner.items).toHaveLength(4)
    for (const k of ['money', 'offline', 'privacy']) {
      expect(COPY[k].items.length).toBeGreaterThan(0)
    }
    expect(all.length).toBeGreaterThan(20)
  })

  it('names the honest offline status', () => {
    expect(flattenCopy(COPY.offline).join(' ')).toContain('Saved on this phone')
  })

  it('invents no facts: no digits, percentages, fee talk or banned claims', () => {
    for (const s of all) {
      expect(s, s).not.toMatch(/\d/)
      expect(s, s).not.toMatch(/\b(AI|WhatsApp|encrypt\w*|testimonial\w*|predict\w*|guarantee\w*)\b/i)
      expect(s, s).not.toContain('%')
      expect(s.toLowerCase(), s).not.toContain('fee')
      expect(s.toLowerCase(), s).not.toContain('commission')
    }
  })
})
