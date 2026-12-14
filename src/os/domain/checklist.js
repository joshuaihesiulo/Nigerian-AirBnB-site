/** Pilot readiness checklist. Auto items are derived from the hotel's data, manual ones are ticked by the owner. */
export const CHECKLIST_ITEMS = [
  { key: 'rooms', labelKey: 'checklist.item.rooms', auto: true },
  { key: 'rates', labelKey: 'checklist.item.rates', auto: true },
  { key: 'fields', labelKey: 'checklist.item.fields', auto: true },
  { key: 'staff', labelKey: 'checklist.item.staff', auto: true },
  { key: 'devices', labelKey: 'checklist.item.devices', auto: true },
  { key: 'testCheckIn', labelKey: 'checklist.item.testCheckIn', auto: true },
  { key: 'practiceTried', labelKey: 'checklist.item.practiceTried', auto: false },
  { key: 'exportTest', labelKey: 'checklist.item.exportTest', auto: false },
  { key: 'outageDrill', labelKey: 'checklist.item.outageDrill', auto: false },
  { key: 'promisesSigned', labelKey: 'checklist.item.promisesSigned', auto: false },
  { key: 'cheatSheet', labelKey: 'checklist.item.cheatSheet', auto: false },
  { key: 'supportLine', labelKey: 'checklist.item.supportLine', auto: false },
]

/** -> [{ key, done, auto }]. Missing inputs count as not done, never as an error. */
export function checklistStatus({
  rooms = [], roomTypes = [], settingsSaved = false, staffCount = 0, deviceCount = 0, bookingCount = 0, manual = {},
} = {}) {
  const auto = {
    rooms: rooms.length >= 1,
    rates: roomTypes.length >= 1 && roomTypes.every((r) => r.rateKobo > 0),
    fields: Boolean(settingsSaved),
    staff: staffCount >= 2,
    devices: deviceCount >= 1,
    testCheckIn: bookingCount >= 1,
  }
  return CHECKLIST_ITEMS.map((i) => ({
    key: i.key,
    auto: i.auto,
    done: i.auto ? auto[i.key] : Boolean(manual?.[i.key]),
  }))
}

/** Paper figures against system figures: a positive difference means the paper is higher. */
export function paperCheckResult({ paperGuests, paperCashKobo, systemGuests, systemCashKobo }) {
  const guestDiff = paperGuests - systemGuests
  const cashDiffKobo = paperCashKobo - systemCashKobo
  return { guestDiff, cashDiffKobo, matches: guestDiff === 0 && cashDiffKobo === 0 }
}
