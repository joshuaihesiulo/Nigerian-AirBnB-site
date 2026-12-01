import { useParams } from 'react-router-dom'
import { t } from '../../i18n/t'

// PLACEHOLDER: replaced by the real stay page (folio, receipt, extend, move, cancel,
// check-out) in Plan 2 Task 8. It exists so the `stay/:bookingId` links from the
// Today lists and the new-booking form have a route to land on.
export function StayPagePlaceholder() {
  const { bookingId } = useParams()
  return (
    <section className="px-4 py-4">
      <h1 className="text-2xl font-semibold text-gray-900">{t('stay.placeholder', { id: bookingId })}</h1>
    </section>
  )
}
