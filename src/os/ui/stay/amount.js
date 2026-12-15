import { parseNairaInput } from '../../domain/money'
import { t } from '../../i18n/t'

/** The message beside a naira field, or null when the text is an amount above 0. */
export function amountProblem(parsed) {
  if (!parsed.ok) return t(`pay.amount.${parsed.error}`)
  if (parsed.kobo <= 0) return t('pay.amount.zero')
  return null
}

/** Parse naira text: { kobo, problem } where problem is a message or null. */
export function readAmount(text) {
  const parsed = parseNairaInput(text)
  const problem = amountProblem(parsed)
  return { kobo: problem ? null : parsed.kobo, problem }
}
