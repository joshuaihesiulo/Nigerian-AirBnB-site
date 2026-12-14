// Shared primary button for the hero and the closing call to action.
export default function OpenButton({ label, onOpen, opening, inverse = false }) {
  const tone = inverse
    ? 'bg-white text-gray-900 hover:bg-gray-100 focus-visible:outline-white'
    : 'bg-primary-500 text-white hover:bg-primary-600 focus-visible:outline-primary-600'
  return (
    <button
      type="button"
      onClick={onOpen}
      disabled={opening}
      className={`inline-flex min-h-[44px] w-full items-center justify-center rounded-lg px-6 text-base font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 active:scale-[0.98] disabled:opacity-80 sm:w-auto ${tone}`}
    >
      {label}
    </button>
  )
}
