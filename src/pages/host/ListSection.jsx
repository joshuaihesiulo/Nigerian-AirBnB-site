// Shared layout for the three list sections (money, offline, privacy).
export default function ListSection({ copy, tone = 'white', mark }) {
  const bg = tone === 'gray' ? 'bg-gray-50' : 'bg-white'
  return (
    <section className={bg}>
      <div className="mx-auto max-w-5xl px-4 py-16 sm:px-6 sm:py-24">
        <h2 className="max-w-2xl text-3xl font-bold tracking-tight text-gray-900 sm:text-4xl">{copy.title}</h2>
        <p className="mt-4 max-w-2xl text-base text-gray-700 sm:text-lg">{copy.intro}</p>
        <ul role="list" className="mt-8 grid gap-3 md:grid-cols-2">
          {copy.items.map((item) => (
            <li
              key={item}
              className="flex gap-3 rounded-xl border border-gray-200 bg-white p-4 text-base text-gray-800 transition-transform motion-safe:hover:-translate-y-0.5"
            >
              <span aria-hidden="true" className="mt-0.5 shrink-0 text-primary-600">{mark}</span>
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  )
}
