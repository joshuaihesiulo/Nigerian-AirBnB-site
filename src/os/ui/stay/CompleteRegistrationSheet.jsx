import { useState } from 'react'
import { saveGuestFields } from '../../state/guestActions'
import { t } from '../../i18n/t'
import { SheetForm } from './FolioSheets'
import { RegistrationForm } from './RegistrationForm'
import { useSubmit } from './useSubmit'

/**
 * Fill in the registration details that were left for later ("Complete later" at check-in).
 * The guest already agreed at check-in, so this only saves the details. Closes when queued.
 */
export function CompleteRegistrationSheet({ ctx, booking, fields, initial, onSaved, onClose, returnFocus }) {
  const [values, setValues] = useState({ ...initial })
  const { busy, error, run } = useSubmit((result) => onSaved(result, values))

  return (
    <SheetForm
      id="registration"
      title={t('stay.reg.title', { name: booking.guestName })}
      subtitle={t('stay.reg.hint')}
      onSubmit={() =>
        run(
          () => saveGuestFields(ctx, booking.guestId, values),
          () => t('stay.reg.error'),
        )
      }
      onClose={onClose}
      returnFocus={returnFocus}
      error={error}
      blocked={null}
      busy={busy}
      submitLabel={t('stay.reg.submit')}
      busyLabel={t('folio.busy')}
    >
      <RegistrationForm
        fields={fields}
        values={values}
        onChange={(key, value) => setValues((v) => ({ ...v, [key]: value }))}
      />
    </SheetForm>
  )
}
