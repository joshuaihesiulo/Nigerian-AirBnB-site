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

const isCount = (n) => Number.isInteger(n) && n >= 0

/**
 * Stays that reached the system compared with the paper register, for paper checks on or
 * after fromDay (YYYY-MM-DD). Accepts an array or the { [day]: doc } map. percent is null
 * when there are no paper guests to compare with, never NaN.
 */
export function staysEntered(paperChecks, fromDay) {
  const list = Array.isArray(paperChecks) ? paperChecks : Object.values(paperChecks ?? {})
  let paperGuests = 0
  let systemGuests = 0
  let checks = 0
  for (const c of list) {
    if (!c || typeof c.day !== 'string' || c.day < fromDay) continue
    if (!isCount(c.paperGuests) || !isCount(c.systemGuests)) continue
    paperGuests += c.paperGuests
    systemGuests += c.systemGuests
    checks += 1
  }
  const percent = paperGuests > 0 ? Math.round((systemGuests / paperGuests) * 100) : null
  return { percent, paperGuests, systemGuests, checks }
}
