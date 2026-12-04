const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

/**
 * Pilot metrics for the whole hotel, summed across devices and days. There is no
 * staff id in the input and none in the output: numbers are never about one person.
 */
export function metricsSummary(docs) {
  const list = Array.isArray(docs) ? docs : []
  let checkIns = 0
  let checkInMs = 0
  let offlineMs = 0
  let offlineSpells = 0
  let opens = 0
  const days = new Set()
  for (const d of list) {
    if (!d) continue
    if (d.day) days.add(d.day)
    checkIns += num(d.checkIns)
    checkInMs += num(d.checkInMsTotal)
    offlineMs += num(d.offlineMs)
    offlineSpells += num(d.offlineSpells)
    opens += num(d.hotelNowOpens)
  }
  return {
    checkIns,
    avgCheckInSeconds: checkIns > 0 ? Math.round(checkInMs / checkIns / 1000) : null,
    offlineMinutes: Math.round(offlineMs / 60000),
    offlineSpells,
    hotelNowOpensPerDay: days.size > 0 ? Math.round((opens / days.size) * 10) / 10 : 0,
    days: days.size,
  }
}
