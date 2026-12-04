// Practice mode runs on a second hotel id, "<hotelId>__practiceN", so data cannot mix by construction.
export const PRACTICE_RE = /__practice\d*$/

export function practiceIdFor(hotelId, gen = 1) {
  return `${hotelId}__practice${gen}`
}

export function isPracticeId(id) {
  return typeof id === 'string' && PRACTICE_RE.test(id)
}

export function baseHotelId(id) {
  return typeof id === 'string' ? id.replace(PRACTICE_RE, '') : id
}
