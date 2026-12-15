// Plain hotel settings defaults. Pure, so scripts (seed) and the app share one copy.
export const DEFAULT_SETTINGS = {
  registrationFields: [
    { key: 'name', label: 'Full name', required: true },
    { key: 'phone', label: 'Phone number', required: true },
    { key: 'address', label: 'Address', required: false },
    { key: 'stateOfOrigin', label: 'State of origin', required: false },
    { key: 'nextOfKin', label: 'Next of kin', required: false },
    { key: 'purpose', label: 'Purpose of visit', required: false },
  ],
  paymentAccounts: [],
  roomReadyAfterVerified: true,
  allowCheckInWithBalance: true,
  checkoutWithBalance: 'warn',
  discountPinThresholdKobo: 500000,
}

/** Top-level keys from the hotel's settings override the defaults; arrays replace. */
export function mergeSettings(stored) {
  const merged = { ...DEFAULT_SETTINGS }
  if (stored && typeof stored === 'object') {
    for (const [k, v] of Object.entries(stored)) if (v !== undefined) merged[k] = v
  }
  return merged
}
