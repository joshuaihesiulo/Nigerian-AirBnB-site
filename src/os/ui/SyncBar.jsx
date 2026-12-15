import { useSyncStatus } from '../state/useSyncStatus'

// The dot is decoration only; the text label always carries the meaning.
const DOT = {
  synced: 'bg-gray-400',
  saving: 'bg-primary-500',
  offline: 'border border-gray-500 bg-white',
  error: 'bg-primary-700',
}

export function SyncBar() {
  const { state, label } = useSyncStatus()
  return (
    <div
      role="status"
      aria-live="polite"
      data-state={state}
      className="flex min-h-[44px] items-center gap-2 px-4 text-sm text-gray-700"
    >
      <span aria-hidden="true" className={`inline-block h-2.5 w-2.5 rounded-full ${DOT[state]}`} />
      <span>{label}</span>
    </div>
  )
}
