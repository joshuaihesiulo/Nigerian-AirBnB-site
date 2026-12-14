import { COPY } from './hostCopy.js'

// A labelled layout sketch of the Hotel Now screen: boxes and words only, no figures.
export default function OwnerView() {
  const c = COPY.owner
  return (
    <section className="bg-gray-50">
      <div className="mx-auto grid max-w-5xl gap-10 px-4 py-16 sm:px-6 sm:py-24 md:grid-cols-2 md:items-center">
        <div>
          <h2 className="text-3xl font-bold tracking-tight text-gray-900 sm:text-4xl">{c.title}</h2>
          <p className="mt-4 text-base text-gray-700 sm:text-lg">{c.intro}</p>
        </div>
        <div>
          <p className="mb-2 text-sm font-medium text-gray-600">{c.sketchLabel}</p>
          <ul
            role="list"
            className="grid grid-cols-1 gap-3 rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:grid-cols-2"
          >
            {c.items.map((item) => (
              <li
                key={item}
                className="flex min-h-[88px] flex-col justify-between rounded-xl border border-gray-200 bg-gray-50 p-4 transition-transform motion-safe:hover:-translate-y-0.5"
              >
                <span aria-hidden="true" className="h-2 w-12 rounded-full bg-gray-300" />
                <span className="mt-4 text-sm font-semibold text-gray-900">{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}
