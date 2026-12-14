import { useState } from 'react'
import { t } from '../i18n/t'

export const field =
  'w-full min-h-[44px] rounded-lg border border-gray-300 bg-white px-3 py-2 text-base focus:border-primary-500 focus:outline-none focus:ring-2 focus:ring-primary-200'
export const labelCls = 'mb-1 block text-sm font-medium text-gray-800'
export const btn =
  'min-h-[44px] rounded-lg border border-gray-300 bg-white px-4 py-2 text-base font-medium text-gray-900 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50'
export const primaryBtn =
  'min-h-[44px] rounded-lg bg-primary-500 px-4 py-2 text-base font-semibold text-white hover:bg-primary-600 disabled:cursor-not-allowed disabled:bg-gray-400'

export const OWNER_DEVICES = ['owner', 'founder']
const MAX_FILE_BYTES = 1024 * 1024

/** "1 room ready" / "2 rooms ready": one and many keys, since t() has no plurals. */
export const countText = (baseKey, n) => t(`${baseKey}.${n === 1 ? 'one' : 'many'}`, { count: n })

/** One preview problem as text. Line 0 is a whole-file problem and has no row prefix. */
export function problemText(e) {
  const message = t(e.key, e.params)
  return e.line ? t('import.row', { line: e.line, message }) : message
}

const readFile = (file) =>
  typeof file.text === 'function'
    ? file.text()
    : new Promise((resolve, reject) => {
        const r = new FileReader()
        r.onload = () => resolve(String(r.result))
        r.onerror = () => reject(r.error)
        r.readAsText(file)
      })

/** File chooser, paste box, check button and blank template link. The text lives in the page. */
export function CsvInput({ id, text, setText, onCheck, template, templateName, disabled }) {
  const [fileError, setFileError] = useState(null)

  async function onFile(e) {
    const file = e.target.files?.[0]
    if (!file) return
    setFileError(null)
    if (file.size > MAX_FILE_BYTES) {
      setFileError(t('import.err.fileTooBig'))
      return
    }
    try {
      setText(await readFile(file))
    } catch {
      setFileError(t('import.err.fileRead'))
    }
  }

  return (
    <div className="space-y-3">
      <div>
        <label htmlFor={`${id}-file`} className={labelCls}>{t('import.chooseFile')}</label>
        <input id={`${id}-file`} type="file" accept=".csv,text/csv" onChange={onFile} className={field} />
        {fileError && <p role="alert" className="mt-1 text-sm text-primary-900">{fileError}</p>}
      </div>
      <div>
        <label htmlFor={`${id}-paste`} className={labelCls}>{t('import.paste')}</label>
        <textarea
          id={`${id}-paste`}
          rows={6}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className={field}
          spellCheck={false}
          autoComplete="off"
        />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={btn} disabled={disabled || text.trim() === ''} onClick={onCheck}>
          {t('import.check')}
        </button>
        <a
          className="min-h-[44px] content-center text-sm font-medium text-gray-900 underline"
          download={templateName}
          href={`data:text/csv;charset=utf-8,${encodeURIComponent(template)}`}
        >
          {t('import.template')}
        </a>
      </div>
    </div>
  )
}

/** The refusal shown instead of the screen: reception staff, or a device that is not an owner device. */
export function gateMessage({ staffAllowed, ownerDevice, notAllowedKey }) {
  if (!staffAllowed) return t(notAllowedKey)
  if (!ownerDevice) return t('import.useOwnerDevice')
  return null
}
