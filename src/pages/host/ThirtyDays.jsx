import { COPY } from './hostCopy.js'

// Step labels are words, so the visible page carries no figures.
const WORDS = ['One', 'Two', 'Three', 'Four']

export default function ThirtyDays() {
  const c = COPY.days
  return (
    <section className="bg-gray-50">
      <div className="mx-auto max-w-5xl px-4 py-16 sm:px-6 sm:py-24">
        <h2 className="text-3xl font-bold tracking-tight text-gray-900 sm:text-4xl">{c.title}</h2>
        <ol className="mt-8 grid gap-4 md:grid-cols-2">
          {c.steps.map((s, i) => (
            <li
              key={s.title}
              className="rounded-xl border border-gray-200 bg-white p-5 transition-transform motion-safe:hover:-translate-y-0.5"
            >
              <p className="text-sm font-semibold uppercase tracking-wide text-primary-700">Step {WORDS[i]}</p>
              <h3 className="mt-2 text-lg font-semibold text-gray-900">{s.title}</h3>
              <p className="mt-2 text-base text-gray-700">{s.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
