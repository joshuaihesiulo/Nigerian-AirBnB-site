const MS_DAY = 86400000

function toUtc(date) {
  const [y, m, d] = date.split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}

function fromUtc(ms) {
  return new Date(ms).toISOString().slice(0, 10)
}

export function lagosToday(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(now)
}

// Lagos is UTC+1 all year, so a Lagos day starts at 00:00 +01:00.
export function lagosDayStartMs(day) {
  return Date.parse(`${day}T00:00:00+01:00`)
}

export function lagosDayEndMs(day) {
  return lagosDayStartMs(day) + MS_DAY
}

export function addDays(date, n) {
  return fromUtc(toUtc(date) + n * MS_DAY)
}

export function nightsBetween(arrival, departure) {
  const n = Math.round((toUtc(departure) - toUtc(arrival)) / MS_DAY)
  return n > 0 ? n : 0
}

export function eachNight(arrival, departure) {
  const out = []
  const n = nightsBetween(arrival, departure)
  for (let i = 0; i < n; i++) out.push(addDays(arrival, i))
  return out
}
