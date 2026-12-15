import { useState } from 'react'
import { t } from '../i18n/t'
import { MAX_IMPORT_CHARS } from '../domain/importCsv'
import { field, labelCls, btn } from './importHelpers'

const MAX_FILE_BYTES = 1024 * 1024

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

  // Pasted text gets the same 1 MB cap as a chosen file.
  function checkText() {
    if (text.length > MAX_IMPORT_CHARS) {
      setFileError(t('import.err.fileTooBig'))
      return
    }
    setFileError(null)
    onCheck()
  }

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
        <button type="button" className={btn} disabled={disabled || text.trim() === ''} onClick={checkText}>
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
