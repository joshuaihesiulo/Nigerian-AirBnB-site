export const ROOM_STATUSES = ['vacant_clean', 'occupied', 'dirty', 'cleaning', 'inspected', 'out_of_order']

const LABELS = {
  vacant_clean: 'Vacant and clean',
  occupied: 'Occupied',
  dirty: 'Dirty',
  cleaning: 'Being cleaned',
  inspected: 'Inspected',
  out_of_order: 'Out of order',
}

const TRANSITIONS = {
  occupied: ['dirty'],
  dirty: ['cleaning', 'out_of_order'],
  cleaning: ['inspected', 'vacant_clean'],
  inspected: ['vacant_clean', 'occupied'],
  vacant_clean: ['occupied', 'out_of_order'],
  out_of_order: ['dirty'],
}

export function statusLabel(s) {
  return LABELS[s] ?? s
}

export function canTransition(from, to) {
  return (TRANSITIONS[from] ?? []).includes(to)
}

// "Vacant is not available" (HK-01): only clean or inspected rooms can be sold.
export function isAvailable(status) {
  return status === 'vacant_clean' || status === 'inspected'
}
