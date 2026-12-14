import { t } from '../i18n/t'

export const field =
  'w-full min-h-[44px] rounded-lg border border-gray-300 bg-white px-3 py-2 text-base focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-200'
export const labelCls = 'mb-1 block text-sm font-medium text-gray-800'
export const btn =
  'min-h-[44px] rounded-lg border border-gray-300 bg-white px-4 py-2 text-base font-medium text-gray-900 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50'
export const primaryBtn =
  'min-h-[44px] rounded-lg bg-primary-500 px-4 py-2 text-base font-semibold text-white hover:bg-primary-600 disabled:cursor-not-allowed disabled:bg-gray-400'

export const OWNER_DEVICES = ['owner', 'founder']
/** "1 room ready" / "2 rooms ready": one and many keys, since t() has no plurals. */
export const countText = (baseKey, n) => t(`${baseKey}.${n === 1 ? 'one' : 'many'}`, { count: n })

/** One preview problem as text. Line 0 is a whole-file problem and has no row prefix. */
export function problemText(e) {
  const message = t(e.key, e.params)
  return e.line ? t('import.row', { line: e.line, message }) : message
}

/** The refusal shown instead of the screen: reception staff, or a device that is not an owner device. */
export function gateMessage({ staffAllowed, ownerDevice, notAllowedKey }) {
  if (!staffAllowed) return t(notAllowedKey)
  if (!ownerDevice) return t('import.useOwnerDevice')
  return null
}
