import { Link } from 'react-router-dom'
import { useSession } from '../state/SessionContext'
import { MORE_LINKS } from './moreLinks'
import { t } from '../i18n/t'

export function MorePage() {
  const { staff } = useSession()
  const role = staff?.role
  const links = MORE_LINKS.filter((l) => !l.roles || l.roles.includes(role))

  return (
    <section className="px-4 py-4" aria-labelledby="more-title">
      <h1 id="more-title" className="text-2xl font-semibold text-gray-900">{t('more.title')}</h1>
      {links.length === 0 ? (
        <p className="mt-3 text-base text-gray-800">{t('more.empty')}</p>
      ) : (
        <ul className="mt-3 divide-y divide-gray-200 rounded-lg border border-gray-200">
          {links.map((l) => (
            <li key={l.to}>
              <Link to={`../${l.to}`} className="flex min-h-[44px] items-center px-4 text-base font-medium text-gray-900 hover:bg-gray-50">
                {t(l.labelKey)}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
