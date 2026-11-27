import { ROOM_STATUSES, canTransition } from './roomStatus'

// Who may set which room status. Reception: dirty, cleaning and vacant_clean,
// so reception can run the cleaning cycle (dirty -> cleaning -> vacant_clean)
// without a manager (founder decision 2026-11-27). Reception can still take a
// room out of order (to dirty). out_of_order as a target, and every other
// target, only for manager, owner and founder.
// Unknown roles get nothing. Enforced in the client only: the Firestore rules
// cannot see which staff member is using a shared device.
const RECEPTION_TARGETS = ['dirty', 'cleaning', 'vacant_clean']
const MANAGER_ROLES = ['manager', 'owner', 'founder']

export const isManagerRole = (role) => MANAGER_ROLES.includes(role)

export function roleAllows(role, to) {
  if (isManagerRole(role)) return ROOM_STATUSES.includes(to)
  if (role === 'reception') return RECEPTION_TARGETS.includes(to)
  return false
}

/** Statuses this role may move a room to from `from`, in ROOM_STATUSES order. */
export function allowedTargets(role, from) {
  return ROOM_STATUSES.filter((to) => canTransition(from, to) && roleAllows(role, to))
}
